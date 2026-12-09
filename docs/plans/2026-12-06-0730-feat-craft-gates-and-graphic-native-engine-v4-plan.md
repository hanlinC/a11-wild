---
title: Shared Craft Gates and Graphic-Native Engine v4
date: 2026-12-06
type: feat
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
depth: deep
---

# Shared Craft Gates and Graphic-Native Engine v4

## Goal Capsule

- **Objective:** An Engine v4 batch gives the owner drafts he would pay for: clean graphic ads in the proven DTC formats of the v4 swipe library, with the real product, words that fit their funnel stage, and space around every element. No engine can again show him words with a dash in them, or words that touch the product or a prop.
- **Means:** Hard gates on the words and on the set type for every engine with words (`KTD1`, `KTD2`), the full Engine v2 bar applied to v4 (`KTD3`), and Engine v4 drafts and finals built in code from real packshot cutouts instead of a generated scene (`KTD4`, `KTD5`).
- **Authority hierarchy:** Owner instructions in this session > `AGENTS.md`, `docs/decisions.md`, `docs/security-checklist.md` > this plan > reference patterns in `a11-adgen`.
- **Execution profile:** One pull request to `hanlinC/a11-wild` on `feat/v4-graphic-native-and-craft-gates`. `npm run check`, Python pixel tests, the benchmark gate, Devin Review with 0 new findings, squash-merge under the owner's standing rule, AWS deploy, live probes.
- **Stop conditions:** Spend at or above US$1 without the owner's yes; a `check:public` failure; any change to `a11-adgen`; a v4 swipe record visible to v1, v2 or v3; a weaker benchmark threshold; any work on prospects `00021` or `00025` before this is live and verified.
- **Finish & ship:** Merge and deploy, run the live probes, update `docs/progress.md`, then open fresh batches for `00021` and `00025` and stop at the owner's pick. Outreach is never sent by an agent.

---

## Product Contract

### Summary

Two changes in one pull request. First, gates that hold for every engine with words: no dash in the words, a measured clear band between the words and whatever stands below them, and words that sit on one tone. Second, Engine v4 becomes what the swipe library actually holds: flat graphic ads built in code (a statistic frame, an offer grid, a comparison table, pointer callouts) around a clean cutout of the real packshot. Engine v2 stays the engine for photographs.

### Problem Frame

The owner rejected all 18 Engine v4 drafts of 6 December 2026 (Everything Good Singapore and Wayne Moveon). His findings, each seen on the drafts:

| Finding | Evidence on the drafts | Cause |
|---|---|---|
| Looks generated at first glance: surfaces, rooms, props | Travertine blocks, plaster walls, a plant, stone steps on every draft | v4 used the v2 path (`skeleton_make` then a generated scene) for formats that are flat graphics in the library |
| Product does not belong in the picture | Flat e-commerce packshots pasted on a lit stone slab | Same; and one saved packshot is a collage with decoration baked in |
| Unneeded props | Running shoe, stone blocks, plant | Nothing in v4 asks a prop to earn its place |
| Words cut into the product or a prop | "YOUR MORNING WALK" over plant leaves; the subline against the box top | `type_set` has `productTop`, but it is optional and was not sent |
| Contrast faults | A navy logo on a navy ground | To confirm in execution why `logo_check` let it pass |
| Em dashes in the words | "Usually S$230: free Singapore shipping." | No check on dashes; `wordCount` skips a lone dash |
| Words do not do the job of their stage | Three stages, one voice | The v4 prompt names the v2 bar in one sentence and does not serve it |
| One template 18 times | Words above, product on a shelf | Nothing asks the three chosen ideas to differ in format |

The library is not the fault. The three references the ideas cited (a statistic frame, an offer grid with struck prices, a bundle row) are flat graphics with no room, no surface and no prop. The pipeline discarded that and made a weaker v2.

### Key Decisions

- **Gates before the rebuild, both in one pull request** `(session-settled: user-approved: chosen over rebuilding v4 alone: the dash and clearance faults can occur in v2 and v3 too)`: Governs R1, R2, R3, R4.
- **Engine v2 is the photographic engine; Engine v4 is graphic-native** `(session-settled: user-approved: chosen over tuning v4's generated scenes: the winning formats are flat graphics, and a generated room is what reads as fake)`: Governs R6, R7, R8, R9.
- **Engine v4 never has a lower bar than Engine v2** `(session-settled: user-approved)`: Governs R5.
- **No work on `00021` or `00025` until this is merged, deployed and verified** `(session-settled: user-directed)`: Governs R12.

### Requirements

**Shared gates (v2, v3, v4)**

- R1. The words of an ad (headline, subline, footnote) hold no em dash and no en dash. Refused at `ideas_save`, `concepts_save` and `copy_approve`. The owner's own words do not stand over this fault.
- R2. Set type keeps a clear band above the product or prop below it. For a v2 or v4 picture that shows a product, `type_set` measures the band itself and fails when it is under the least clearance. The agent's `productTop` stays as a stricter input, never as the only proof.
- R3. Every word sits on one tone: `type_set` fails when the pixels behind the words are busy (a leaf, a shadow edge, a prop), with the same kind of measure the logo already has.
- R4. Each gate has a fixture from the rejected drafts and a line in `docs/decisions.md`.

**Engine v4 holds the v2 bar**

- R5. Every house rule that binds v2 binds v4, unless a listed reason says the rule is about a photograph. A test fails when a rule names v2 and not v4 and is not on that list. The v4 workflow prompt and the v4 critic packet state the stage jobs (TOF stops a stranger and names no offer; MOF answers the doubt of someone comparing; BOF gives the offer and the reason to act now) in the same words as v2.

**Graphic-native Engine v4**

- R6. A new pixel tool builds a 4:5 v4 ad in code from a declared layout: a flat brand colour or a studio sweep drawn in code, clean cutouts of real saved product photos with a drawn contact shadow, the brand's own fonts and logo, and the graphic parts of the format. It calls no image model.
- R7. Layout templates for the formats the library proves and the studio can make truthfully: `stat-frame` (new), `offer-anchor` (bundle row and struck-price grid), `us-vs-them` (two-column table), `annotated-callout` (pointers to the pack), `social-proof` (a rating or review card from a saved fact only), `product-hero` and `editorial-headline` (type and pack, nothing else). `ugc-native` and `before-after` are refused at `ideas_save` until the studio holds real photographs for them.
- R8. Every number, price, rating and row in a layout comes from a saved fact of the target brand. The layout names the fact for each; the server refuses a value no fact holds. Nothing from the reference brand is copied.
- R9. Engine v4 drafts and finals come from this tool. `render_submit` and `skeleton_make` refuse a v4 batch and name the new tool. Three drafts of one idea are three layout variants of its template, not three backdrops. The draft and the final are the same layout at two sizes.
- R10. The three ideas a critic chooses use three different archetypes, and each stage's ideas offer at least three. `ideas_save` and `critic_select` refuse otherwise.
- R11. A product photo that cannot give a clean cutout (decoration or a scene baked in) is refused for a v4 layout, with the measure that failed.
- R12. Owner gates are unchanged: he picks drafts, no final before his pick, no outreach sent by an agent, spend caps as they are. Stored v4 batches and the isolated `V4_SWIPE` library stay readable; v1, v2 and v3 behaviour changes only by R1 to R3.

### Scope Boundaries

- No change to `a11-adgen`. No new AWS resource. No change to the swipe import.
- Engine v1 and v3 pipelines are untouched apart from the dash gate (v3 has words).
- Deferred for later: real-photograph v4 formats (`ugc-native`, `before-after`); re-labelling archetypes in the stored library.

### Assumptions

- A v4 batch needs no generative spend; its cost is Lambda time only.
- The existing image kinds (`draft`, `final`, `typeset`) can record code-built pictures without a schema change. If execution shows they cannot, the smallest additive change is made and noted in `docs/decisions.md`.

---

## Implementation

### Key Technical Decisions

- **KTD1. The dash gate is a truth-class fault in `wordFaults`.** `services/api/src/ideas/checks.ts` already splits `length` faults (the owner's words stand over them) from `truth` faults (they do not). A dash joins the second group, so `ideas_save`, `concepts_save` and `copy_approve` all refuse it through the code they share.
- **KTD2. Clearance and clean ground are measured in `headline.py`, not declared.** The tool knows the ink box of the words. It samples the band below that box (width of the words, height of the least clearance) and the box itself against the backdrop colour, reusing `busy_share` and `backdrop_colour`. `services/api/src/pixels/service.ts` turns the measure on for v2 and v4 pictures that show a product. A declared `productTop` cannot be trusted alone: an agent that forgets it is the failure we saw.
- **KTD3. Rule parity is enforced by a test over `RULES`, not by copying text.** One table, one test, one allow-list with a reason for each rule that stays v2-only.
- **KTD4. One new Python module, `services/pixels/graphic_layout.py`, and one tool, `layout_build`.** It reuses `product_lock.cutout` for the pack, `headline.py` for fonts, wrapping, APCA contrast and the logo, and Pillow for rules, tables, pointers, struck prices, pills and shadows. A layout is JSON: template, variant, colours, products, text slots, and data rows with their fact ids. The same JSON builds 1024x1280 and 1536x1920.
- **KTD5. Code-built pictures enter the existing batch flow.** `layout_build` records its output as the idea's draft (and later its final) with the words already set, so `checks_save`, the board, `outreach_show`, the owner's pick, `pick_check` and `batch_done` work as now. This is the main risk of the change; U5 proves it with a full workflow test before anything else is built on it.
- **KTD6. Geometry gates live in the tool.** Every text slot, product and graphic part has a box; the tool refuses a layout where two boxes come closer than the least gap or where any box crosses the margin. Breathing space becomes a property of the layout, not something to inspect afterwards.

### Implementation Units

**U1. Dash gate**: R1, R4
- Files: `services/api/src/ideas/checks.ts`, the tests under `services/api/test/v2/` and `services/api/test/v4.test.ts`.
- Add the fault to `wordFaults`; confirm `concepts_save` and `copy_approve` reach it.
- Test scenarios: "Usually S$230: free Singapore shipping." refused at save and at approval; an en dash refused; a hyphenated word ("plant-based") and a number range written with "to" pass; `ownerSaid` does not override.

**U2. Clear band and clean ground in `type_set`**: R2, R3, R4
- Files: `services/pixels/headline.py`, `services/pixels/handler.py`, `services/api/src/pixels/service.ts`, `services/api/src/mcp/tools/pixels.ts`, `services/pixels/tests/test_tools.py`.
- First reproduce: fetch the rejected drafts (plant under the headline; subline against the box top; navy logo on navy) into a local scratch directory outside the repo and confirm today's tool passes them. Fixtures committed to the repo are small synthetic pictures that reproduce the same measures, since owner and brand pictures do not go in a public repository.
- Test scenarios: words over a leaf fail with the share measured; words with 2% clearance fail and with 6% pass; a plain ground passes; a low-contrast logo fails; v1 and v3 pictures without a product are unchanged.

**U3. v2 bar in v4**: R5
- Files: `services/api/src/houserules.ts`, `services/api/src/mcp/prompts.ts`, `services/api/src/critic/packet.ts`, `docs/decisions.md`, a rule-parity test.
- Raise `RULES_VERSION`. Rewrite the `v4-winning-format` rule and the v4 prompt for the graphic-native flow. Remove every dash from server text an agent might imitate in copy.

**U4. `layout_build` and the templates**: R6, R7, R8, R11
- Files: `services/pixels/graphic_layout.py` (new), `services/pixels/handler.py`, `services/pixels/product_lock.py` (cutout quality measure only), `services/pixels/tests/`.
- Build the layout engine and KTD6 gates first, then one template at a time, each with its variants.
- Test scenarios per template: builds at both sizes with identical relative geometry; overlapping boxes refused; a margin breach refused; text under the APCA floor refused; a collage packshot refused by the cutout measure; a struck price renders with both values.

**U5. v4 flow through the API and MCP**: R8, R9, R10, R12
- Files: `services/api/src/pixels/service.ts`, `services/api/src/mcp/tools/pixels.ts`, `services/api/src/mcp/tools/batch.ts`, `services/api/src/mcp/tools/critic.ts`, `services/api/src/render/service.ts`, `packages/shared/src/index.ts`, `web/src/lib/kinds.ts`, `services/api/test/v4.test.ts`.
- Test scenarios (one full MCP workflow): rules, facts, swipe research, ideas with three archetypes per stage, critic choice of three different archetypes, copy approval, three layout variants per idea, checks, the board, the owner's pick, the final from the same layout, `pick_check`, `batch_done`. Refusals: `render_submit` on v4; a layout value with no fact; two chosen ideas of one archetype; `ugc-native`; a final before the pick; a v4 record in `swipe_search`.

**U6. Visual proof before merge**: all requirements
- With the tool run locally and the real saved packshots of the two brands in a scratch directory outside the repo, build one sheet per brand across the templates. Judge each picture against the eight findings in the Problem Frame and against the three library references. A finding that still holds sends the work back to U4. The sheets go to the owner with the merge report; they are not committed.

**U7. Ship**: R12
- `npm run check`, the Python pixel tests, `npm run bench:check`, the pull request with a Security check line, Devin Review to 0 new findings, squash-merge, the deploy, the live probes, then `docs/progress.md`.

### Sequencing

U1, U2 and U3 are independent and come first. U4 follows. U5 depends on U4. U6 depends on U4 and U5. U7 is last.

### Risks

| Risk | Answer |
|---|---|
| Code-built drafts do not fit the draft, pick and final bookkeeping | U5 starts with the full workflow test; KTD5 fallback is an additive image field |
| A new measure in `type_set` fails good v2 pictures | Thresholds are set from the rejected drafts and checked against accepted v2 finals of this session before merge |
| Templates look like templates | U6 is a judgement gate against the references, with variants per template and brand fonts and colours |
| Saved packshots are not clean enough to cut out | R11 refuses them and names the measure; the agent picks another saved photo or asks the owner for one |
| Rule-budget drift | Each new hard check tests a true-or-false fact and has a fixture and a decisions line |

### Verification

- `npm run check` and `python -m pytest services/pixels/tests` pass; `npm run bench:check` passes with no threshold changed.
- The v4 workflow test produces three finals with no paid call.
- The U6 sheets hold none of the eight findings.
- After the deploy: the live probes pass, the owner can sign in, an agent connects, `rules_get` returns the new version, `swipe_search` returns no v4 record.
