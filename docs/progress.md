# Project Progress and Handoff

Durable state tracker for `a11-wild`. Any agent resuming after a context wipe should read this file together with `AGENTS.md` and the active plan before taking action.

**Last updated:** 09-12-2026 SGT
**Active branch:** `feat/v4-reference-remake`
**Active plan:** `docs/plans/2026-12-09-1600-feat-v4-reference-remake-plan.md` (built: tags on all 544 references, shortlist by kind of thought, remake by composition, reference beside the drafts on the board and for the critic; next: fresh v4 batches for the two outreach brands, stopped at the owner's pick)
**Live deployed baseline:** `main` (`PR #88`, `PR #89` and `PR #90` merged and deployed, `rulesVersion: 2026-12-09.1`, deploy probes passed)

---

## Current Track: Golden Engine v2 100% Port + Isolated Engine v4

### PR1: Golden Engine v2 100% Port (`PR #88`, Merged & Deployed Live)

| Unit | Scope | Status | Notes |
|---|---|---|---|
| Plan | Author durable `ce-plan` artifact + `docs/progress.md` | Done | `docs/plans/2026-12-06-0005-feat-golden-engine-v2-port-and-engine-v4-plan.md` |
| U1 | Port 6 missing Python pixel scripts (`lock_measure`, `print_patch`, `paper_clean`, `detail_merge`, `patch_merge`, `tone_match`) + `headline.py` `logo_check` | Done | All 6 scripts + `headline.logo_check` live in `services/pixels/`, 131 Python pixel tests pass |
| U2 | Wire 6 new pixel tools into `PixelService` + MCP registry + `REPAIR_KINDS` | Done | Full Lambda + API + MCP + `board/service.ts` + `packages/shared` wiring live |
| U3 | Port 100% of `a11-adgen` Engine v2 `houserules.ts` + `prompts.ts` | Done | Live `rules_get` verified `rulesVersion: 2026-12-06.1` |
| U4 | Port `creative-playbook.md`, `render-checklist.md`, `taste-seed.md`, `canon-seed.json`, specialist role guides (`writer`, `critic`, `art-director`) | Done | Adapted for AWS/Parallel/MCP under `docs/` and `docs/guides/` |
| U5 | Run checks, Devin Review (0 findings), squash-merge PR1, verify AWS deploy + live probes | Done | Merged `PR #88`, AWS deploy green, 11/11 live probes passed, `rules_get` verified `2026-12-06.1` |

### PR2: Isolated Engine v4 + 544-Ad AWS Swipe Library (Branch: `feat/engine-v4-winning-format`)

| Unit | Scope | Status | Notes |
|---|---|---|---|
| U6 | Add isolated `V4_SWIPE` DynamoDB store (`pk = "V4_SWIPE"`) + `v4_swipe_search` / `v4_swipe_get` MCP tools | Done | Isolated `V4SwipeLibrary`, short-lived presigned S3 GET URLs, zero leakage into `swipe_search` |
| U7 | Build idempotent `scripts/import-v4-swipe.mjs` to mirror all 544 static ads + logos into S3 `v4-swipe/` + DynamoDB `V4_SWIPE` | Done | `--dry-run` verified 544 static ads + 165 unique logos across 8 archetypes; never commits media/JSON to git |
| U8 | Implement Engine v4 ("Winning-Format Adaptation") across `packages/shared`, API, MCP, `houserules.ts` (`2026-12-06.2`), `prompts.ts` (`winning_format_adaptation`) | Done | Requires `v4_swipe_search`, `swipeRefId`, `formatArchetype`, real product photos, verified facts, and full Python pixel kit |
| U9 | Update `web/` for `v4` + add E2E tests proving full v4 flow and v1/v2/v3 isolation | Done | Updated `web/src/lib/kinds.ts`, added `services/api/test/v4.test.ts` |
| U10 | Run checks, Devin Review (0 findings), squash-merge PR2, deploy to AWS, execute live 544-ad AWS ingest, verify live probes | Done | `PR #89` merged and deployed; 544 ads and 110 logos ingested |

---

## Current Track (09-12-2026): Shared Craft Gates + Graphic-Native Engine v4

Why: the owner rejected the first Engine v4 boards of Everything Good (`00021`) and Wayne Moveon (`00025`) on 06-12-2026 (AI rooms and props, words over the product, weak contrast, dashes, one layout repeated). Cause: v4 used the photographic path of v2. The swipe library is not the cause.

Plan: `docs/plans/2026-12-06-0730-feat-craft-gates-and-graphic-native-engine-v4-plan.md`. Branch: `feat/v4-graphic-native-and-craft-gates`. Review bot: Greptile (owner, 09-12-2026), in place of Devin Review.

- [x] Dash ban in the words of every engine (`services/api/src/ideas/checks.ts`).
- [x] `type_set` measures the real pixels behind and under the words (`services/pixels/headline.py`, `--clear-below`).
- [x] `layout_build`: v4 drafts and finals are layouts built in code (`services/pixels/graphic_layout.py`), 7 formats x 3 variants, no image model. `render_submit` and `skeleton_make` refuse v4.
- [x] House rules `2026-12-09.1`, v4 prompt, critic packet, decisions.
- [x] Local: `npm run check`, pixel tests, `npm run bench:check`, proof sheets on real packs.
- [x] `PR #90`: CI green, Greptile approved, squash-merged, deployed (09-12-2026).
- [x] Live: deploy probes passed; `rules_get` gives `2026-12-09.1`; `swipe_search` gives no v4 record; `v4_swipe_search` gives 544; the agent connects. Zero fal spend on a v4 batch is proven in the workflow test; confirm it on the spend ledger of the first live v4 batch.
- [x] The first two outreach batches on the rebuilt Engine v4 ran end to end with `layout_build` and stopped at the owner's pick (09-12-2026). The draft step made no image-model call. Live prospect state is in the studio, not here: `outreach_next` gives it.
- [ ] Next: `outreach_next` names a brand when the owner has picked; build its final with `layout_build({ fromId })`. If he picks none, read his notes first.
- [x] Layout faults the owner agreed with (09-12-2026), fixed in `services/pixels/graphic_layout.py`: a cutout's soft fringe is cut to one clean edge; on a dark colour the ground under the pack is lit and the shadow drawn to black, so the pack stands on it; variant c of `editorial-headline` and variant b of `product-hero` give the words the whole width; the logo is a third larger. The owner accepts a fact printed twice when the layout looks good, and an ad with no picture idea when the words carry it. Lessons for the agent: approve the words with no ` | ` break (a forced break stops the wrap), give `logoColour` equal to the ink, and prefer a format part that adds a second fact.
- [x] Both outreach brands ran again on the fixed layouts (09-12-2026). The owner judged the boards worse than the round before. Causes: the `annotated-callout` layout (pointers that ended in the empty colour, a small pack, half the picture empty); headlines set in a heavier face than the brand's own headline face; the accent used as the ground of every draft of one idea. The owner declined a rule to carry liked ideas over: Engine v4 picks fresh ideas on every run and must be good with them.
- [x] `annotated-callout` rebuilt (`services/pixels/graphic_layout.py`): the facts are plain words beside the pack (columns under it, a list beside it, or a list on a card of the accent); the pack is as large as in the other layouts and stands in the middle of its place; the words are on top in every variant. The owner wants no pointer line, dot or accent rule in any v4 layout (09-12-2026): they read as decoration, so the rule of `editorial-headline` a is gone too. The v4 prompt now says which ground and which headline face to use.
- [ ] Next: run both outreach brands again with fresh ideas and stop at the owner's pick.

## Paused Live Outreach Work (Ready to Resume After PR2 / As Directed)

Golden Engine v2 (`PR #88`) is now deployed live on AWS (`rulesVersion: 2026-12-06.1`). Inspect live prospect states directly in the private studio (`outreach_list` / `batch_get`) when resuming pending outreach prospect remakes and high-res finals rather than storing prospect identifiers or owner decisions in this public repository.

---

## Key Rules for Resuming Agents

- Active MCP server for live studio operations: `a11-wild-310c` only (never legacy `a11-adgen` servers).
- Use `ce-work` to execute units from the active plan and `ce-debug` for any bugs or failures encountered.
- Update this file at every unit completion, PR merge, deploy, or pause boundary.
