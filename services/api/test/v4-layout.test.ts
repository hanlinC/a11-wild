import { beforeEach, describe, expect, it } from "vitest";
import { RULES_VERSION } from "../src/houserules.js";
import { rankDrafts } from "./helpers/batch.js";
import { approvedClient, callTool, createStudio, type Studio } from "./helpers/deps.js";
import { fakeNet } from "./helpers/net.js";
import { extractReply } from "./helpers/parallel.js";

/**
 * Engine v4 as a graphic engine, through the tools an agent calls.
 *
 * How it could fail, written before the code (owner, 06-12-2026: the first v4 boards were a worse engine v2):
 * - a v4 draft still goes to the image model (render_submit), or is built round a skeleton for it;
 * - three ads of one batch use one format, so the board is one layout three times;
 * - a format that needs a real photograph (ugc-native, before-after) is taken and faked;
 * - a layout prints a number, a price or a review that no saved fact holds, or a dash;
 * - a top-of-funnel layout names a price;
 * - a colour that is not the brand's;
 * - the agent sets the words in a place of its own, over a part of the layout;
 * - a final is a second layout, not the picked draft at full size;
 * - the batch waits for pack_check or photo_finish, which measure a model's work and have nothing to measure here.
 */

const rules = { rulesVersion: RULES_VERSION };
const STAGES = ["tof", "mof", "bof"] as const;
const TTF = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0]);
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Archivo:wght@800";
const FONT_FILE = "https://fonts.gstatic.com/s/archivo/v19/archivo-800.ttf";
const SWIPE = "v4-gruns-01-abc123def456";
const FORMAT = { tof: "editorial-headline", mof: "us-vs-them", bof: "offer-anchor" } as const;
const PLACE = { area: [0.08, 0.15, 0.92, 0.32], align: "center", colour: "1E2A26", logoTop: 0.05, logoWidth: 0.18 };
const COLOURS = { bg: "F4EEE3", ink: "1E2A26", accent: "C2532B" };
const ITEMS = {
  "editorial-headline": { kicker: "One sachet every morning." },
  "us-vs-them": { ours: "Daily Greens", theirs: "Seven separate pills", rows: [{ ours: "1 sachet daily", theirs: "A pill box to fill" }, { ours: "Stirs into water", theirs: "Hard to swallow" }, { ours: "Free SG delivery", theirs: "A trip to the shop" }] },
  "offer-anchor": { price: "S$49", was: "S$58", note: "Free SG delivery" },
} as const;

// The page writes whole prices with cents (S$49.00); the ad writes S$49. One number (owner's batch, 09-12-2026: S$9.00 on the page, S$9 refused).
const QUOTE = "Two boxes S$49.00 (usual S$58.00), free SG delivery, 1 sachet daily.";

let studio: Studio;
let batchId: string;
let factId: string;

const burst = (format: (stage: (typeof STAGES)[number]) => string) =>
  STAGES.flatMap((stage) =>
    Array.from({ length: 8 }, (_, index) => ({
      title: `${stage} idea ${index + 1}`,
      stage,
      device: `The ${format(stage)} format for this product`,
      visual: "The real pack as a clean cutout on the brand's cream, with the parts of the format round it.",
      focalPoint: "The pack",
      elements: ["pack", "format parts", "headline"],
      headline: stage === "bof" ? "Two boxes for S$49." : "A cleaner morning routine.",
      subline: stage === "bof" ? "Free Singapore delivery." : "One sachet every morning.",
      claims: [{ text: "Two boxes S$49, one sachet daily", factId }],
      shows: ["pack-1", "food-1"],
      swipeRefId: SWIPE,
      formatArchetype: format(stage),
      coverTest: { passed: true, note: "The layout says the offer without the words." },
      killTest: { passed: true, note: "Saved facts only." },
      references: [{ what: "A winning layout", does: "One number, one pack." }],
    })),
  );

async function choose() {
  const packet = await callTool(studio, "critic_open", { batchId, step: "ideas", freshHelper: true });
  const picks = STAGES.map((stage) => ({ stage, ideaId: packet.value.ideas.find((entry: { stage: string }) => entry.stage === stage).id as string, reason: "It reads at once." }));
  return callTool(studio, "critic_select", { ...rules, batchId, ticket: packet.value.ticket, picks });
}

const layout = (ideaId: string, variant: string, more: object = {}) => {
  studio.clock.now = new Date(studio.clock.now.getTime() + 1000);
  return callTool(studio, "layout_build", { ...rules, batchId, ideaId, variant, ...COLOURS, facts: [factId], ...more });
};
const made = async (job: Awaited<ReturnType<typeof callTool>>) => {
  if (!job.ok) throw new Error(job.error);
  return (await callTool(studio, "pixel_status", { batchId, jobId: job.value.id })).value.image.id as string;
};
const look = (imageId: string) => callTool(studio, "checks_save", { ...rules, batchId, imageId, items: [] });
async function worded(imageId: string) {
  studio.clock.now = new Date(studio.clock.now.getTime() + 1000);
  // The agent names a place of its own: the studio does not use it.
  const set = await made(await callTool(studio, "type_set", { ...rules, batchId, imageId, area: [0.5, 0.5, 0.9, 0.9], colour: "FF0000" }));
  await look(set);
  return set;
}
const state = async () => (await callTool(studio, "batch_get", { batchId })).value.batch.state as string;

let place: Record<string, unknown> = PLACE;

beforeEach(async () => {
  place = PLACE;
  studio = await createStudio({
    parallel: extractReply({ "https://kayalabs.example/greens": QUOTE }),
    net: fakeNet({ [FONT_CSS]: { body: `@font-face { font-family: 'Archivo'; src: url(${FONT_FILE}) format('truetype'); }` }, [FONT_FILE]: { body: TTF } }),
    pixels: (event) => (event.tool === "layout_build" ? { ok: true, set: place } : { ok: true }),
  });
  await approvedClient(studio);
  await studio.services.v4Swipe.put({
    id: SWIPE, brand: "Gruns", category: "Health & Wellness", rank: 1, launch: "2026-07-07", days: 120, trend: "Top performer", hook: "Stop taking 7 pills", angle: "All in one",
    copy: "21 vitamins in one pack.", archetype: "us-vs-them", mediaKey: `v4-swipe/ads/${SWIPE}.jpg`, mediaStatus: "stored", sourceMediaUrl: "https://example.com/ad.jpg",
  });
  const brand = await studio.services.brands.saveBrand({
    name: "Kaya Labs", url: "https://kayalabs.example", logo: { key: "brands/kaya/logo.png", sourceUrl: "https://kayalabs.example/logo.png" },
    palette: [{ role: "background", hex: "#F4EEE3" }, { role: "text", hex: "#1E2A26" }, { role: "accent", hex: "#C2532B" }], fonts: ["Archivo"], savedBy: "owner@example.com",
  });
  const product = await studio.services.brands.saveProduct({
    brandId: brand.id, name: "Daily Greens", url: "https://kayalabs.example/greens",
    photos: [{ kind: "pack", key: "brands/kaya/pack-1.png", sourceUrl: "https://kayalabs.example/pack.png" }, { kind: "food", key: "brands/kaya/food-1.png", sourceUrl: "https://kayalabs.example/food.png" }], savedBy: "owner@example.com",
  });
  const { saved } = await studio.services.facts.save(
    product.id,
    [{ claim: "Two boxes cost S$49.00, down from S$58.00, with free SG delivery; 1 sachet daily, stirs into water.", quote: QUOTE, url: "https://kayalabs.example/greens" }],
    "owner@example.com",
  );
  factId = saved[0]!.id;
  batchId = (await callTool(studio, "batch_create", { brandId: brand.id, productId: product.id, kind: "v4" })).value.batch.id as string;
  await callTool(studio, "truth_save", { batchId, shape: "An upright matte carton.", packaging: "A green box with a white word mark.", measures: [] });
  for (const tool of ["canon_get", "taste_log", "references_get", "v4_swipe_search"]) await callTool(studio, tool, { batchId });
  await callTool(studio, "font_save", { brandId: brand.id, family: "Archivo", weight: 800 });
});

describe("Engine v4: graphic layouts built in code", () => {
  it("takes only formats it can build, and three different ones for the three ads", async () => {
    const photo = await callTool(studio, "ideas_save", { ...rules, batchId, ideas: burst(() => "ugc-native") });
    expect(photo).toMatchObject({ ok: false, error: expect.stringMatching(/ugc-native.*real photograph/) });

    expect((await callTool(studio, "ideas_save", { ...rules, batchId, ideas: burst(() => "us-vs-them") })).ok).toBe(true);
    const same = await choose();
    expect(same).toMatchObject({ ok: false, error: expect.stringMatching(/different structure/) });
    expect(await state()).toBe("ideas");
  });

  it("builds the drafts and the finals as layouts, with no image model, no pack measure and no camera finish", async () => {
    const saved = await callTool(studio, "ideas_save", { ...rules, batchId, ideas: burst((stage) => FORMAT[stage]) });
    expect(saved.ok ? "" : saved.error).toBe("");
    expect((await choose()).ok).toBe(true);
    const ideas = (await callTool(studio, "batch_get", { batchId })).value.ideas as { id: string; stage: (typeof STAGES)[number] }[];
    const items = (idea: { stage: (typeof STAGES)[number] }) => ITEMS[FORMAT[idea.stage]];
    const bof = ideas.find((idea) => idea.stage === "bof")!;
    const tof = ideas.find((idea) => idea.stage === "tof")!;

    // No layout before the owner's yes to the words.
    expect(await layout(bof.id, "a", { items: items(bof) })).toMatchObject({ ok: false, error: expect.stringMatching(/copy_approve/) });
    await callTool(studio, "copy_approve", { ...rules, batchId, ideas: ideas.map((idea) => ({ ideaId: idea.id, headline: idea.stage === "bof" ? "TWO BOXES FOR S$49." : "A CLEANER MORNING.", subline: "One sachet every morning.", ownerSaid: "yes" })) });

    // The photographic path is closed to a v4 batch.
    const model = await callTool(studio, "render_submit", { ...rules, batchId, ideaId: bof.id, kind: "draft", prompt: "The pack stands on a stone slab beside a plant in a sunlit room." });
    expect(model).toMatchObject({ ok: false, error: expect.stringMatching(/layout_build/) });
    const skeleton = await callTool(studio, "skeleton_make", { ...rules, batchId, ideaId: bof.id, bg: "F4EEE3" });
    expect(skeleton).toMatchObject({ ok: false, error: expect.stringMatching(/layout_build/) });

    // What a layout prints is a saved fact, in the brand's colours.
    expect(await layout(bof.id, "a", { items: { ...items(bof), price: "S$39" } })).toMatchObject({ ok: false, error: expect.stringMatching(/39/) });
    expect(await layout(bof.id, "a", { items: { ...items(bof), note: "Free delivery \u2014 today" } })).toMatchObject({ ok: false, error: expect.stringMatching(/dash/) });
    expect(await layout(bof.id, "a", { items: items(bof), facts: [] })).toMatchObject({ ok: false, error: expect.stringMatching(/fact/) });
    expect(await layout(bof.id, "a", { items: items(bof), accent: "00FF00" })).toMatchObject({ ok: false, error: expect.stringMatching(/palette/) });
    expect(await layout(tof.id, "a", { items: { kicker: "Two boxes for S$49." } })).toMatchObject({ ok: false, error: expect.stringMatching(/top-of-funnel/) });
    expect(await layout(bof.id, "a", { items: items(bof), products: ["pack-1", "food-2"] })).toMatchObject({ ok: false, error: expect.stringMatching(/food-2/) });
    // An idea that shows the pack keeps it: its detail photo alone is not a layout.
    expect(await layout(bof.id, "a", { items: items(bof), products: ["food-1"] })).toMatchObject({ ok: false, error: expect.stringMatching(/does not leave the pack out/) });
    // A row or a callout takes no field the tool does not know.
    expect(await layout(bof.id, "a", { items: { ...items(bof), callouts: [{ text: "One", extra: "x" }, { text: "Two" }, { text: "Three" }] } })).toMatchObject({ ok: false });
    expect(studio.pixels.events.filter((event) => event.tool === "layout_build")).toHaveLength(0);
    expect(await state()).toBe("worded");

    // Three drafts of each idea: the three variants of its format. Nothing is paid for.
    const drafts: Record<string, string[]> = {};
    for (const idea of ideas) {
      drafts[idea.id] = [];
      for (const variant of ["a", "b", "c"]) drafts[idea.id]!.push(await made(await layout(idea.id, variant, { items: items(idea) })));
    }
    expect(await state()).toBe("drafting");
    const first = studio.pixels.events.find((event) => event.tool === "layout_build")!;
    expect(first.input).toMatchObject({ template: FORMAT[ideas[0]!.stage], variant: "a", size: [1024, 1280], bg: "F4EEE3", products: [{ photoKey: "brands/kaya/pack-1.png" }] });
    expect(studio.fal.calls).toHaveLength(0);
    // A variant built again takes the place of the first one: the idea keeps three drafts.
    const again = await layout(bof.id, "c", { items: { ...items(bof), note: "Free delivery" } });
    // While that build is not read, a second build of the variant is refused: it would count as one more draft.
    expect(await layout(bof.id, "c", { items: items(bof) })).toMatchObject({ ok: false, error: expect.stringMatching(/pixel_status/) });
    const redone = await made(again);
    drafts[bof.id]![2] = redone;
    // A buyer's name that no named fact holds is not printed.
    expect(await layout(bof.id, "c", { items: { ...items(bof), by: "Mdm Tan, verified buyer" } })).toMatchObject({ ok: false, error: expect.stringMatching(/who said it/) });
    expect(await layout(bof.id, "d", { items: items(bof) })).toMatchObject({ ok: false });

    for (const list of Object.values(drafts)) for (const imageId of list) await look(imageId);
    for (const list of Object.values(drafts)) for (const imageId of list) await worded(imageId);
    // The words stand where the layout keeps a place for them, in its ink: not where the agent said.
    const typed = studio.pixels.events.filter((event) => event.tool === "headline").at(-1)!;
    expect(typed.input).toMatchObject({ area: PLACE.area, align: "center", colour: "1E2A26", logoTop: 0.05, logoWidth: 0.18, clearBelow: 0.04 });

    expect((await rankDrafts(studio, batchId)).ok).toBe(true);
    const board = await callTool(studio, "board_show", { batchId });
    expect(board.ok ? "" : board.error).toBe("");
    expect(board.value.batch.state).toBe("waiting_pick");
    expect(board.value.ideas.map((entry: { drafts: unknown[] }) => entry.drafts.length)).toEqual([3, 3, 3]);
    expect(board.value.ideas.find((entry: { idea: { id: string } }) => entry.idea.id === bof.id).drafts.map((draft: { image: { id: string } }) => draft.image.id)).toContain(redone);

    // No final before the owner's pick; then the picked layout again at full size, and no other.
    expect(await layout(bof.id, "a", { fromId: drafts[bof.id]![0] })).toMatchObject({ ok: false, error: expect.stringMatching(/R24/) });
    for (const idea of ideas) expect((await callTool(studio, "pick_save", { batchId, ideaId: idea.id, imageId: drafts[idea.id]![0], ownerSaid: "this one" })).ok).toBe(true);
    // A layout that changed since the draft was built gives no final: its words would stand where the old layout kept them.
    place = { ...PLACE, logoWidth: 0.24 };
    const moved = await layout(bof.id, "a", { fromId: drafts[bof.id]![0] });
    expect((await callTool(studio, "pixel_status", { batchId, jobId: moved.value.id })).value).toMatchObject({ status: "failed", error: expect.stringMatching(/layouts changed/) });
    place = PLACE;
    for (const idea of ideas) {
      const final = await made(await layout(idea.id, "b", { fromId: drafts[idea.id]![0], items: { price: "S$1" }, bg: "000000" }));
      const sent = studio.pixels.events.filter((event) => event.tool === "layout_build").at(-1)!;
      expect(sent.input).toMatchObject({ variant: "a", size: [1536, 1920], bg: "F4EEE3", items: items(idea) });
      await look(final);
      const measure = await callTool(studio, "pick_check", { batchId, imageId: final });
      await callTool(studio, "pixel_status", { batchId, jobId: measure.value.id });
      await worded(final);
    }
    expect(studio.fal.calls).toHaveLength(0);
    const done = await callTool(studio, "board_show", { batchId });
    expect(JSON.stringify(done.value.stillMissing ?? [])).toBe("[]");
    expect(await state()).toBe("finished");
  });

  it("remakes one winning ad for each idea: a reference it can build, three different ones, its structure as a composition", async () => {
    /* How it could fail, written first (owner, 09-12-2026): a reference that needs a person or a prop is taken, and the picture is faked;
       the three ads remake one reference; a remake prints a number no fact holds; a remake is built with no structure at all;
       the final is built from another composition than the picked draft. */
    // The first is made of words alone (it needs no picture): its remake is built with no photo.
    const REFS = ["v4-words-01-204efe884dff", "v4-gruns-02-0211bd9d57b0", "v4-native-01-058a52ccf52f"];
    const PERSON = "v4-hers-01-013f5455d1c5";
    for (const id of [...REFS, PERSON]) {
      await studio.services.v4Swipe.put({ id, brand: "Ref", category: "Health & Wellness", rank: 1, launch: "2026-07-07", days: 90, trend: "", hook: "A hook", angle: "", copy: "", archetype: "product-hero", mediaKey: `v4-swipe/ads/${id}.jpg`, mediaStatus: "stored", sourceMediaUrl: "https://example.com/ad.jpg" });
    }
    const remakes = (ref: (stage: (typeof STAGES)[number]) => string) =>
      burst(() => "").map(({ formatArchetype: _f, ...idea }) => ({ ...idea, swipeRefId: ref(idea.stage), remake: "Heavy stacked headline at the top left, the pack large and turned below it, cut by the right edge.", carries: "The reference shows one product large beside the fruit it tastes of; ours shows one tin with its fruit on the lid." }));

    // The shortlist: by kind of thought, only what a layout can build, tags on each reference.
    const short = await callTool(studio, "v4_swipe_search", { batchId, thought: "swap", buildable: true, spread: true, limit: 5 });
    expect(short.value.items.map((item: { id: string }) => item.id)).toEqual([REFS[2]]);
    expect(short.value.items[0]).toMatchObject({ structure: "PK", thought: "swap", needs: "pack" });
    expect((await callTool(studio, "v4_swipe_search", { batchId, thought: "swap" })).value.total).toBe(2);

    expect(await callTool(studio, "ideas_save", { ...rules, batchId, ideas: remakes(() => PERSON) })).toMatchObject({ ok: false, error: expect.stringMatching(/real photo of a person.*buildable/) });
    expect(await callTool(studio, "ideas_save", { ...rules, batchId, ideas: remakes(() => REFS[0]!).map(({ remake: _r, ...idea }) => idea) })).toMatchObject({ ok: false, error: expect.stringMatching(/missing remake/) });
    // The owner's failure (10-12-2026): a range of three models remade as one tin three times. The shape was kept and the reason lost.
    expect(await callTool(studio, "ideas_save", { ...rules, batchId, ideas: remakes(() => REFS[0]!).map(({ carries: _c, ...idea }) => idea) })).toMatchObject({ ok: false, error: expect.stringMatching(/missing carries/) });
    expect((await callTool(studio, "ideas_save", { ...rules, batchId, ideas: remakes(() => REFS[0]!) })).ok).toBe(true);
    expect(await choose()).toMatchObject({ ok: false, error: expect.stringMatching(/different structure/) });
    const saved = await callTool(studio, "ideas_save", { ...rules, batchId, ideas: remakes((stage) => REFS[STAGES.indexOf(stage)]!).map((idea) => (idea.swipeRefId === REFS[0] ? { ...idea, shows: [] } : idea)) });
    expect(saved.ok ? "" : saved.error).toBe("");
    expect((await choose()).ok).toBe(true);
    const ideas = (await callTool(studio, "batch_get", { batchId })).value.ideas as { id: string; stage: (typeof STAGES)[number] }[];
    await callTool(studio, "copy_approve", { ...rules, batchId, ideas: ideas.map((idea) => ({ ideaId: idea.id, headline: idea.stage === "bof" ? "TWO BOXES FOR S$49." : "A CLEANER MORNING.", subline: "One sachet every morning.", ownerSaid: "yes" })) });

    const bof = ideas.find((idea) => idea.stage === "bof")!;
    const composition = (turn: number) => ({
      parts: [{ kind: "pack", cx: 0.7, base: 0.92, height: 0.5, turn, cut: true }, { kind: "price", price: "S$49", was: "S$58", at: [0.08, 0.5, 0.4, 0.62] }],
      words: { at: [0.08, 0.08, 0.6, 0.4] },
      logo: { x: 0.08, top: 0.86 },
    });
    expect(await layout(bof.id, "a")).toMatchObject({ ok: false, error: expect.stringMatching(/composition/) });
    const wrong = composition(8);
    (wrong.parts[1] as { price: string }).price = "S$39";
    expect(await layout(bof.id, "a", { composition: wrong })).toMatchObject({ ok: false, error: expect.stringMatching(/39/) });
    expect(await layout(bof.id, "a", { composition: { ...composition(8), parts: [{ kind: "pack", cx: 0.5, base: 0.9, height: 0.5, colour: "FF0000" }] } })).toMatchObject({ ok: false });
    // A rating no saved fact holds is not drawn as stars; a composition with no pack part takes no photo.
    expect(await layout(bof.id, "a", { composition: { ...composition(8), parts: [composition(8).parts[0], { kind: "stars", rating: 4.7, at: [0.08, 0.5, 0.4, 0.56] }] } })).toMatchObject({ ok: false, error: expect.stringMatching(/4\.7/) });
    expect(await layout(bof.id, "a", { composition: { ...composition(8), parts: [{ kind: "text", text: "Kaya on toast.", at: [0.08, 0.5, 0.6, 0.6], size: 0.03 }] } })).toMatchObject({ ok: false, error: expect.stringMatching(/no pack part/) });
    expect(await layout(bof.id, "a", { composition: { ...composition(8), parts: [{ kind: "pack", photo: 1, cx: 0.5, base: 0.9, height: 0.5 }] } })).toMatchObject({ ok: false, error: expect.stringMatching(/photo/) });
    expect(studio.pixels.events.filter((event) => event.tool === "layout_build")).toHaveLength(0);

    const drafts: string[] = [];
    for (const [index, variant] of ["a", "b", "c"].entries()) drafts.push(await made(await layout(bof.id, variant, { composition: composition(8 + index) })));
    const first = studio.pixels.events.find((event) => event.tool === "layout_build")!;
    expect(first.input).toMatchObject({ composition: { parts: [{ kind: "pack", turn: 8, cut: true, photo: 0 }, { kind: "price", price: "S$49" }] }, size: [1024, 1280], products: [{ photoKey: "brands/kaya/pack-1.png" }] });
    expect(first.input).not.toHaveProperty("template");
    // The critic gets the reference and the line on what is kept, to judge each draft beside the winner.
    const alone = ideas.find((idea) => idea.stage === STAGES[0])!;
    for (const idea of ideas.filter((entry) => entry.id !== bof.id)) for (const variant of ["a", "b", "c"]) drafts.push(await made(await layout(idea.id, variant, { composition: { ...composition(4), parts: [idea.id === alone.id ? { kind: "text", text: "One sachet every morning.", at: [0.08, 0.5, 0.7, 0.6], size: 0.03 } : composition(4).parts[0]] } })));
    const wordsOnly = studio.pixels.events.filter((event) => event.tool === "layout_build").find((event) => (event.input.composition as { parts: { kind: string }[] }).parts[0]?.kind === "text")!;
    expect(wordsOnly.input.products).toEqual([]);
    for (const imageId of drafts) await look(imageId);
    for (const imageId of drafts) await worded(imageId);
    const packet = await callTool(studio, "critic_open", { batchId, step: "drafts", freshHelper: true });
    expect(packet.value.ideas[0].idea).toMatchObject({ swipeRefId: expect.stringMatching(/^v4-/), remake: expect.stringMatching(/cut by the right edge/) });
    expect(packet.value.task).toMatch(/beside/);
    expect(studio.fal.calls).toHaveLength(0);
  });
});
