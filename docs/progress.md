# Project Progress and Handoff

Durable state tracker for `a11-wild`. Any agent resuming after a context wipe should read this file together with `AGENTS.md` and the active plan before taking action.

**Last updated:** 06-12-2026 SGT
**Active branch:** `feat/golden-engine-v2-port`
**Active plan:** `docs/plans/2026-12-06-0005-feat-golden-engine-v2-port-and-engine-v4-plan.md`
**Live deployed baseline:** `main` at `10976cf` (`PR #87`, `rulesVersion: 2026-12-05.4`)

---

## Current Track: Golden Engine v2 100% Port + Isolated Engine v4

### PR1: Golden Engine v2 100% Port (Branch: `feat/golden-engine-v2-port`)

| Unit | Scope | Status | Notes |
|---|---|---|---|
| Plan | Author durable `ce-plan` artifact + `docs/progress.md` | Done | `docs/plans/2026-12-06-0005-feat-golden-engine-v2-port-and-engine-v4-plan.md` |
| U1 | Port 6 missing Python pixel scripts (`lock_measure`, `print_patch`, `paper_clean`, `detail_merge`, `patch_merge`, `tone_match`) + `headline.py` `logo_check` | Done | Copied all 6 scripts, updated `services/pixels/Dockerfile`, added `headline.logo_check`, 131 Python pixel tests pass |
| U2 | Wire 6 new pixel tools into `PixelService` + MCP registry + `REPAIR_KINDS` | Done | Full Lambda + API + MCP + `board/service.ts` + `packages/shared` wiring complete; `npm run check` (420 tests) + `npm run test:e2e` (5 tests) pass |
| U3 | Port 100% of `a11-adgen` Engine v2 `houserules.ts` + `prompts.ts` | Done | Added `golden-pixel-kit`, `surface-and-separation`, expanded `measure-again`, updated `HEADLINE_ADS`, bumped `RULES_VERSION` to `2026-12-06.1`, logged in `docs/decisions.md` |
| U4 | Port `creative-playbook.md`, `render-checklist.md`, `taste-seed.md`, `canon-seed.json`, specialist role guides (`writer`, `critic`, `art-director`) | Done | Adapted for AWS/Parallel/MCP under `docs/` and `docs/guides/`; `npm run check:public` clean |
| U5 | Run checks, Devin Review (0 findings), squash-merge PR1, verify AWS deploy + live probes | In Progress | Opening PR1 now |

### PR2: Isolated Engine v4 + 544-Ad AWS Swipe Library (Waits on PR1 live deploy)

| Unit | Scope | Status | Notes |
|---|---|---|---|
| U6 | Add isolated `V4_SWIPE` DynamoDB store (`pk = "V4_SWIPE"`) + `v4_swipe_search` / `v4_swipe_get` MCP tools | Pending | Must never leak into `swipe_search` (`pk = "SWIPE"`) |
| U7 | Build idempotent `scripts/import-v4-swipe.mjs` to mirror all 544 static ads + logos into S3 `v4-swipe/` + DynamoDB `V4_SWIPE` | Pending | Source: `real-simple-labs/1000-winning-ads` (`full-data.json`, `type === "image"`). Never commit images or JSON to git |
| U8 | Implement Engine v4 ("Winning-Format Adaptation") across `packages/shared`, API, MCP, `houserules.ts`, `prompts.ts` | Pending | Same owner guardrails, spend gate, and fact-grounding as Engine v2 |
| U9 | Update `web/` for `v4` + add E2E tests proving full v4 flow and v1/v2/v3 isolation | Pending | `e2e/studio.e2e.test.ts` |
| U10 | Run checks, Devin Review (0 findings), squash-merge PR2, deploy to AWS, execute live 544-ad AWS ingest, verify live probes | Pending | Requires authenticated AWS CLI session for ingestion |

---

## Paused Live Outreach Work (Resume After PR1 Deploys)

Per owner confirmation on 06-12-2026 SGT, these three outreach prospects stay paused until Golden Engine v2 (PR1) is deployed to AWS so they benefit from the upgraded pipeline:

1. **Lipo Crystal (`00027`)** — Brand `00d0d690-6311-408c-bb1b-ab6c76a434f9`, Product `f3b270d4-9957-45ae-a41f-b9bd464cc639`, Batch `c1b54f35-b96f-4a01-bc0d-730902c2d598`. Owner said he picked a draft; confirm the exact picked draft ID on `00027` and render its high-res Engine v2 final.
2. **Wayne Moveon Joint Wellness (`00025`)** — Brand `17573b35-432b-4755-a418-2abd5d513111`, Product `7bea4e68-5ca2-430d-8af9-afdec836195b`. Owner clicked "None of these" and requested a full 9-draft Engine v2 redo with sharper copywriting, stronger concepts, and generous breathing space.
3. **Everything Good Singapore (`00021`)** — Brand `65aacbc2-e259-4b85-afa7-787c496e871c`, Product `38871a99-a3d5-404c-9743-cb123a9259c8`, Retry Batch `fa5b0e06-8629-42a8-929a-c79aca150d57` (24 fresh ideas saved). Read owner's rejection note on `00021` (real photographer staging, zero AI food slop, consistent candy tin shape, sharper copy), run blind critic, render, pixel-check, and publish 9 Engine v2 drafts.

---

## Key Rules for Resuming Agents

- Active MCP server for live studio operations: `a11-wild-310c` only (never legacy `a11-adgen` servers).
- Use `ce-work` to execute units from the active plan and `ce-debug` for any bugs or failures encountered.
- Update this file at every unit completion, PR merge, deploy, or pause boundary.
