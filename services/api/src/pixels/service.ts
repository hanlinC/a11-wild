import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { type Batch, type BatchImage, type Fact, type ImageKind, type Lockup, type PixelJob, type PixelTool, V4_LAYOUT_FORMATS, type V4LayoutFormat, type V4LayoutVariant } from "@a11-wild/shared";
import type { BatchStore } from "../batch/store.js";
import { hasWords } from "../batch/state.js";
import { type BoardService, countedOf, finishOf, pickedStamp, REPAIR_KINDS } from "../board/service.js";
import { fontOf } from "../brand/fonts.js";
import type { CopyStore } from "../copy/store.js";
import { FINALS_PER_IDEA, photoNamed, roughPackReferences } from "../render/service.js";
import type { CriticStore } from "../critic/store.js";
import type { FactStore } from "../facts/store.js";
import { namesOffer, unprovenNumbers } from "../ideas/checks.js";
import type { BrandStore } from "../brand/store.js";
import { PACK_CHECK, type CheckStore } from "../checks/store.js";
import type { ImageStore } from "../images/store.js";
import { Refusal } from "../mcp/registry.js";
import type { Pictures } from "../pictures/store.js";
import type { PickStore } from "../picks/store.js";
import type { RenderStore } from "../render/store.js";
import type { PixelRunner } from "./runner.js";
import { planShowsPack } from "./plan.js";
import { lockupLayout } from "../direction/lockup.js";
import type { DirectionStore } from "../direction/store.js";
import { type JobStore, jobView, type StoredJob } from "./store.js";

/** A job with no result after this long did not run to its end. */
const JOB_MINUTES = 10;
const RESULT_BYTES = 20_000;
const RENDERED: ImageKind[] = ["draft", "final", ...REPAIR_KINDS];
const SKELETON_STATES = ["ideas", "judged", "worded", "directed", "priced", "waiting_spend", "drafting", "picked", "finals"];
const cutoutEdges = (cutout?: Record<string, unknown>) =>
  typeof cutout?.edges === "string" ? cutout.edges : "top,bottom,left,right";
const effectiveCutout = (cutout?: Record<string, unknown>) => ({
  darkMax: cutout?.darkMax ?? 48,
  lightSat: cutout?.lightSat ?? 0.17,
  lightMin: cutout?.lightMin ?? 150,
  open: cutout?.open ?? 3,
  smooth: cutout?.smooth ?? 0,
  erode: cutout?.erode ?? 1,
  outline: cutout?.outline ?? 12,
  edges: [...new Set(cutoutEdges(cutout).split(",").map((edge) => edge.trim()))].sort().join(","),
});

interface Deps {
  batches: BatchStore;
  brands: BrandStore;
  images: ImageStore;
  checks: CheckStore;
  picks: PickStore;
  board: BoardService;
  renders: RenderStore;
  jobs: JobStore;
  pictures: Pictures;
  copy: CopyStore;
  directions: DirectionStore;
  facts: FactStore;
  critic: CriticStore;
  /** Missing where the pixel function is not deployed. */
  runner: PixelRunner | undefined;
  now: () => Date;
}

/** What the pixel function wrote for a job. */
interface PixelResult {
  ok: boolean;
  line?: string;
  passed?: boolean;
  imageKey?: string;
  error?: string;
  /** From layout_build: where the words and the logo go on the layout. */
  set?: Record<string, unknown>;
}

/** What a layout of Engine v4 prints beside the words of the ad. Each part is a saved fact of the product. */
export interface LayoutItems {
  kicker?: string;
  stat?: string;
  label?: string;
  price?: string;
  was?: string;
  note?: string;
  ours?: string;
  theirs?: string;
  rows?: { ours: string; theirs: string }[];
  callouts?: { text: string }[];
  quote?: string;
  by?: string;
  rating?: string;
  count?: string;
}

export interface LayoutInput {
  batchId: string;
  ideaId: string;
  variant: V4LayoutVariant;
  /** A final: the draft the owner picked. Everything else of the call is then not used. */
  fromId?: string;
  bg?: string;
  ink?: string;
  accent?: string;
  items?: LayoutItems;
  /** The saved facts that hold what the items say. */
  facts?: string[];
  products?: string[];
  family?: string;
  weight: number;
  subFamily?: string;
  subWeight: number;
  /** A remake: the structure of the idea's own reference, as parts with places. Then the idea needs no fixed format. */
  composition?: LayoutComposition;
}

export interface LayoutComposition {
  parts: ({ kind: string; text?: string; price?: string; was?: string; photo?: number } & Record<string, unknown>)[];
  words: Record<string, unknown>;
  logo: Record<string, unknown>;
}

const LAYOUT_STATES = ["worded", "priced", "drafting"];
const LAYOUT_SIZES = { draft: [1024, 1280], final: [1536, 1920] } as const;
const LAYOUT_PRODUCTS: Partial<Record<V4LayoutFormat, number>> = { "offer-anchor": 3 };
const DASH = /[\u2012-\u2015\u2212]/;
const flat = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d"]/g, "").replace(/\s+/g, " ").trim();
const hex = (colour: string) => colour.replace("#", "").toUpperCase();
const itemTexts = (items: LayoutItems): string[] =>
  [items.kicker, items.stat, items.label, items.price, items.was, items.note, items.ours, items.theirs, items.quote, items.by, items.rating, items.count, ...(items.rows ?? []).flatMap((row) => [row.ours, row.theirs]), ...(items.callouts ?? []).map((entry) => entry.text)].filter(
    (text): text is string => Boolean(text?.trim()),
  );

/** The true-or-false faults of what a layout prints: a dash, an offer on a top-of-funnel ad, a number or a buyer's words that no named fact holds. */
export function layoutFaults(items: LayoutItems, proof: Pick<Fact, "claim" | "quote">[], stage?: string): string[] {
  const texts = itemTexts(items);
  const all = texts.join(" ");
  const faults: string[] = [];
  if (DASH.test(all)) faults.push("the items hold a dash (an em dash or an en dash): write two sentences, or a comma");
  if (texts.length > 0 && proof.length === 0) faults.push("name in facts the saved fact that holds each item (facts_list gives them): a layout prints saved facts only");
  if (stage === "tof" && namesOffer(all)) faults.push("a top-of-funnel ad names no price, saving or delivery offer");
  const unproven = unprovenNumbers(all, proof);
  if (unproven.length > 0) faults.push(`no fact named in facts holds the number ${unproven.join(", ")}`);
  // Who said it is a fact too: the name is in the source's words, never made up beside a real review.
  if (items.by && !proof.some((fact) => [fact.quote, fact.claim].some((text) => flat(text).includes(flat(items.by as string))))) {
    faults.push("no fact named in facts names who said it (by): give the buyer as the source names them, or leave by out");
  }
  if (items.quote && !proof.some((fact) => flat(fact.quote).includes(flat(items.quote as string).replace(/[.!?]+$/, "")))) {
    faults.push("the quote is not in the exact words of a named fact: a buyer's words are printed as the source wrote them, or not at all");
  }
  return faults;
}

interface PackHint {
  cx: number;
  base: number;
  height: number;
}

interface PackReference {
  packKey: string;
  cutout?: Record<string, unknown>;
  box?: number[];
  hint?: PackHint;
  number: number;
}

interface SkeletonContext {
  skeleton?: BatchImage;
  input: Record<string, unknown>;
  lineagePacks: string[];
  product: { photos: { kind: string; key: string }[] };
}

export type PixelView = PixelJob & { image?: BatchImage & { viewUrl: string }; next?: string; state?: string; stillMissing?: string[] };

interface NoPackCheckView {
  batchId: string;
  imageId: string;
  tool: "pack_check";
  status: "done";
  line: "no pack shown";
  passed: true;
  state: Batch["state"];
  stillMissing?: string[];
}

/** The pixel scripts read a plan's colours with their "#". */
const hashed = (colour: unknown) => `#${String(colour).replace("#", "")}`;

function planColours(plan: unknown): unknown {
  if (typeof plan !== "object" || plan === null) return plan;
  const { bg, shapes, ...rest } = plan as { bg?: unknown; shapes?: { fill?: unknown }[] };
  return { ...rest, bg: hashed(bg), shapes: (shapes ?? []).map((shape) => ({ ...shape, fill: hashed(shape.fill) })) };
}

/** A whole number from a picture's id, so the same picture gets the same grain each time. */
const seedOf = (imageId: string) => createHash("sha256").update(imageId).digest().readUInt32BE(0);

/**
 * The pixel tools: the real pack in a skeleton, the pack and cap measures, the repairs, the real-camera finish and the food crop.
 * Each one runs as a job in the pixel function. What a check measured goes into the picture's checks, where no agent can clear it.
 */
export class PixelService {
  constructor(private readonly deps: Deps) {}

  private async packKey(batchId: string, name?: string): Promise<string> {
    const { batches, brands } = this.deps;
    const product = await brands.product((await batches.get(batchId)).productId);
    const pack = name ? photoNamed(product, name) : product.photos.find((photo) => photo.kind === "pack");
    if (!pack) throw new Refusal("This product has no pack photo. Save one with product_photos_save first: the tool needs the real pack.");
    if (pack.kind !== "pack") throw new Refusal(`Photo ${name} is not a pack photo.`);
    return pack.key;
  }

  /** A draft, a final or a repair of one: a picture a check or a repair can work on. */
  private async rendered(batchId: string, imageId: string): Promise<BatchImage> {
    const image = await this.deps.images.get(batchId, imageId);
    if (!RENDERED.includes(image.kind)) throw new Refusal(`Picture ${imageId} is a ${image.kind}. This tool works on a draft, a final, or a repair of one.`);
    return image;
  }

  private async start(
    tool: PixelTool,
    batchId: string,
    input: Record<string, unknown>,
    about: { imageId?: string; out?: Omit<NonNullable<StoredJob["out"]>, "key">; layout?: NonNullable<StoredJob["layout"]> },
  ): Promise<PixelView> {
    const { jobs, runner } = this.deps;
    if (!runner) throw new Refusal("The pixel tools are not deployed in this studio.");
    const id = randomUUID();
    const job = await jobs.add({
      id,
      batchId,
      tool,
      input,
      resultKey: `jobs/${batchId}/${id}.json`,
      ...(about.imageId ? { imageId: about.imageId } : {}),
      ...(about.out ? { out: { ...about.out, key: `batches/${batchId}/${about.out.kind}s/${id}.jpg` } } : {}),
      ...(about.layout ? { layout: about.layout } : {}),
    });
    await runner.start({ jobId: id, batchId, tool, input, resultKey: job.resultKey, ...(job.out ? { outKey: job.out.key } : {}) });
    return { ...jobView(job), next: "pixel_status reads the result. It takes a few seconds." };
  }

  /** The draft or final a picture stands for. */
  private root = (image: BatchImage) => image.rootId ?? image.id;

  async skeleton(input: { batchId: string; ideaId: string; placement: Record<string, unknown>; pack?: string }): Promise<PixelView> {
    const { batches } = this.deps;
    const batch = await batches.get(input.batchId);
    if (batch.kind === "v4") throw new Refusal("A winning-format ad (v4) has no skeleton and no render: it is a layout built in code from the real photos. Build each draft with layout_build.");
    if (!SKELETON_STATES.includes(batch.state)) throw new Refusal(`A skeleton is made before a draft. This batch is at "${batch.state}".`);
    if (!(await batches.ideas(batch.id)).some((idea) => idea.id === input.ideaId)) throw new Refusal(`This batch has no idea ${input.ideaId}.`);
    if (!input.placement.plan && !input.placement.bg) throw new Refusal("A skeleton needs the canvas colour (bg), or a plan that has one.");
    const placement = input.placement.plan ? { ...input.placement, plan: await this.planPhotos(batch.productId, planColours(input.placement.plan)) } : input.placement;
    const product = await this.deps.brands.product(batch.productId);
    const firstPack = product.photos.find((photo) => photo.kind === "pack");
    const planProducts = (input.placement.plan as { products?: { photo?: string }[] } | undefined)?.products ?? [];
    const firstPlanPhoto = planProducts[0]?.photo;
    const planPack =
      firstPlanPhoto &&
      /^pack-\d{1,2}$/.test(firstPlanPhoto) &&
      planProducts.every((entry) => entry.photo === firstPlanPhoto) &&
      photoNamed(product, firstPlanPhoto)?.kind === "pack"
        ? firstPlanPhoto
        : undefined;
    const packName = input.pack ?? planPack ?? (firstPack ? "pack-1" : undefined);
    const pack = packName ? photoNamed(product, packName) : undefined;
    if (input.pack && pack?.kind !== "pack") throw new Refusal(`This product has no pack photo named ${input.pack}.`);
    // A v2 ad for a packaged product always heroes at least one saved pack-* photo (never a standalone prop/partner item).
    if (batch.kind === "v2" && firstPack && planProducts.length > 0 && !planProducts.some((entry) => !entry.photo || photoNamed(product, entry.photo)?.kind === "pack")) {
      throw new Refusal(`Every ${batch.kind} skeleton for a packaged product must include at least one saved pack-* photo of the saved product, never a prop or partner item alone.`);
    }
    // A product with no pack (a cake, a dish) is still built from real photos: each item of the plan names one.
    const named = (input.placement.plan as { products?: { photo?: string }[] } | undefined)?.products?.every((entry) => entry.photo);
    if (!pack && !named) {
      throw new Refusal('Real photos first: this product has no pack photo, so the skeleton is a plan in which each item names a saved real photo of the product ("food-1", "prop-1"). Save the photos with product_save.');
    }
    const workerPlanProducts = (placement.plan as { products?: { photoKey?: string }[] } | undefined)?.products;
    const allPlanItemsHavePhotos = Boolean(workerPlanProducts?.length && workerPlanProducts.every((entry) => entry.photoKey));
    const workerPlacement = { ...placement };
    delete workerPlacement.packKey;
    if (pack && !allPlanItemsHavePhotos) workerPlacement.packKey = pack.key;
    return this.start(
      "skeleton",
      batch.id,
      workerPlacement,
      { out: { kind: "skeleton", ideaId: input.ideaId, ...(pack && packName ? { pack: packName } : {}) } },
    );
  }

  /** A plan product that names another real photo of the product ("food-2", "prop-1") gets that photo's key. An agent never types a key. */
  /**
   * A draft or a final of a winning-format ad (v4): a layout built in code from clean cutouts of the real photos, on the brand's flat colours.
   * No image model is called and nothing is paid. A final is the layout of the picked draft again, at full size.
   */
  async layout(input: LayoutInput): Promise<PixelView> {
    const { batches, brands, images, jobs, renders, board, facts, critic } = this.deps;
    let batch = await batches.get(input.batchId);
    if (batch.kind !== "v4") throw new Refusal("Only a winning-format batch (v4) is built as a layout. A v1, v2 or v3 picture is rendered (render_submit).");
    const idea = (await batches.ideas(batch.id)).find((saved) => saved.id === input.ideaId);
    if (!idea) throw new Refusal(`This batch has no idea ${input.ideaId}. batch_get gives its ideas.`);
    const all = (await renders.list(batch.id)).filter((render) => render.ideaId === idea.id && render.layout && render.status === "done");

    if (input.fromId) {
      if (!["waiting_pick", "finals"].includes(batch.state)) throw new Refusal(`A final is built after the owner's pick. This batch is at "${batch.state}".`);
      const from = await images.get(batch.id, input.fromId);
      if (from.kind !== "draft" || from.ideaId !== idea.id) throw new Refusal(`Picture ${from.id} is not a draft of idea ${idea.id}.`);
      await board.allow(batch, idea.id, from);
      if (all.filter((render) => render.kind === "final").length >= FINALS_PER_IDEA) throw new Refusal(`Idea ${idea.id} has had ${FINALS_PER_IDEA} finals. Tell the owner before more are made.`);
      const picked = await jobs.get(batch.id, from.id);
      if (!picked.layout) throw new Refusal(`Picture ${from.id} is not a layout.`);
      // The same layout at full size: every place in it is a share of the picture.
      const view = await this.start("layout_build", batch.id, { ...picked.input, size: LAYOUT_SIZES.final }, { out: { kind: "final", ideaId: idea.id, fromId: from.id }, layout: { variant: picked.layout.variant } });
      if (batch.state === "waiting_pick") await batches.move(batch, "finals", "layout_build");
      return { ...view, next: `The final is the layout of the picked draft at full size; the variant, the colours and the items you gave were not used. ${view.next}` };
    }

    if (!LAYOUT_STATES.includes(batch.state)) {
      if (batch.state === "judged") throw new Refusal(`layout_build cannot run yet: the batch is at "judged". The step that is missing: the owner's yes to the words of each idea (copy_approve).`);
      throw new Refusal(`A draft is built before the board is checked. This batch is at "${batch.state}".`);
    }
    if ((await critic.ranks(batch.id)).has(idea.id)) throw new Refusal("A draft is built again before the critic ranks the drafts. The owner picks among the drafts as they are.");
    const composition = input.composition;
    const template = idea.formatArchetype as V4LayoutFormat | undefined;
    if (composition && template) throw new Refusal(`Idea ${idea.id} has the fixed format ${template}. A composition is for an idea that remakes its reference (no formatArchetype).`);
    if (!composition && !template && idea.remake) throw new Refusal(`Idea ${idea.id} remakes ${idea.swipeRefId}. Look at that reference (v4_swipe_get) and give its structure as composition.`);
    if (!composition && (!template || !V4_LAYOUT_FORMATS.includes(template))) throw new Refusal(`Idea ${idea.id} has the format "${template ?? "none"}", which the studio cannot build. The formats it builds: ${V4_LAYOUT_FORMATS.join(", ")}.`);
    const brand = await brands.brand(batch.brandId);
    const palette = new Set([...brand.palette.map((entry) => hex(entry.hex)), "FFFFFF"]);
    const colours = { bg: input.bg, ink: input.ink, accent: input.accent };
    for (const [name, colour] of Object.entries(colours)) {
      if (!colour) throw new Refusal(`Give ${name}: a colour of the brand's palette, as RRGGBB.`);
      if (!palette.has(hex(colour))) throw new Refusal(`${name} ${hex(colour)} is not in the brand's saved palette (${[...palette].join(", ")}). A layout is set in the brand's own colours, or on white.`);
    }
    // What a remake prints is checked as the items of a fixed layout are: each number and price is in a named fact.
    const printed = (composition?.parts ?? []).flatMap((part) => [part.text, part.price, part.was, part.kind === "stars" && typeof part.rating === "number" ? `Rated ${part.rating}` : undefined]).filter((text): text is string => typeof text === "string" && text.trim().length > 0);
    const items: LayoutItems = composition ? { callouts: printed.map((text) => ({ text })) } : (input.items ?? {});
    const known = await facts.list(batch.productId);
    const unknown = (input.facts ?? []).filter((factId) => !known.some((fact) => fact.id === factId));
    if (unknown.length > 0) throw new Refusal(`No saved fact of this product has the id ${unknown.join(", ")}. facts_list gives the facts.`);
    const faults = layoutFaults(items, known.filter((fact) => input.facts?.includes(fact.id)), idea.stage);
    if (faults.length > 0) throw new Refusal(`The layout is not built: ${faults.join("; ")}.`);

    const product = await brands.product(batch.productId);
    const names = input.products ?? (idea.shows ?? []).filter((name) => name.startsWith("pack-")).slice(0, 1);
    const most = composition ? 3 : (LAYOUT_PRODUCTS[template as V4LayoutFormat] ?? 1);
    // A remake of a reference made of words alone has no pack part, and so needs no photo.
    const wordsOnly = !!composition && !composition.parts.some((part) => part.kind === "pack");
    if (wordsOnly && names.length > 0) throw new Refusal(`The composition has no pack part, and products names ${names.join(", ")}. Give a pack part for each photo, or leave products empty for a remake made of words alone.`);
    if (!wordsOnly && (names.length < 1 || names.length > most)) throw new Refusal(`The ${template ?? "remake"} layout shows ${most > 1 ? `1 to ${most} real photos` : "one real photo"} of the product. Name ${most > 1 ? "them" : "it"} in products, from the idea's shows.`);
    // An idea that shows the pack keeps it in the ad: a detail photo alone is not the product the buyer looks for.
    const packs = (idea.shows ?? []).filter((name) => name.startsWith("pack-"));
    if (packs.length > 0 && !names.some((name) => packs.includes(name))) throw new Refusal(`Idea ${idea.id} shows the pack (${packs.join(", ")}). Name a pack photo in products: a layout does not leave the pack out.`);
    const photos = names.map((name) => {
      const photo = (idea.shows ?? []).includes(name) ? photoNamed(product, name) : undefined;
      if (!photo) throw new Refusal(`Idea ${idea.id} does not show ${name}. A layout shows only the real photos its idea names in shows: ${(idea.shows ?? []).join(", ") || "none"}.`);
      return { photoKey: photo.key };
    });

    const family = input.family ?? brand.fonts[0];
    const font = fontOf(brand.fontFiles, family, input.weight);
    if (!font) throw new Refusal(`The studio holds no font file ${family ? `of "${family}" ` : ""}for this brand. Save the brand's own font with font_save (the headline weight and the subline weight).`);
    const sub = fontOf(brand.fontFiles, input.subFamily ?? font.family, input.subWeight) ?? font;
    // A variant that is still being built holds its place: a second build of it before the first is read would count as one more draft.
    if (composition?.parts.some((part) => part.kind === "pack" && (part.photo ?? 0) >= photos.length)) throw new Refusal(`A pack part names a photo that products does not hold (${names.join(", ")}): photo counts from 0.`);
    const busy = (await jobs.building(batch.id, idea.id)).find((job) => job.layout?.variant === input.variant);
    if (busy) throw new Refusal(`Variant ${input.variant} of idea ${idea.id} is being built (job ${busy.id}). Read it with pixel_status first; a build after that takes its place.`);
    // A variant built again takes the place of the first one, so an idea never has more than its three.
    const before = all.filter((render) => render.kind === "draft" && render.layout === input.variant).at(-1);
    const view = await this.start(
      "layout_build",
      batch.id,
      {
        ...(composition ? { composition } : { template }),
        variant: input.variant,
        size: LAYOUT_SIZES.draft,
        bg: hex(colours.bg as string),
        ink: hex(colours.ink as string),
        accent: hex(colours.accent as string),
        fontKey: font.key,
        ...(sub.key !== font.key ? { subFontKey: sub.key } : {}),
        weight: input.weight,
        subWeight: input.subWeight,
        products: photos,
        ...(composition ? {} : { items }),
      },
      { out: { kind: "draft", ideaId: idea.id }, layout: { variant: input.variant, ...(before ? { redoOf: before.id } : {}) } },
    );
    // Nothing is paid for a layout, so the batch passes the price step with no estimate to read.
    if (batch.state === "worded") batch = await batches.move(batch, "priced", "layout_build");
    if (batch.state === "priced") await batches.move(batch, "drafting", "layout_build");
    return view;
  }

  private async planPhotos(productId: string, plan: unknown): Promise<unknown> {
    const { products, ...rest } = plan as { products: ({ photo?: string } & Record<string, unknown>)[] };
    if (!products.some((entry) => entry.photo)) return plan;
    const product = await this.deps.brands.product(productId);
    return {
      ...rest,
      products: products.map(({ photo, ...entry }) => {
        if (!photo) return entry;
        const found = photoNamed(product, photo);
        if (!found) throw new Refusal(`Real photos first: this product has no photo ${photo}. Find a real one (image_search or the brand's own pages) and save it with product_save.`);
        return { ...entry, photoKey: found.key };
      }),
    };
  }

  async packCheck(input: { batchId: string; imageId: string; noPack?: boolean; at?: [number, number]; bg?: string; sideways?: boolean; tilted?: boolean; box?: number[]; pack?: number; photo?: string; item?: number }): Promise<PixelView | NoPackCheckView> {
    const image = await this.rendered(input.batchId, input.imageId);
    if (input.noPack) {
      const { batches, images, checks, board, now } = this.deps;
      if ((await checks.measuredBy(input.batchId, image.id)).includes(PACK_CHECK)) {
        throw new Refusal("This picture already has a pack measure. Measure the pack again, or redo the picture.");
      }
      const batch = await batches.get(input.batchId);
      const evidence = await board.packEvidence(batch, image, await images.list(input.batchId));
      if (evidence.direct) throw new Refusal("This picture was built with a pack photo, so measure its pack.");
      if (batch.kind !== "v3" || (image.kind !== "draft" && image.kind !== "final") || !evidence.rough) {
        throw new Refusal("noPack is only for a v3 draft or final whose pack came only from its concept rough.");
      }
      await checks.measure(input.batchId, image.id, PACK_CHECK, null, now().toISOString(), input.pack ?? 1);
      const { batch: progressed, missing } = await board.progress(batch);
      return {
        batchId: input.batchId,
        imageId: image.id,
        tool: "pack_check",
        status: "done",
        line: "no pack shown",
        passed: true,
        state: progressed.state,
        ...(missing.length > 0 ? { stillMissing: missing } : {}),
      };
    }
    if (!input.at) throw new Refusal("Give at to measure the pack, or set noPack: true.");
    if (!input.bg) throw new Refusal("Give bg to measure the pack, or set noPack: true.");
    const at = input.at;
    const bg = input.bg;
    const sideways = input.sideways ?? false;
    const { batchId: _batchId, imageId: _imageId, noPack: _noPack, box: around, photo, item, pack, tilted } = input;
    // `box` in a job is the pack's box in the pack photo, so the box round the drawn pack goes as `around`.
    const { number, hint, ...reference } = await this.packRef(input.batchId, image, {
      requirePackLabel: true,
      ...(photo !== undefined ? { photo } : {}),
      ...(item !== undefined ? { item } : {}),
      ...(pack !== undefined ? { pack } : {}),
    });
    return this.start(
      "pack_check",
      input.batchId,
      {
        at,
        bg,
        sideways,
        ...(tilted !== undefined ? { tilted } : {}),
        pack: number,
        ...(around ? { around } : hint && !tilted ? { hint } : {}),
        ...reference,
        renderKey: image.key,
      },
      { imageId: image.id },
    );
  }

  async capCheck(input: { batchId: string; imageId: string; box: number[]; split: number; pack?: number }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    return this.start("cap_check", input.batchId, { box: input.box, split: input.split, ...(input.pack ? { pack: input.pack } : {}), renderKey: image.key }, { imageId: image.id });
  }

  async pickCheck(input: { batchId: string; imageId: string }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const all = await this.deps.images.list(input.batchId);
    const root = image.rootId ? await this.deps.images.get(input.batchId, image.rootId) : image;
    if (root.kind !== "final" || !root.fromId) {
      throw new Refusal("pick_check measures a final (or its repair) against the draft the owner picked.");
    }
    const draft = await this.deps.images.get(input.batchId, root.fromId);
    const picked = countedOf(draft, all.filter((entry) => entry.createdAt <= root.createdAt));
    return this.start("pick_check", input.batchId, { draftKey: picked.key, renderKey: image.key }, { imageId: image.id });
  }

  /** What the skeleton of a picture was made with, through its draft when the picture is a final or a repair. */
  private async skeletonContext(batchId: string, image: BatchImage): Promise<SkeletonContext> {
    const { batches, brands, images, jobs, renders } = this.deps;
    const batch = await batches.get(batchId);
    const product = await brands.product(batch.productId);
    const allImages = await images.list(batchId);
    const imageById = new Map(allImages.map((entry) => [entry.id, entry] as const));
    imageById.set(image.id, image);
    const allRenders = await renders.list(batchId);
    const renderById = new Map(allRenders.map((entry) => [entry.id, entry] as const));
    const pending = [image.id];
    const seen = new Set<string>();
    const lineagePacks: string[] = [];
    let skeleton: BatchImage | undefined;
    while (pending.length > 0) {
      const id = pending.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const current = imageById.get(id);
      const render = renderById.get(id);
      if (current?.kind === "skeleton" && !skeleton) skeleton = current;
      for (const name of [...(render?.packPhotos ?? []), ...(render?.pack ? [render.pack] : [])]) {
        if (!lineagePacks.includes(name)) lineagePacks.push(name);
      }
      if (render) {
        for (const name of roughPackReferences(render, allRenders, allImages, batch.kind, product)) {
          if (!lineagePacks.includes(name)) lineagePacks.push(name);
        }
      }
      const parents = [current?.fromId, current?.rootId, render?.fromId].filter((parent): parent is string => typeof parent === "string");
      for (const parent of parents.reverse()) pending.push(parent);
    }
    const input = skeleton
      ? { ...(await jobs.get(batchId, skeleton.id)).input, ...(skeleton.pack ? { pack: skeleton.pack } : {}) }
      : {};
    return { ...(skeleton ? { skeleton } : {}), input, lineagePacks, product };
  }

  private async packRef(
    batchId: string,
    image: BatchImage,
    options: { photo?: string; pack?: number; item?: number; requirePackLabel?: boolean } = {},
    context?: SkeletonContext,
  ): Promise<PackReference> {
    const skeletonContext = context ?? await this.skeletonContext(batchId, image);
    const { product } = skeletonContext;
    const productPacks = product.photos.filter((entry) => entry.kind === "pack");
    const productPackKeys = new Set(productPacks.map((entry) => entry.key));
    const { skeleton, input, lineagePacks } = skeletonContext;
    const packNameForKey = (key: string) => {
      const index = productPacks.findIndex((entry) => entry.key === key);
      return index >= 0 ? `pack-${index + 1}` : undefined;
    };
    let defaultName = typeof input.pack === "string" ? input.pack : undefined;
    if (!defaultName && typeof input.packKey === "string") defaultName = packNameForKey(input.packKey);
    const namedDefault = defaultName ? photoNamed(product, defaultName) : undefined;
    const defaultPhoto = namedDefault?.kind === "pack" ? namedDefault : undefined;
    const firstProductPack = productPacks[0];
    const lineagePackNames = lineagePacks.filter((name) => photoNamed(product, name)?.kind === "pack");
    const lineagePackKeys = new Set(lineagePackNames.flatMap((name) => {
      const photo = photoNamed(product, name);
      return photo?.kind === "pack" ? [photo.key] : [];
    }));
    const plan = input.plan as { products?: { cx: number; base?: number; height?: number; photoKey?: string; cutout?: Record<string, unknown>; box?: number[] }[] } | undefined;
    const planItems = (plan?.products ?? [])
      .map((item, index) => ({ item, index }));
    const isPackItem = ({ item }: typeof planItems[number]) => !item.photoKey || productPacks.some((entry) => entry.key === item.photoKey);
    const packItems = planItems
      .filter(isPackItem)
      .sort((left, right) => left.item.cx - right.item.cx || left.index - right.index);
    const planPackKeys = new Set(packItems.flatMap(({ item }) => {
      const selected = item.photoKey ? productPacks.find((entry) => entry.key === item.photoKey) : defaultPhoto ?? firstProductPack;
      return selected ? [selected.key] : [];
    }));
    const mayShowMultiplePacks = packItems.length > 1
      || new Set([...planPackKeys, ...lineagePackKeys]).size > 1;
    if (options.requirePackLabel && options.pack === undefined && mayShowMultiplePacks) {
      throw new Refusal("This picture's layout and references use more than one pack photo: give pack, the pack's number from the left in this picture (1 if it shows only one pack).");
    }
    const number = options.pack ?? 1;
    const hintOf = (source: { cx?: unknown; base?: unknown; height?: unknown }): PackHint | undefined =>
      typeof source.cx === "number" && typeof source.base === "number" && typeof source.height === "number"
        ? { cx: source.cx, base: source.base, height: source.height }
        : undefined;
    const itemRef = (entry: typeof packItems[number]): PackReference => {
      const { item } = entry;
      const selected = item.photoKey ? productPacks.find((entry) => entry.key === item.photoKey) : defaultPhoto ?? firstProductPack;
      if (!selected) throw new Refusal("This product has no pack photo. Save one with product_photos_save first: the tool needs the real pack.");
      const cutout = item.photoKey ? item.cutout : input.cutout as Record<string, unknown> | undefined;
      const box = item.photoKey ? item.box : input.box as number[] | undefined;
      const hint = hintOf(item);
      return {
        packKey: selected.key,
        ...(cutout ? { cutout } : {}),
        ...(box ? { box } : {}),
        ...(hint ? { hint } : {}),
        number,
      };
    };
    const selectedPhoto = options.photo !== undefined ? photoNamed(product, options.photo) : undefined;
    if (options.item !== undefined) {
      const selectedItem = planItems[options.item - 1];
      if (!selectedItem || !isPackItem(selectedItem)) {
        throw new Refusal(`This picture's plan has no pack at item ${options.item}.`);
      }
      const reference = itemRef(selectedItem);
      if (options.photo !== undefined && (selectedPhoto?.kind !== "pack" || selectedPhoto.key !== reference.packKey)) {
        throw new Refusal(`This picture's pack at item ${options.item} does not use pack photo ${options.photo}.`);
      }
      return reference;
    }
    const candidates = options.photo !== undefined && selectedPhoto?.kind === "pack"
      ? packItems.filter(({ item }) => {
          const itemPhoto = item.photoKey ? productPacks.find((entry) => entry.key === item.photoKey) : defaultPhoto ?? firstProductPack;
          return itemPhoto?.key === selectedPhoto.key;
        })
      : options.photo === undefined ? packItems : [];
    if (candidates.length > 0) {
      const references = candidates.map((candidate) => itemRef(candidate));
      const firstReference = references[0]!;
      const sameReference = references.every((reference) =>
        reference.packKey === firstReference.packKey
        && isDeepStrictEqual(effectiveCutout(reference.cutout), effectiveCutout(firstReference.cutout))
        && isDeepStrictEqual(reference.box, firstReference.box),
      );
      if (!sameReference) {
        throw new Refusal("Packs of this plan use different photos or crops: give item, the pack's place in the skeleton plan (1 for the first).");
      }
      if (candidates.length === 1) return firstReference;
      const { hint: _ignored, ...withoutHint } = firstReference;
      return withoutHint;
    }

    if (options.photo !== undefined) {
      if (selectedPhoto?.kind === "pack" && lineagePackKeys.has(selectedPhoto.key)) return { packKey: selectedPhoto.key, number };
      throw new Refusal(`This picture did not use pack photo ${options.photo}.`);
    }

    const hasPackItem = planShowsPack(plan, productPackKeys);
    const firstLineagePack = lineagePackNames[0] ? photoNamed(product, lineagePackNames[0]) : undefined;
    if (!hasPackItem) {
      if (lineagePackNames.length === 0) throw new Refusal("This picture's plan has no pack 1.");
      if (firstLineagePack?.kind === "pack") return { packKey: firstLineagePack.key, number };
    }
    if (skeleton && defaultPhoto) {
      const hint = hintOf(input);
      return {
        packKey: defaultPhoto.key,
        ...(input.cutout ? { cutout: input.cutout as Record<string, unknown> } : {}),
        ...(input.box ? { box: input.box as number[] } : {}),
        ...(hint ? { hint } : {}),
        number,
      };
    }
    const fallback = firstLineagePack?.kind === "pack" ? firstLineagePack : firstProductPack;
    if (!fallback) throw new Refusal("This product has no pack photo. Save one with product_photos_save first: the tool needs the real pack.");
    return { packKey: fallback.key, number };
  }

  private async planOf(batchId: string, image: BatchImage, context?: SkeletonContext): Promise<unknown> {
    const { plan } = (context ?? await this.skeletonContext(batchId, image)).input;
    if (!plan) throw new Refusal("A reprint needs the plan of the skeleton the picture was built round. This picture's skeleton was made without a plan: repair it with product_swap, or render it again.");
    return plan;
  }

  async reprint(input: { batchId: string; imageId: string; face: number[] }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const context = await this.skeletonContext(input.batchId, image);
    const plan = await this.planOf(input.batchId, image, context);
    const products = (plan as { products?: { photoKey?: unknown }[] }).products ?? [];
    if (products.some(({ photoKey }) => photoKey !== undefined)) {
      throw new Refusal("A reprint works on a plan built round the default pack photo; repair this picture with product_swap.");
    }
    const { number, ...reference } = await this.packRef(
      input.batchId,
      image,
      { pack: 1 },
      context,
    );
    return this.start(
      "reprint",
      input.batchId,
      { face: input.face, plan, ...reference, pack: number, renderKey: image.key },
      { imageId: image.id, out: { kind: "reprint", fromId: image.id, rootId: this.root(image), ...(image.ideaId ? { ideaId: image.ideaId } : {}) } },
    );
  }

  async swap(input: { batchId: string; imageId: string; old: number[]; scale?: number; cx?: number; lowerOnly: boolean; bandTop?: number; photo?: string; pack?: number; item?: number }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const { batchId: _batchId, imageId: _imageId, photo, item, pack, ...rest } = input;
    const { number, ...reference } = await this.packRef(input.batchId, image, {
      pack: pack ?? 1,
      ...(photo !== undefined ? { photo } : {}),
      ...(item !== undefined ? { item } : {}),
    });
    return this.start(
      "swap",
      input.batchId,
      { ...rest, ...reference, pack: number, renderKey: image.key },
      { imageId: image.id, out: { kind: "swap", fromId: image.id, rootId: this.root(image), ...(image.ideaId ? { ideaId: image.ideaId } : {}) } },
    );
  }

  async finish(input: { batchId: string; imageId: string; strength: number; sharp: number[][]; keep: string[] }): Promise<PixelView> {
    const { images } = this.deps;
    const image = await this.rendered(input.batchId, input.imageId);
    const root = image.rootId ? await images.get(input.batchId, image.rootId) : image;
    if (root.kind !== "final" && root.kind !== "draft") throw new Refusal("The real-camera finish goes on a draft or a final, or on a repair of one.");
    return this.start(
      "photo_finish",
      input.batchId,
      { strength: input.strength, sharp: input.sharp, keep: input.keep, seed: seedOf(root.id), renderKey: image.key },
      { imageId: image.id, out: { kind: "finish", fromId: image.id, rootId: root.id, ...(image.ideaId ? { ideaId: image.ideaId } : {}) } },
    );
  }

  async foodCrop(input: { batchId: string; imageId: string; box: number[]; photo: number }): Promise<PixelView> {
    const { batches, brands } = this.deps;
    const image = await this.rendered(input.batchId, input.imageId);
    const food = (await brands.product((await batches.get(input.batchId)).productId)).photos.filter((photo) => photo.kind === "food");
    const chosen = food[input.photo - 1];
    if (!chosen) throw new Refusal(food.length === 0 ? "This product has no food photo of the brand's own to compare with. Save one with product_photos_save." : `This product has ${food.length} food photo(s). Give a number from 1 to ${food.length}.`);
    return this.start(
      "food_crop",
      input.batchId,
      { box: input.box, renderKey: image.key, foodKey: chosen.key },
      { imageId: image.id, out: { kind: "food_crop", fromId: image.id, rootId: this.root(image), ...(image.ideaId ? { ideaId: image.ideaId } : {}) } },
    );
  }

  /** A repair that makes a new picture, which then stands for the draft or the final. */
  private repair(tool: PixelTool, kind: ImageKind, batchId: string, image: BatchImage, input: Record<string, unknown>): Promise<PixelView> {
    return this.start(tool, batchId, { ...input, renderKey: image.key }, { imageId: image.id, out: { kind, fromId: image.id, rootId: this.root(image), ...(image.ideaId ? { ideaId: image.ideaId } : {}) } });
  }

  async foodGrade(input: { batchId: string; imageId: string; photo: number; refBox: number[]; regions: number[][]; strength: number; refBg?: number[]; satMin?: number; dist?: number }): Promise<PixelView> {
    const { batches, brands } = this.deps;
    const image = await this.rendered(input.batchId, input.imageId);
    const food = (await brands.product((await batches.get(input.batchId)).productId)).photos.filter((photo) => photo.kind === "food");
    const chosen = food[input.photo - 1];
    if (!chosen) throw new Refusal(`This product has ${food.length} food photo(s) of the brand's own. The colour is matched to a real close-up: save one with product_save.`);
    const { batchId: _batchId, imageId: _imageId, photo: _photo, ...rest } = input;
    return this.repair("food_grade", "grade", input.batchId, image, { ...rest, foodKey: chosen.key });
  }

  async relight(input: { batchId: string; imageId: string; box: number[]; light: "left" | "right"; floor: number[] } & Record<string, unknown>): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const { batchId: _batchId, imageId: _imageId, ...rest } = input;
    return this.repair("relight", "relight", input.batchId, image, rest);
  }

  async boxPrint(input: { batchId: string; imageId: string; face: number[]; blocks: Record<string, unknown>[] }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    return this.repair("box_print", "box_print", input.batchId, image, { face: input.face, blocks: input.blocks, packKey: await this.packKey(input.batchId) });
  }

  async exposure(input: { batchId: string; imageId: string; gain?: number; shoulder?: number; measure?: number[]; refImageId?: string; refBox?: number[] }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    if (input.measure !== undefined) {
      if (!input.refImageId || !input.refBox) throw new Refusal("Measuring exposure against a draft needs refImageId and refBox.");
      const ref = await this.rendered(input.batchId, input.refImageId);
      return this.start(
        "photo_exposure",
        input.batchId,
        { renderKey: image.key, refKey: ref.key, measure: input.measure, refBox: input.refBox },
        { imageId: image.id },
      );
    }
    if (input.gain === undefined) throw new Refusal("Give gain to adjust whole-picture exposure, or measure + refImageId + refBox to compare brightness.");
    return this.repair("photo_exposure", "exposure", input.batchId, image, {
      gain: input.gain,
      ...(input.shoulder !== undefined ? { shoulder: input.shoulder } : {}),
    });
  }

  async shapeFix(input: { batchId: string; imageId: string; body: string; at: number[]; packAt: number[]; photo?: string; pack?: number; item?: number; capH?: number; tolerance?: number; maxChange?: number }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const { batchId: _batchId, imageId: _imageId, photo, pack, item, ...rest } = input;
    const selectedPhoto = photo ?? (pack !== undefined ? `pack-${pack}` : undefined);
    const reference = await this.packRef(input.batchId, image, {
      ...(selectedPhoto !== undefined ? { photo: selectedPhoto } : {}),
      ...(item !== undefined ? { item } : {}),
    });
    return this.repair("shape_fix", "shape_fix", input.batchId, image, { ...rest, packKey: reference.packKey });
  }

  async labelTransfer(input: { batchId: string; imageId: string; body: string; at: number[]; packAt: number[]; photo?: string; pack?: number; item?: number; inset?: number[]; minScore?: number; lightPrint?: boolean }): Promise<PixelView> {
    const image = await this.rendered(input.batchId, input.imageId);
    const { batchId: _batchId, imageId: _imageId, photo, pack, item, ...rest } = input;
    const selectedPhoto = photo ?? (pack !== undefined ? `pack-${pack}` : undefined);
    const reference = await this.packRef(input.batchId, image, {
      ...(selectedPhoto !== undefined ? { photo: selectedPhoto } : {}),
      ...(item !== undefined ? { item } : {}),
    });
    return this.repair("label_transfer", "label_transfer", input.batchId, image, { ...rest, packKey: reference.packKey });
  }

  async lockMeasure(input: { batchId: string; imageId: string; lockImageId: string; maskImageId?: string; blackImageId?: string; whiteImageId?: string; tol?: number; band?: number; search?: number }): Promise<PixelView> {
    const { images } = this.deps;
    const render = await this.rendered(input.batchId, input.imageId);
    const lock = await images.get(input.batchId, input.lockImageId);
    const payload: Record<string, unknown> = {
      lockKey: lock.key,
      renderKey: render.key,
      ...(input.tol !== undefined ? { tol: input.tol } : {}),
      ...(input.band !== undefined ? { band: input.band } : {}),
      ...(input.search !== undefined ? { search: input.search } : {}),
    };
    if (input.maskImageId) {
      payload.maskKey = (await images.get(input.batchId, input.maskImageId)).key;
    } else if (input.blackImageId && input.whiteImageId) {
      payload.blackKey = (await images.get(input.batchId, input.blackImageId)).key;
      payload.whiteKey = (await images.get(input.batchId, input.whiteImageId)).key;
    } else {
      throw new Refusal(
        "lock_measure needs maskImageId, or both blackImageId and whiteImageId " +
          "(call skeleton twice with the same product placement, omitting surface/props, using bg='000000' and bg='FFFFFF' for an exact product matte; free)."
      );
    }
    return this.start("lock_measure", input.batchId, payload, { imageId: render.id });
  }

  async printPatch(input: { batchId: string; imageId: string; skeletonImageId: string; mode: "disc" | "ink"; box?: number[]; maskImageId?: string; occluderImageId?: string; search?: number }): Promise<PixelView> {
    const { images } = this.deps;
    const render = await this.rendered(input.batchId, input.imageId);
    const skeleton = await images.get(input.batchId, input.skeletonImageId);
    return this.repair("print_patch", "print_patch", input.batchId, render, {
      skeletonKey: skeleton.key,
      mode: input.mode,
      ...(input.box !== undefined ? { box: input.box } : {}),
      ...(input.maskImageId ? { maskKey: (await images.get(input.batchId, input.maskImageId)).key } : {}),
      ...(input.occluderImageId ? { occluderKey: (await images.get(input.batchId, input.occluderImageId)).key } : {}),
      ...(input.search !== undefined ? { search: input.search } : {}),
    });
  }

  async paperClean(input: { batchId: string; imageId: string; faceImageId?: string; faceBox?: number[]; mode: "poly" | "blocks"; boxes?: number[][]; keeps?: number[][] }): Promise<PixelView> {
    const { images } = this.deps;
    const render = await this.rendered(input.batchId, input.imageId);
    if (!input.faceImageId && !input.faceBox) throw new Refusal("paper_clean needs faceBox [x0,y0,x1,y1] or faceImageId.");
    return this.repair("paper_clean", "paper_clean", input.batchId, render, {
      ...(input.faceImageId ? { faceKey: (await images.get(input.batchId, input.faceImageId)).key } : {}),
      ...(input.faceBox !== undefined ? { faceBox: input.faceBox } : {}),
      mode: input.mode,
      ...(input.boxes !== undefined ? { boxes: input.boxes } : {}),
      ...(input.keeps !== undefined ? { keeps: input.keeps } : {}),
    });
  }

  async detailMerge(input: { batchId: string; draftImageId: string; finalImageId: string; sigma?: number; draftOnlyImageId?: string }): Promise<PixelView> {
    const { images } = this.deps;
    const draft = await this.rendered(input.batchId, input.draftImageId);
    const final = await this.rendered(input.batchId, input.finalImageId);
    return this.repair("detail_merge", "detail_merge", input.batchId, final, {
      draftKey: draft.key,
      finalKey: final.key,
      ...(input.sigma !== undefined ? { sigma: input.sigma } : {}),
      ...(input.draftOnlyImageId ? { draftOnlyKey: (await images.get(input.batchId, input.draftOnlyImageId)).key } : {}),
    });
  }

  async patchMerge(input: { batchId: string; baseImageId?: string; basePhoto?: string; renderImageId: string; boxes?: number[][]; ellipses?: number[][]; feather?: number; search?: number; maxDiff?: number }): Promise<PixelView> {
    const { batches, brands, images } = this.deps;
    const render = await this.rendered(input.batchId, input.renderImageId);
    let baseKey: string;
    if (input.baseImageId) {
      // Allow any batch image (skeleton, draft, final, or repair) as the preserved base photo.
      baseKey = (await images.get(input.batchId, input.baseImageId)).key;
    } else if (input.basePhoto) {
      const product = await brands.product((await batches.get(input.batchId)).productId);
      const chosen = photoNamed(product, input.basePhoto);
      if (!chosen) throw new Refusal(`Product photo "${input.basePhoto}" was not found for patch_merge.`);
      baseKey = chosen.key;
    } else {
      throw new Refusal("patch_merge needs baseImageId or basePhoto.");
    }
    return this.repair("patch_merge", "patch_merge", input.batchId, render, {
      baseKey,
      ...(input.boxes !== undefined ? { boxes: input.boxes } : {}),
      ...(input.ellipses !== undefined ? { ellipses: input.ellipses } : {}),
      ...(input.feather !== undefined ? { feather: input.feather } : {}),
      ...(input.search !== undefined ? { search: input.search } : {}),
      ...(input.maxDiff !== undefined ? { maxDiff: input.maxDiff } : {}),
    });
  }

  async toneMatch(input: { batchId: string; imageId: string; refPhoto?: string; refImageId?: string; refBox: number[]; maskImageId?: string; box?: number[]; hue?: number[] }): Promise<PixelView> {
    const { batches, brands, images } = this.deps;
    const render = await this.rendered(input.batchId, input.imageId);
    let refKey: string;
    if (input.refImageId) {
      refKey = (await images.get(input.batchId, input.refImageId)).key;
    } else {
      const product = await brands.product((await batches.get(input.batchId)).productId);
      const chosen = input.refPhoto ? photoNamed(product, input.refPhoto) : product.photos.find((p) => p.kind === "pack");
      if (!chosen) throw new Refusal("tone_match needs a saved product photo (refPhoto) or batch image (refImageId).");
      refKey = chosen.key;
    }
    return this.repair("tone_match", "tone_match", input.batchId, render, {
      refKey,
      refBox: input.refBox,
      ...(input.maskImageId ? { maskKey: (await images.get(input.batchId, input.maskImageId)).key } : {}),
      ...(input.box !== undefined ? { box: input.box } : {}),
      ...(input.hue !== undefined ? { hue: input.hue } : {}),
    });
  }

  /**
   * Sets the approved words and the real logo on a draft or a final, in the brand's own font. The words come from the owner's
   * approval and never from the caller, so a picture cannot carry words he did not approve.
   */
  async typeSet(input: { batchId: string; imageId: string; family?: string; weight: number; subFamily?: string; subWeight?: number; logo: boolean; layout: Record<string, unknown> }): Promise<PixelView> {
    const { batches, images, copy } = this.deps;
    const batch = await batches.get(input.batchId);
    if (!hasWords(batch.kind)) throw new Refusal("R16: a v1 picture carries the brand logo and no words. Only a batch with words (v2) has its words set.");
    const given = await this.rendered(input.batchId, input.imageId);
    const all = await images.list(input.batchId);
    const root = given.rootId ? await images.get(input.batchId, given.rootId) : given;
    const counted = countedOf(root, all);
    // Words go after the real-camera finish so grain and lens softness never touch the type. On a final the finish is required; on a draft it is used when run.
    // A layout (v4) is a graphic built in code: it has no camera finish, so its words go straight on it.
    const on = root.kind === "final" && batch.kind !== "v4" ? finishOf(counted, all) : (finishOf(counted, all) ?? counted);
    if (!on) throw new Refusal(`The words go on a final after its real-camera finish. Run photo_finish on picture ${counted.id} first.`);
    const words = root.ideaId ? await copy.get(input.batchId, root.ideaId) : undefined;
    if (!words) throw new Refusal("The owner has not approved the words of this idea yet. Show him the headline and the subline as text, and save his yes with copy_approve.");
    // The words of a concept ad stand where its direction says: the place follows the picture, not a habit.
    const plan = batch.kind === "v3" ? (await this.deps.directions.get(input.batchId))?.concepts.find((concept) => concept.ideaId === root.ideaId) : undefined;
    if (batch.kind === "v3" && !plan) throw new Refusal(`Concept ${root.ideaId} has no direction, so the studio does not know where its words stand. Save it first (direction_save).`);
    // A final carries its words as the draft the owner picked carries them: the place, the size, the colour, the font and the logo are that draft's, not a second choice.
    const picked = root.kind === "final" && root.fromId ? await this.setAs(input.batchId, root.fromId, all) : undefined;
    // The words of a layout stand in the place the layout keeps for them, in its ink: the tool that built it said where.
    const place = batch.kind === "v4" ? (await this.deps.jobs.find(input.batchId, root.id))?.set : undefined;
    if (batch.kind === "v4" && !place) throw new Refusal(`Picture ${root.id} is not a layout, so the studio does not know where its words stand. Build the draft with layout_build.`);
    const asked = place ? { ...input, layout: { ...input.layout, ...place } } : input;
    const how = picked ?? (await this.asGiven(batch, asked, plan && root.ideaId ? { lockup: plan.lockup, ideaId: root.ideaId } : undefined));
    const view = await this.start(
      "headline",
      input.batchId,
      {
        ...how,
        headline: words.headline,
        subline: words.subline,
        ...(words.footnote ? { footnote: words.footnote } : {}),
        renderKey: on.key,
      },
      // The picture keeps the version of the words it was sent with: the owner can change them while the job runs.
      { imageId: on.id, out: { kind: "typeset", fromId: on.id, rootId: root.id, wordsVersion: words.version, ...(root.ideaId ? { ideaId: root.ideaId } : {}) } },
    );
    return picked ? { ...view, next: `The words and the logo are set as on the draft the owner picked; the place, the colour and the logo you gave were not used. ${view.next}` } : view;
  }

  /** Places the brand's real logo on a v1 draft or final with no words. A final repeats the picked draft's exact logo placement after photo_finish. */
  async logoSet(input: { batchId: string; imageId: string; logoWidth?: number; logoTop?: number; logoX?: number; logoColour?: string }): Promise<PixelView> {
    const { batches, brands, images } = this.deps;
    const batch = await batches.get(input.batchId);
    if (hasWords(batch.kind)) throw new Refusal("logo_set is for v1 pictures (logo only, no words). Use type_set on a v2 or v3 batch.");
    const given = await this.rendered(input.batchId, input.imageId);
    const all = await images.list(input.batchId);
    const root = given.rootId ? await images.get(input.batchId, given.rootId) : given;
    const counted = countedOf(root, all);
    const on = root.kind === "final" ? finishOf(counted, all) : (finishOf(counted, all) ?? counted);
    if (!on) throw new Refusal(`The logo goes on a final after its real-camera finish. Run photo_finish on picture ${counted.id} first.`);
    const brand = await brands.brand(batch.brandId);
    if (!brand.logo) throw new Refusal("This brand has no saved logo. Use brand_logo_save to add one from its brand_extract candidates.");
    const picked = root.kind === "final" && root.fromId ? await this.setAs(input.batchId, root.fromId, all, true) : undefined;
    const how = picked ?? {
      logoKey: brand.logo.key,
      ...(input.logoWidth !== undefined ? { logoWidth: input.logoWidth } : {}),
      ...(input.logoTop !== undefined ? { logoTop: input.logoTop } : {}),
      ...(input.logoX !== undefined ? { logoX: input.logoX } : {}),
      ...(input.logoColour ? { logoColour: input.logoColour } : {}),
    };
    const view = await this.start(
      "logo_set",
      input.batchId,
      { ...how, logoKey: brand.logo.key, renderKey: on.key },
      { imageId: on.id, out: { kind: "typeset", fromId: on.id, rootId: root.id, ...(root.ideaId ? { ideaId: root.ideaId } : {}) } },
    );
    return picked ? { ...view, next: `The logo is set as on the draft the owner picked; the place, size and colour you gave were not used. ${view.next}` } : view;
  }

  /** How the caller asks for the words: its place, in the brand's own font, with the brand's saved logo. */
  private async asGiven(batch: Batch, input: Parameters<PixelService["typeSet"]>[0], concept: { lockup: Lockup; ideaId: string } | undefined): Promise<Record<string, unknown>> {
    if (!input.layout.area) throw new Refusal("Give area: the place of the words on this picture, as x0,y0,x1,y1.");
    const brand = await this.deps.brands.brand(batch.brandId);
    const family = input.family ?? brand.fonts[0];
    const font = fontOf(brand.fontFiles, family, input.weight);
    if (!font) {
      throw new Refusal(`The studio holds no font file ${family ? `of "${family}" ` : ""}for this brand. Save the brand's own font with font_save (the headline weight and the subline weight). The words are never set in another family without the owner's yes.`);
    }
    // A brand that sets its small words in a second face of its own: the subline takes that one.
    const sub = input.subFamily || input.subWeight ? fontOf(brand.fontFiles, input.subFamily ?? font.family, input.subWeight ?? input.weight) : undefined;
    if (input.subFamily && !sub) {
      throw new Refusal(`The studio holds no font file of "${input.subFamily}" for this brand. Save it with font_save, or leave subFamily out and the subline takes the headline font.`);
    }
    if (input.logo && !brand.logo) throw new Refusal("This brand has no saved logo. Use brand_logo_save to add one from its brand_extract candidates, or send logo false and tell the owner the ad has no logo yet.");
    const layout = concept ? lockupLayout(concept.lockup, concept.ideaId, input.layout) : input.layout;
    return {
      ...layout,
      // A layout (v4) shares the picture with the parts of its format, so its headline has the floor of a concept ad.
      minHead: layout.minHead ?? (batch.kind === "v2" ? 0.06 : 0.05),
      // Set by the studio, never by the agent: the tool measures the band under the words on the picture itself.
      ...(batch.kind === "v2" || batch.kind === "v4" ? { clearBelow: 0.04 } : {}),
      fontKey: font.key,
      ...(sub && sub.key !== font.key ? { subFontKey: sub.key } : {}),
      // A variable font holds every weight in one file: the tool sets its weight axis. A file of one weight keeps its own.
      weight: input.weight,
      ...(input.subWeight ? { subWeight: input.subWeight } : {}),
      ...(input.logo && brand.logo ? { logoKey: brand.logo.key } : {}),
    };
  }

  /** How the words (or v1 logo) stand on a draft as the owner last saw it: prefers a set on the counted draft and falls back to the draft's root if a repair was not restamped. */
  private async setAs(batchId: string, draftId: string, all: BatchImage[], v1 = false): Promise<Record<string, unknown> | undefined> {
    const draft = all.find((image) => image.id === draftId);
    const counted = draft ? countedOf(draft, all) : undefined;
    const on = counted ? (finishOf(counted, all) ?? counted) : undefined;
    const onCounted = on ? all.filter((image) => image.kind === "typeset" && image.fromId === on.id) : [];
    const pool = onCounted.length > 0 ? onCounted : all.filter((image) => image.kind === "typeset" && image.rootId === draftId);
    const pick = v1 ? (await this.deps.picks.all(batchId)).find((entry) => entry.imageId === draftId) : undefined;
    const newest = pick ? pickedStamp(pick, all) : pool.sort((one, other) => other.createdAt.localeCompare(one.createdAt))[0];
    // The picture of a set of words has the id of the job that made it.
    const job = newest ? await this.deps.jobs.find(batchId, newest.id) : undefined;
    if (!job) return undefined;
    const { headline: _headline, subline: _subline, footnote: _footnote, renderKey: _renderKey, ...how } = job.input;
    return how;
  }

  /** True when a final layout keeps another place for the words or the logo than its picked draft did: the layout code changed between the two. */
  private async layoutChanged(job: StoredJob, result: PixelResult): Promise<boolean> {
    if (!job.layout || job.out?.kind !== "final" || !job.out.fromId || !result.set) return false;
    const before = (await this.deps.jobs.find(job.batchId, job.out.fromId))?.set;
    if (!before) return false;
    const names = [...new Set([...Object.keys(before), ...Object.keys(result.set)])];
    return names.some((name) => JSON.stringify(before[name]) !== JSON.stringify(result.set?.[name]));
  }

  private async result(job: StoredJob): Promise<PixelResult | undefined> {
    const body = await this.deps.pictures.read(job.resultKey, RESULT_BYTES);
    if (!body) return undefined;
    try {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
      if (typeof parsed === "object" && parsed !== null && typeof (parsed as PixelResult).ok === "boolean") return parsed as PixelResult;
    } catch {
      // An unreadable result is a failed job.
    }
    return { ok: false, error: "The tool's result could not be read." };
  }

  /** Reads a job. The first read after it ends saves what it made or measured, one time. */
  async status(batchId: string, jobId: string): Promise<PixelView> {
    const { jobs, images, checks, pictures, batches, board, now } = this.deps;
    let job = await jobs.get(batchId, jobId);
    if (job.status === "queued") {
      const result = await this.result(job);
      if (!result) {
        if (now().getTime() - Date.parse(job.createdAt) < JOB_MINUTES * 60_000) return { ...jobView(job), next: "Read again in a few seconds." };
        job = (await jobs.end(job, { status: "failed", error: "The tool did not answer. Send it again." })) ?? (await jobs.get(batchId, jobId));
      } else if (!result.ok || (job.out && result.imageKey !== job.out.key) || (!job.out && typeof result.passed !== "boolean")) {
        job = (await jobs.end(job, { status: "failed", error: String(result.error ?? "The tool gave no result.").slice(0, 600) })) ?? (await jobs.get(batchId, jobId));
      } else if (await this.layoutChanged(job, result)) {
        job = (await jobs.end(job, { status: "failed", error: "The studio's layouts changed after this draft was built, so its final would not be the picture the owner picked. Build the drafts of a new batch on the layouts as they are now, and show them to the owner again." })) ?? (await jobs.get(batchId, jobId));
      } else {
        const line = String(result.line ?? "").slice(0, 600);
        // What the job made or measured is saved before the job ends, so a read that stops half way is done again by the next one. Each write gives the same row again.
        if (job.out) {
          const { key, kind, ideaId, fromId, rootId, pack, wordsVersion } = job.out;
          if (job.layout && (typeof result.set !== "object" || result.set === null || !Array.isArray(result.set.area))) throw new Refusal("The layout tool did not say where the words go. Send it again.");
          await images.add({ id: job.id, batchId, kind, key, ...(ideaId ? { ideaId } : {}), ...(fromId ? { fromId } : {}), ...(rootId ? { rootId } : {}), ...(pack ? { pack } : {}), ...(wordsVersion ? { wordsVersion } : {}) });
          // A layout stands on the board as a render does: a draft or a final of its idea, done, with nothing to pay.
          if (job.layout && ideaId && (kind === "draft" || kind === "final")) {
            await this.deps.renders.built({ id: job.id, batchId, ideaId, kind, layout: job.layout.variant, createdAt: job.createdAt, ...(fromId ? { fromId } : {}), ...(job.layout.redoOf ? { redoOf: job.layout.redoOf } : {}) });
          }
        } else if (job.imageId && job.tool !== "photo_exposure") {
          // D11 is the product drawn wrong (pack_check, cap_check); D12 is a final that drifted from its picked draft (pick_check).
          const pack = typeof job.input.pack === "number" ? job.input.pack : 1;
          const code = job.tool === "pick_check" ? "D12" : "D11";
          await checks.measure(batchId, job.imageId, job.tool, result.passed === true ? null : { code, note: pack > 1 ? `Pack ${pack}: ${line}` : line }, job.createdAt, pack);
        }
        const ended = await jobs.end(job, { status: "done", line, ...(job.out ? { madeId: job.id } : { passed: result.passed === true }), ...(job.layout && result.set ? { set: result.set } : {}) });
        job = ended ?? (await jobs.get(batchId, jobId));
      }
    }
    const view: PixelView = jobView(job);
    if (job.status === "done" && job.madeId) {
      const image = await images.get(batchId, job.madeId);
      view.image = { ...image, viewUrl: await pictures.viewUrl(image.key) };
    }
    if (job.status === "done" && job.tool !== "skeleton" && job.tool !== "food_crop") {
      const { batch, missing } = await board.progress(await batches.get(batchId));
      view.state = batch.state;
      if (missing.length > 0) view.stillMissing = missing;
    }
    return view;
  }
}
