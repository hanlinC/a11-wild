---
title: Engine v4 Remakes a Winning Ad for the Brand's Product
date: 2026-12-09
type: feat
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
depth: deep
---

# Engine v4 Remakes a Winning Ad for the Brand's Product

## Goal Capsule

- **Objective:** The owner names a brand and a product; Engine v4 gives him ads that could stand in its swipe library as the 545th winning ad. Each ad is one real winning ad, remade: its own layout and its own concept, with the brand's product, colours, fonts and true facts.
- **Means:** A composition the agent writes from the reference it looks at, drawn in code by a kit of parts (`KTD1`, `KTD2`); each reference marked once with how it can be built (`KTD3`); the reference shown beside each draft to the critic and the owner (`KTD4`). The seven fixed layouts stop being the only thing v4 can draw.
- **Authority hierarchy:** Owner instructions in this session > `AGENTS.md`, `docs/decisions.md`, `docs/security-checklist.md` > this plan.
- **Execution profile:** A proof for the owner first (Unit 1, no merge), then pull requests to `hanlinC/a11-wild`. `npm run check`, Python pixel tests, the benchmark gate, the Greptile review with 0 new findings, squash-merge under the owner's standing rule, AWS deploy, live probes.
- **Stop conditions:** The owner does not accept the proof of Unit 1; spend at or above US$1 without his yes; a `check:public` failure; a v4 swipe record visible to v1, v2 or v3; a reference brand's words, claims, logo or pictures in an ad; a weaker benchmark threshold.
- **Finish & ship:** Merge and deploy, run the live probes, update `docs/progress.md`, then run both outreach brands with fresh ideas and stop at the owner's pick. Outreach is never sent by an agent.

---

## Product Contract

### Summary

Engine v4 today sorts each winning ad into one of seven layouts drawn in code. It keeps the ad's type and throws away what made that ad win: its own layout and concept. The owner wants the opposite: take a winning ad, put his product in it, and keep the layout and the concept, suited to his product. This plan builds that for the graphic winners, with no image model, and leaves the photographic winners to a later plan.

### Problem Frame

What the 120 longest-running static ads of the library look like (looked at on 09-12-2026, contact sheets of the real pictures):

| Kind | Share, roughly | Examples | Can v4 remake it in code |
|---|---|---|---|
| Graphic: a ground, the pack, type, shapes | 4 in 10 | Needed (a number in a ring over the jar), Huel (a kit grid with struck prices; eight bottles and three numbers), AG1 (a welcome kit grid), Paula's Choice and LMNT (packs tilted, huge, cut by the edge), Chomps (one word repeated as the ground), David (five packs in a row), Athletic Brewing (seals beside the can), Allbirds (a round sticker and a price) | Yes |
| Photograph with words: a person, a hand, a room, food | 4 in 10 | Maude, WHOOP, Therabody, The Farmer's Dog | No. It needs a camera or an image model. Later plan. |
| Plain product photo, no words | 2 in 10 | apparel and accessory catalogue shots | Not useful for a packaged product |

What the graphic winners do that the seven fixed layouts cannot:

- The pack is graphic material: tilted, repeated, very large, cut by the edge of the picture.
- Type is a picture: one word repeated down the ground, a number as tall as the pack.
- One device carries the concept: a ring round a number, an equation of two packs, a grid of what is in the kit, seals on the pack.
- No two of them have the same structure. A fixed set of layouts gives the sameness the owner saw.

### Key Decisions

- **KD1.** One idea remakes one reference. The idea names the reference and says in one line what its concept is and how the brand's facts fill it.
- **KD2.** v4 stays free and exact for graphic references: no image model, the real pack cutout, words set in code.
- **KD3.** The owner's standing notes hold in every composition: no pointer line, dot or accent rule; no dash; clear space; the brand's own ground and headline face.
- **KD4.** Nothing of the reference brand is carried over: no word, claim, logo, picture, or brand colour. The structure and the concept only.
- **KD5.** Photographic references are out of this plan. v4 refuses them with a plain reason, as it does today for `ugc-native` and `before-after`.
- **KD6.** The owner judges the proof of Unit 1 before any of this is merged.

### Requirements

- **R1.** Each v4 reference carries `build`: `graphic`, `photo` or `plain`, set once by an agent that looked at the picture. `v4_swipe_search` can filter on it. Ideas for a layout name a `graphic` reference.
- **R2.** `layout_build` takes a `composition` in place of a fixed `template`: a ground and an ordered list of parts, each with a place in shares of the picture.
- **R3.** Parts of the kit: the pack (one or several; scale, turn, row, fan, stack, cut by the edge; contact shadow or none); text (a number, a price and a struck price, a label, a buyer's words and name, a note); shapes (panel, band, pill, circle, ring, seal, tag, arch); groups (a grid of cells, an equation, stars, a table); a word as ground; the place of the headline, the subline and the logo, which `type_set` fills as today.
- **R4.** Colours are named by role from the brand's saved palette; fonts are the brand's saved fonts. A composition cannot name a raw colour or another font.
- **R5.** Hard checks, true-or-false only, as today: every printed number, price, rating and quote is in a saved fact named in the call; no dash; each text reads on its ground; each text is at least its least size; no text touches a pack or another text unless it is declared a ground word; the pack keeps its proportions; the margins hold. No new taste check in code.
- **R6.** Three drafts of an idea: a is the closest remake of the reference; b and c change one thing each (the ground, the scale of the pack, the device), written by the agent.
- **R7.** The blind critic of drafts sees each draft with its reference and answers one question: would this draft stand in the library beside it. The board shows the reference beside the drafts of each idea.
- **R8.** The seven fixed layouts stay callable for one release, so a stopped batch can finish. The v4 prompt and house rule teach the composition path only.

### Scope Boundaries

- Not in this plan: photographic references (people, hands, rooms, food), video, carousels, any image model in v4.
- Not changed: Engine v1, v2, v3; the swipe isolation; copy approval; the owner's pick; outreach sending.

### Assumptions

- An agent that looks at a reference can write its structure as places and parts well enough. Unit 1 tests this before anything is built on it.
- The saved pack photos give clean cutouts at the larger sizes and turns the winners use. Unit 1 tests this on both outreach brands.

---

## Implementation

### Key Technical Decisions

- **KTD1. A composition is data, not code.** JSON: `ground` and `parts[]`, each part `{kind, place, ...}`. The API validates its shape and the facts; the pixel Lambda draws it. `services/pixels/graphic_layout.py` keeps `Plate` and its checks; the seven layouts become seven saved compositions drawn by the same path, so there is one renderer.
- **KTD2. The kit grows by the references, not by guesses.** Unit 1 remakes six real winners. Only the parts those six need are built first. A reference that needs a part the kit lacks is refused with the name of the part, and that list says what to build next.
- **KTD3. `build` is a field on the swipe record**, written by a one-time tagging run (`scripts/tag-v4-swipe.mjs` reads a JSON of tags an agent made by looking at contact sheets; the tags file holds ids and tags only). No model call on the server.
- **KTD4. Fidelity is shown, not gated.** No score in code decides whether a draft "follows the reference": that is a judgement. The critic and the owner see both pictures side by side.
- **KTD5. Turned and cut packs keep the checks honest.** The cutout is scaled and turned as a whole; the check that it keeps its proportions compares its turned outline, and a pack cut by the edge shows at least its name (the agent declares the visible share; the code checks the share of the cutout inside the picture).

### Implementation Units

**Unit 1. Proof for the owner (no merge).** In scratch, write compositions for six graphic winners of different structure (a number in a ring; a kit grid with struck prices; packs tilted and cut by the edge; a word repeated as ground; an equation; seals beside the pack) and draw each for both outreach brands with their real packs, palettes, fonts and facts. Show the owner each remake beside its reference. Verification: the owner says the direction is right. If not, stop and re-plan.

**Unit 2. The composition renderer.** `services/pixels/graphic_layout.py`: `compose(spec)` over `Plate`; the parts of R3 that Unit 1 used; the checks of R5. Tests first, each from a way it could fail: a turned pack that touches text; a ground word that hides the headline; a price not in a fact; a pack cut so that its name is gone. The seven layouts move onto it with their existing tests unchanged.

**Unit 3. API and MCP.** `layout_build` accepts `composition`; shape and fact validation in `services/api/src/pixels/service.ts`; the idea keeps `swipeRefId` and gains `concept` (one line). `ideas_save` refuses a layout idea whose reference is not `graphic`.

**Unit 4. Reference tags.** Tag all 544 by looking at them; import the tags; `v4_swipe_search` filter and count by `build`.

**Unit 5. Rules, prompt, critic, board.** House rule `v4-winning-format` and the v4 prompt rewritten for KD1 to KD5 and R6; rules version raised; `docs/decisions.md`. The drafts critic packet carries each reference picture. The outreach board and the batch board show the reference beside the drafts of its idea.

**Unit 6. Ship and run.** Checks, Greptile, merge, deploy, probes, `docs/progress.md`. Then fresh v4 batches for both outreach brands, stopped at the owner's pick.

### Sequencing

Unit 1, then the owner's answer. Units 2 and 4 next (independent). Then 3, then 5, then 6.

### Risks

| Risk | Answer |
|---|---|
| A free composition lets the agent make a bad layout | The closest remake is always draft a; the reference is beside it for the critic and the owner; the hard checks stop touching, unreadable and untrue parts. |
| A remake reads as a copy of another brand's ad | KD4: only structure and concept. Colours, fonts, words, pictures and facts are the brand's own. The reference brands are in other markets and categories. |
| The kit of parts grows without end | KTD2: a part is built only when a real reference needs it, and a missing part is a plain refusal. |
| The pack photos are too small for a pack as tall as the picture | Unit 1 measures it on both brands; a photo too small for its place is refused, as a cutout that is not clean is today. |
| The library is USA and DTC centred | The structure travels; the words, prices and proof are from the Singapore brand's saved facts. |

### Verification

- Unit 1: the owner's judgement on six remakes beside their references.
- Units 2 to 5: `npm run check`; the Python layout tests; an end-to-end v4 batch in `e2e/` that saves a composition idea, builds three drafts, sets the words and stops at the pick, with no spend.
- Live: probes; `rules_get` gives the new version; a v4 batch on each outreach brand shows nine drafts with their references and no spend on the ledger.
