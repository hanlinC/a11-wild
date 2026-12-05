#!/usr/bin/env node
// Mirrors all 544 static image ads and linked brand logos from real-simple-labs/1000-winning-ads
// into Engine v4's isolated AWS backend (S3 prefix v4-swipe/, DynamoDB partition pk = V4_SWIPE).
// Never commits third-party images or datasets to the git repository.
//
//   npm run swipe:import-v4 -- [--source /tmp/1000-winning-ads/full-data.json] [--dry-run] [--concurrency 8] [--limit N]
//
// Idempotent: existing S3 objects and stored DynamoDB rows are skipped on re-runs.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const STACK = "A11WildStudio";
const DEFAULT_SOURCE = "/tmp/1000-winning-ads/full-data.json";
const V4_SWIPE_PK = "V4_SWIPE";
const MAX_BYTES = 20_000_000;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 3;

const IMAGE_TYPES = [
  { ext: "png", type: "image/png", is: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", type: "image/jpeg", is: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "webp", type: "image/webp", is: (b) => b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { ext: "gif", type: "image/gif", is: (b) => b.length >= 6 && (b.subarray(0, 6).toString("latin1") === "GIF87a" || b.subarray(0, 6).toString("latin1") === "GIF89a") },
];

export const detectImageType = (bytes) => IMAGE_TYPES.find((t) => t.is(bytes));

export function slugify(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "brand";
}

export function stableId(brand, rank, mediaUrl) {
  const hash = createHash("sha256").update(`${brand}|${rank}|${mediaUrl}`).digest("hex").slice(0, 12);
  return `v4-${slugify(brand)}-${String(rank).padStart(2, "0")}-${hash}`;
}

export function classifyArchetype(ad) {
  const hay = `${ad.title ?? ""} ${ad.hook ?? ""} ${ad.angle ?? ""} ${ad.copy ?? ""}`.toLowerCase();
  if (/\b(vs\.?|versus|compare|comparison|other brands|instead of|ditch|switch from|unlike)\b/.test(hay)) return "us-vs-them";
  if (/\b(before\s*(&|and|\/)\s*after|transformation|days later|week \d|results in \d)\b/.test(hay)) return "before-after";
  if (/\b(% off|off\b|save \$|\$\d+|free gift|bundle|bogo|sale|deal|discount|code|promo|limited time|full price)\b/.test(hay)) return "offer-anchor";
  if (/\b(reviews?|5-star|stars?|customers?|rated|doctor|dermatologist|trusted by|loved by|testimonial|"[^"]{8,}")\b/.test(hay)) return "social-proof";
  if (/\b(ingredients?|vitamins?|minerals?|callout|anatomy|inside|backed by|clinically|formula|zero sugar|mg\b|grams? of)\b/.test(hay)) return "annotated-callout";
  if (/\b(pov|honest|unboxing|routine|my morning|i tried|tiktok|ugc|actually works)\b/.test(hay)) return "ugc-native";
  if (/\b(why |how |the truth|secret|stop |never |don't |mistake|finally)\b/.test(hay)) return "editorial-headline";
  return "product-hero";
}

export function extractStaticAds(raw) {
  const brands = Array.isArray(raw?.brands) ? raw.brands : [];
  const records = [];
  for (const brand of brands) {
    const brandName = String(brand?.name ?? "").trim();
    const category = String(brand?.category ?? "Uncategorized").trim();
    const logoUrl = typeof brand?.logo === "string" && brand.logo.startsWith("https://") ? brand.logo.trim() : undefined;
    const ads = Array.isArray(brand?.ads) ? brand.ads : [];
    for (const ad of ads) {
      if (ad?.type !== "image") continue;
      const sourceMediaUrl = typeof ad.media === "string" ? ad.media.trim() : "";
      if (!sourceMediaUrl.startsWith("https://")) continue;
      const rank = Number.isFinite(Number(ad.rank)) ? Number(ad.rank) : 0;
      const days = Number.isFinite(Number(ad.days)) ? Number(ad.days) : 0;
      records.push({
        id: stableId(brandName, rank, sourceMediaUrl),
        brand: brandName,
        category,
        rank,
        launch: String(ad.launch ?? "").trim(),
        days,
        trend: String(ad.trend ?? "").trim(),
        hook: String(ad.hook || ad.title || "").trim().slice(0, 400),
        angle: String(ad.angle ?? "").trim().slice(0, 400),
        copy: String(ad.copy ?? "").trim().slice(0, 2000),
        archetype: classifyArchetype(ad),
        sourceMediaUrl,
        ...(logoUrl ? { sourceLogoUrl: logoUrl } : {}),
      });
    }
  }
  return records;
}

async function fetchImageBytes(url) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, {
        signal: globalThis.AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { "user-agent": "a11-wild-v4-swipe-importer/1.0" },
      });
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          return { ok: false, reason: `HTTP ${res.status}` };
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const contentLength = Number(res.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
        await res.body?.cancel();
        return { ok: false, reason: `content-length exceeds max (${contentLength})` };
      }
      if (!res.body) {
        return { ok: false, reason: "empty response body" };
      }
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
          await reader.cancel();
          return { ok: false, reason: `body exceeds max bytes (>${MAX_BYTES})` };
        }
        chunks.push(Buffer.from(value));
      }
      const buf = Buffer.concat(chunks, total);
      if (buf.length === 0) {
        return { ok: false, reason: "invalid size 0" };
      }
      const detected = detectImageType(buf);
      if (!detected) {
        return { ok: false, reason: "unsupported image magic bytes" };
      }
      return { ok: true, bytes: buf, ext: detected.ext, type: detected.type };
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        await delay(400 * attempt);
      }
    }
  }
  return { ok: false, reason: lastError instanceof Error ? lastError.message : String(lastError) };
}

async function mapLimit(items, concurrency, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next;
      next += 1;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

function parseArgs(argv) {
  const get = (flag) => {
    const idx = argv.indexOf(flag);
    return idx >= 0 ? argv[idx + 1] : undefined;
  };
  return {
    source: get("--source") ?? DEFAULT_SOURCE,
    dryRun: argv.includes("--dry-run"),
    concurrency: Math.max(1, Math.min(20, Number(get("--concurrency") ?? 8) || 8)),
    limit: get("--limit") ? Math.max(1, Number(get("--limit"))) : undefined,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const raw = JSON.parse(await readFile(opts.source, "utf8"));
  const all = extractStaticAds(raw);
  const records = opts.limit ? all.slice(0, opts.limit) : all;
  const uniqueLogos = new Map();
  for (const r of records) {
    if (r.sourceLogoUrl && !uniqueLogos.has(r.sourceLogoUrl)) {
      uniqueLogos.set(r.sourceLogoUrl, r.brand);
    }
  }
  const byArchetype = {};
  for (const r of records) byArchetype[r.archetype] = (byArchetype[r.archetype] ?? 0) + 1;

  if (opts.dryRun) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          source: opts.source,
          staticAds: records.length,
          uniqueLogos: uniqueLogos.size,
          archetypes: byArchetype,
        },
        null,
        2,
      ),
    );
    return;
  }

  const { CloudFormationClient, DescribeStacksCommand } = await import("@aws-sdk/client-cloudformation");
  const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
  const { DynamoDBDocumentClient, GetCommand, PutCommand } = await import("@aws-sdk/lib-dynamodb");
  const { HeadObjectCommand, PutObjectCommand, S3Client } = await import("@aws-sdk/client-s3");

  const stacks = await new CloudFormationClient({}).send(new DescribeStacksCommand({ StackName: STACK }));
  const outputs = Object.fromEntries((stacks.Stacks?.[0]?.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]));
  if (!outputs.TableName || !outputs.PicturesBucketName) {
    console.error(`Stack ${STACK} has no TableName or PicturesBucketName output. Deploy it first.`);
    process.exit(1);
  }

  const tableName = outputs.TableName;
  const bucket = outputs.PicturesBucketName;
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const s3 = new S3Client({});

  const logoKeyByUrl = new Map();
  let logosStored = 0;
  let logosUnavailable = 0;

  async function objectExists(key) {
    try {
      await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  // 1. Mirror unique brand logos under v4-swipe/logos/
  const logoEntries = [...uniqueLogos.entries()];
  await mapLimit(logoEntries, opts.concurrency, async ([url, brand]) => {
    const hash = createHash("sha256").update(url).digest("hex").slice(0, 16);
    for (const ext of ["png", "jpg", "webp", "gif"]) {
      const candidate = `v4-swipe/logos/${slugify(brand)}-${hash}.${ext}`;
      if (await objectExists(candidate)) {
        logoKeyByUrl.set(url, candidate);
        logosStored += 1;
        return;
      }
    }
    const fetched = await fetchImageBytes(url);
    if (!fetched.ok) {
      logosUnavailable += 1;
      return;
    }
    const key = `v4-swipe/logos/${slugify(brand)}-${hash}.${fetched.ext}`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fetched.bytes, ContentType: fetched.type }));
    logoKeyByUrl.set(url, key);
    logosStored += 1;
  });

  // 2. Mirror static ad images under v4-swipe/ads/ and upsert pk = V4_SWIPE rows
  let stored = 0;
  let skipped = 0;
  let unavailable = 0;

  await mapLimit(records, opts.concurrency, async (rec) => {
    const existing = await doc.send(new GetCommand({ TableName: tableName, Key: { pk: V4_SWIPE_PK, sk: rec.id } }));
    if (existing.Item && existing.Item.mediaStatus === "stored" && existing.Item.mediaKey) {
      skipped += 1;
      return;
    }

    const logoKey = rec.sourceLogoUrl ? logoKeyByUrl.get(rec.sourceLogoUrl) : undefined;
    const fetched = await fetchImageBytes(rec.sourceMediaUrl);
    const importedAt = new Date().toISOString();

    if (fetched.ok) {
      const mediaKey = `v4-swipe/ads/${rec.id}.${fetched.ext}`;
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: mediaKey, Body: fetched.bytes, ContentType: fetched.type }));
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            pk: V4_SWIPE_PK,
            sk: rec.id,
            ...rec,
            mediaKey,
            ...(logoKey ? { logoKey } : {}),
            mediaStatus: "stored",
            importedAt,
          },
        }),
      );
      stored += 1;
    } else {
      await doc.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            pk: V4_SWIPE_PK,
            sk: rec.id,
            ...rec,
            ...(logoKey ? { logoKey } : {}),
            mediaStatus: "unavailable",
            importedAt,
          },
        }),
      );
      unavailable += 1;
    }
  });

  console.log(
    JSON.stringify(
      {
        total: records.length,
        stored,
        skipped,
        unavailable,
        logosStored,
        logosUnavailable,
      },
      null,
      2,
    ),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
