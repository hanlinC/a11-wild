import { describe, expect, it } from "vitest";
import { RULES_VERSION } from "../src/houserules.js";
import { approvedClient, callTool, createStudio } from "./helpers/deps.js";
import { extractReply } from "./helpers/parallel.js";

function makeV4Burst(factId: string, swipeRefId?: string, formatArchetype?: string) {
  const stages = ["tof", "mof", "bof"] as const;
  return stages.flatMap((stage) =>
    Array.from({ length: 8 }, (_, idx) => ({
      title: `${stage.toUpperCase()} idea ${idx + 1}`,
      stage,
      device: `Structured ${stage} visual frame ${idx + 1}`,
      visual: "Saved pack on clean sunlit linen with clear top negative space for headline.",
      focalPoint: "Saved product pack in crisp daylight",
      elements: ["saved pack", "clean surface", "headline"],
      headline: stage === "bof" ? "Two boxes for S$49." : "Cleaner morning routine.",
      subline: stage === "bof" ? "Free Singapore delivery." : "One sachet every morning.",
      claims: [{ text: stage === "bof" ? "S$49 with free delivery" : "One sachet daily", factId }],
      shows: ["pack-1"],
      ...(swipeRefId ? { swipeRefId } : {}),
      ...(formatArchetype ? { formatArchetype } : {}),
      coverTest: { passed: true, note: "Picture and headline each carry half the message." },
      killTest: { passed: true, note: "Verified product facts only." },
      references: [{ what: "Winning layout", does: "Clear hierarchy and visual anchor." }],
    })),
  );
}

describe("Engine v4 (Winning-Format Adaptation) & isolated v4 swipe library", () => {
  it("isolates V4_SWIPE from normal swipe_search and gates v4 ideas on v4_swipe_search, swipeRefId, and formatArchetype", async () => {
    const studio = await createStudio({
      parallel: extractReply({ "https://kayalabs.example/greens": "Two boxes S$49, free SG delivery, 1 sachet daily." }),
    });
    await approvedClient(studio);

    // Seed normal SWIPE item and isolated V4_SWIPE items
    await studio.services.swipe.add({
      title: "SG Heritage Reference",
      why: "Calm editorial framing",
      source: "Owner",
      savedBy: "owner@example.com",
    });
    await studio.services.v4Swipe.put({
      id: "v4-gruns-01-abc123def456",
      brand: "Gruns",
      category: "Health & Wellness",
      rank: 1,
      launch: "2026-07-07",
      days: 120,
      trend: "Top performer",
      hook: "Stop taking 7 pills every morning",
      angle: "All-in-one daily gummy",
      copy: "21 vitamins and minerals in one daily pack.",
      archetype: "us-vs-them",
      mediaKey: "v4-swipe/ads/v4-gruns-01-abc123def456.jpg",
      logoKey: "v4-swipe/logos/gruns-1234.png",
      mediaStatus: "stored",
      sourceMediaUrl: "https://example.com/ad.jpg",
      sourceLogoUrl: "https://example.com/logo.png",
    });
    await studio.services.v4Swipe.put({
      id: "v4-broken-02-deadbeef0000",
      brand: "BrokenBrand",
      category: "Beauty",
      rank: 2,
      launch: "2026-06-01",
      days: 90,
      trend: "",
      hook: "Unavailable media ad",
      angle: "",
      copy: "Should be hidden by default.",
      archetype: "offer-anchor",
      mediaStatus: "unavailable",
      sourceMediaUrl: "https://example.com/missing.jpg",
    });

    // 1. Isolation: normal swipe_search never returns V4_SWIPE items
    const normalSwipe = await callTool(studio, "swipe_search", { words: "Gruns" });
    expect(normalSwipe.ok).toBe(true);
    expect(normalSwipe.value.items).toHaveLength(0);

    // 2. v4_swipe_search returns stored items, excludes unavailable by default, and strips source URLs
    const v4ListRes = await callTool(studio, "v4_swipe_search", { category: "Health", archetype: "us-vs-them", minDays: 30 });
    expect(v4ListRes.ok).toBe(true);
    expect(v4ListRes.value.total).toBe(1);
    expect(v4ListRes.value.items[0].id).toBe("v4-gruns-01-abc123def456");
    expect(v4ListRes.value.items[0].sourceMediaUrl).toBeUndefined();

    // 3. v4_swipe_get returns short-lived presigned view URLs for mirrored S3 assets
    const v4GetRes = await callTool(studio, "v4_swipe_get", { id: "v4-gruns-01-abc123def456" });
    expect(v4GetRes.ok).toBe(true);
    expect(v4GetRes.value.mediaUrl).toContain("v4-swipe/ads/v4-gruns-01-abc123def456.jpg");
    expect(v4GetRes.value.logoUrl).toContain("v4-swipe/logos/gruns-1234.png");
    expect(v4GetRes.value.sourceMediaUrl).toBeUndefined();

    // 4. Seed brand, product with real pack photo, fact, truth, and create a v4 batch
    await studio.pictures.put("brands/kaya/logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]), "image/png");
    const brand = await studio.services.brands.saveBrand({
      name: "Kaya Labs",
      url: "https://kayalabs.example",
      logo: { key: "brands/kaya/logo.png", sourceUrl: "https://kayalabs.example/logo.png" },
      palette: [],
      fonts: [],
      voice: "Plain Singapore English.",
      savedBy: "owner@example.com",
    });
    await studio.pictures.put("brands/kaya/pack-1.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]), "image/png");
    const product = await studio.services.brands.saveProduct({
      brandId: brand.id,
      name: "Daily Greens",
      url: "https://kayalabs.example/greens",
      photos: [{ kind: "pack", key: "brands/kaya/pack-1.png", sourceUrl: "https://kayalabs.example/pack.png" }],
      savedBy: "owner@example.com",
    });
    const { saved: savedFacts } = await studio.services.facts.save(
      product.id,
      [
        {
          claim: "Two boxes cost S$49 with free Singapore delivery; one sachet daily.",
          quote: "Two boxes S$49, free SG delivery, 1 sachet daily.",
          url: "https://kayalabs.example/greens",
        },
      ],
      "owner@example.com",
    );
    const factId = savedFacts[0]!.id;

    const batchRes = await callTool(studio, "batch_create", {
      brandId: brand.id,
      productId: product.id,
      kind: "v4",
    });
    expect(batchRes.error).toBeUndefined();
    expect(batchRes.ok).toBe(true);
    const { batch } = batchRes.value;
    expect(batch.kind).toBe("v4");

    const truthRes = await callTool(studio, "truth_save", {
      batchId: batch.id,
      shape: "Upright rectangular matte carton.",
      packaging: "Matte green box with white wordmark.",
      measures: [{ name: "Bundle price", value: 49, unit: "SGD", factId }],
    });
    expect(truthRes.error).toBeUndefined();
    expect(truthRes.ok).toBe(true);

    // Read canon, taste_log, references, AND normal swipe_search (not v4_swipe_search) -> must still refuse ideas_save!
    await callTool(studio, "canon_get", { batchId: batch.id });
    await callTool(studio, "taste_log", { batchId: batch.id });
    await callTool(studio, "references_get", { batchId: batch.id });
    await callTool(studio, "swipe_search", { batchId: batch.id });

    const refusedUnread = await callTool(studio, "ideas_save", {
      batchId: batch.id,
      ideas: makeV4Burst(factId, "v4-gruns-01-abc123def456", "us-vs-them"),
      rulesVersion: RULES_VERSION,
    });
    expect(refusedUnread.ok).toBe(false);
    expect(refusedUnread.error).toContain("v4_swipe_search");

    // Now mark v4_swipe_search read on the batch
    await callTool(studio, "v4_swipe_search", { batchId: batch.id });

    // Refuses ideas missing swipeRefId / formatArchetype
    const refusedMissingMeta = await callTool(studio, "ideas_save", {
      batchId: batch.id,
      ideas: makeV4Burst(factId),
      rulesVersion: RULES_VERSION,
    });
    expect(refusedMissingMeta.ok).toBe(false);
    expect(refusedMissingMeta.error).toContain("swipeRefId");
    expect(refusedMissingMeta.error).toContain("formatArchetype");

    // Refuses unknown swipeRefId
    const refusedUnknownRef = await callTool(studio, "ideas_save", {
      batchId: batch.id,
      ideas: makeV4Burst(factId, "v4-nonexistent-99", "us-vs-them"),
      rulesVersion: RULES_VERSION,
    });
    expect(refusedUnknownRef.ok).toBe(false);
    expect(refusedUnknownRef.error).toContain("not in the isolated v4 swipe library");

    // Refuses a dash in the words at the save, before a critic or the owner reads them
    const dashed = makeV4Burst(factId, "v4-gruns-01-abc123def456", "us-vs-them");
    dashed[0] = { ...dashed[0]!, subline: "One sachet \u2014 every morning." };
    const refusedDash = await callTool(studio, "ideas_save", { batchId: batch.id, ideas: dashed, rulesVersion: RULES_VERSION });
    expect(refusedDash.ok).toBe(false);
    expect(refusedDash.error).toContain("dash");

    // Succeeds with valid v4 swipeRefId + formatArchetype
    const okIdeas = await callTool(studio, "ideas_save", {
      batchId: batch.id,
      ideas: makeV4Burst(factId, "v4-gruns-01-abc123def456", "us-vs-them"),
      rulesVersion: RULES_VERSION,
    });
    expect(okIdeas.ok).toBe(true);
    const fetched = await callTool(studio, "batch_get", { batchId: batch.id });
    expect(fetched.ok).toBe(true);
    expect(fetched.value.batch.state).toBe("ideas");
    expect(fetched.value.burst).toHaveLength(24);
    expect(fetched.value.burst[0].swipeRefId).toBe("v4-gruns-01-abc123def456");
    expect(fetched.value.burst[0].formatArchetype).toBe("us-vs-them");
  });
});
