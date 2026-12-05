---
title: Golden Engine v2 100% Port and Isolated Engine v4 (Winning-Format Adaptation)
date: 2026-12-06
type: feat
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
depth: deep
---

# Golden Engine v2 100% Port and Isolated Engine v4 (Winning-Format Adaptation)

## Goal Capsule

- **Objective:** Studio operators and AI agents using `a11-wild` consistently produce pay-out-of-pocket static 4:5 paid ads matching or exceeding `a11-adgen`'s Engine v2 craft bar, and can additionally adapt proven DTC static ad formats from a self-hosted AWS swipe library without diluting Singapore-tuned Engines v1, v2, or v3.
- **Means:** Port 100% of `a11-adgen`'s golden Engine v2 pixel kit, house rules, workflow prompts, creative playbook, render checklist, taste canon, and specialist role guides into `a11-wild` first, then mirror all 544 static ads and linked reference assets from `real-simple-labs/1000-winning-ads` into AWS S3 and DynamoDB as an isolated Engine v4 ("Winning-Format Adaptation") pipeline (`KTD1`, `KTD4`, `KTD5`).
- **Authority hierarchy:** Owner instructions in this session > `AGENTS.md` + `docs/decisions.md` + `docs/security-checklist.md` > this plan > reference patterns in `a11-adgen`.
- **Execution profile:** Two sequential pull requests to `hanlinC/a11-wild` (`PR1`: Golden Engine v2 100% Port; `PR2`: Isolated Engine v4 + 544-Ad AWS Swipe Library). Each PR runs `npm run check`, Python pixel tests, E2E verification, Devin Review (0 new findings), squash-merge under the owner's standing rule, AWS OIDC deploy, and live studio probes.
- **Stop conditions:** Any live spend at or above US$1 without owner approval, any violation of `npm run check:public` (leaked URLs, account IDs, emails, or committed third-party media), any mutation of `a11-adgen`, or any change that leaks Engine v4 swipe items into Engine v1/v2/v3.
- **Finish & ship:** The executing agent (`ce-work`) completes PR1 end-to-end (including live AWS deploy and probe), updates `docs/progress.md`, then completes PR2 end-to-end (including mirroring all 544 static ads + logos into AWS S3/DynamoDB), updates `docs/progress.md`, and unblocks the paused live outreach work (`00027` final, `00025` redo, `00021` retry).

---

## Product Contract

### Summary

Bring `a11-wild` Engine v2 to 100% parity with `a11-adgen`'s golden Engine v2 across its full Python pixel kit, accumulated house rules, workflow prompts, creative playbook, render checklist, taste canon, and specialist role workflows — customized for `a11-wild`'s AWS/Lambda/DynamoDB/S3/MCP stack. Afterwards, download all 544 static ads, brand logos, and linked image assets from `real-simple-labs/1000-winning-ads` directly into our AWS backend (S3 + DynamoDB, never committed to git) as an isolated Engine v4-only swipe library, and build Engine v4 ("Winning-Format Adaptation") wired to the full Python pixel kit while keeping Engines v1, v2, and v3 completely untouched.

### Problem Frame

Earlier ports (`PR #82` through `PR #87`) brought five pixel scripts and partial typography/pack-check rules from `a11-adgen` into `a11-wild`, but `a11-wild` Engine v2 still falls short of the owner's pay-out-of-pocket bar. Six core pixel scripts (`lock_measure`, `print_patch`, `paper_clean`, `detail_merge`, `patch_merge`, `tone_match`), newer `product_lock` and `headline` capabilities, and the bulk of `a11-adgen`'s accumulated creative brain (`houserules.ts`, `prompts.ts`, `creative-playbook.md`, `render-checklist.md`, `taste-seed.md`, `canon-seed.json`, and specialist writer/critic/art-director role guides) remain unported. Separately, `real-simple-labs/1000-winning-ads` offers 544 high-longevity static DTC ads (heavily USA-centric beauty, health, supplements, and F&B) that are valuable for structural format adaptation, but mixing them into `a11-wild`'s existing swipe file or existing engines would dilute Singapore-tuned Engine v1/v2/v3 creative output.

### Key Decisions

- **Port 100% of `a11-adgen` Engine v2 before building Engine v4** `(session-settled: user-directed — chosen over building Engine v4 in parallel or stopping at partial script ports: Engine v2 must hit the golden bar first so all downstream pixel tools and creative standards are solid)` — Governs R1, R2, R3, R4, R5, R6.
- **Keep the 544 `1000-winning-ads` static ads strictly isolated to Engine v4** `(session-settled: user-directed — chosen over mixing USA-centric DTC ads into the v1/v2/v3 swipe file: prevents USA DTC style from polluting Singapore-tuned v1/v2/v3 batches)` — Governs R7, R8, R11.
- **Build Winning-Format Adaptation as a separate Engine v4** `(session-settled: user-directed — chosen over extending Engine v2 or v3: isolates format-adaptation workflows and prompts from existing engines)` — Governs R9, R10, R11.
- **Mirror all 544 static ads and linked reference images into our AWS backend rather than hotlinking or committing them to git** `(session-settled: user-directed — chosen over metadata-only remote URLs: prevents link rot on fbcdn/heyparker URLs while keeping the public repository clean and lightweight)` — Governs R7, R8.
- **Preserve full owner guardrails on Engine v4 and keep paused live outreach batches held until Golden Engine v2 deploys** `(session-settled: user-approved — chosen over relaxing v4 gates or running redos on pre-port v2: ensures every batch respects owner pick/spend/truth controls and redos benefit from the golden pipeline)` — Governs R10, R12.

### Requirements

**Golden Engine v2 Pixel Kit (PR1)**

- R1. Port all six missing `a11-adgen` Python pixel scripts (`lock_measure.py`, `print_patch.py`, `paper_clean.py`, `detail_merge.py`, `patch_merge.py`, `tone_match.py`) into `services/pixels/` and expose them through `services/pixels/handler.py`, `services/api/src/pixels/service.ts`, and `services/api/src/mcp/tools/pixels.ts`.
- R2. Port the newer `a11-adgen` upgrades to `product_lock.py` (`cutout_scene`, `hole_map`, and geometry refinements) and `headline.py` (APCA `MIN_LC = 40`, `LOGO_BUSY = 0.15`, `logo_check`, `logo_only`, `load_font`, explicit pipe line-break preservation) into `services/pixels/` while preserving `a11-wild`'s verified two-tone `shape_fix.py` fix (`PR #86`), hardened `pack_check.py` (`PR #85`), and v2 typography floor (`PR #87`).
- R3. Add automated Python pixel tests in `services/pixels/tests/` covering every newly ported script and upgraded path, verifying both pass and refusal/failure cases.

**Golden Engine v2 Creative Brain & Workflow (PR1)**

- R4. Port 100% of `a11-adgen`'s Engine v2 hard rules and accumulated owner lessons from `a11-adgen/worker/houserules.ts` into `services/api/src/houserules.ts` (adapted for AWS/Parallel/MCP naming, bumping `RULES_VERSION`, and recording the decision in `docs/decisions.md`).
- R5. Port `a11-adgen`'s Engine v2 MCP workflow prompts (`a11-adgen/worker/prompts.ts`) into `services/api/src/mcp/prompts.ts`, and port `docs/creative-playbook.md`, `docs/render-checklist.md`, `docs/taste-seed.md`, `docs/canon-seed.json`, and the specialist role guides (`writer`, `critic`, `art-director`) into `a11-wild`'s `docs/` and MCP prompt surface so any connected agent gets the exact specialist workflow without reading `a11-adgen`.
- R6. Maintain a durable `docs/progress.md` tracker in `a11-wild` recording plan state, completed units, deployed versions, and paused live outreach work so any agent can resume cleanly across context wipes.

**Isolated 544-Ad AWS Swipe Library (PR2)**

- R7. Download all 544 static image ads (`type: "image"`), their brand logos (`_brand_logo`, up to 200 brands), and any linked image assets from `real-simple-labs/1000-winning-ads` into our AWS S3 `Pictures` bucket under a dedicated `v4-swipe/` prefix and index their structured metadata (brand, category, rank, launch date, days running, trend, hook, angle, primary copy, inferred format archetype, S3 keys, source URL provenance) in DynamoDB under an isolated partition key (`V4_SWIPE`). Never commit any downloaded images or dataset dumps into the git repository.
- R8. Provide dedicated Engine v4 swipe-library MCP tools (`v4_swipe_search`, `v4_swipe_get` returning short-lived presigned image URLs + structural metadata, and owner-only ingestion/backfill support) that read only `V4_SWIPE`, while existing `swipe_search` continues reading only `SWIPE` so Engines v1, v2, and v3 never see a single `1000-winning-ads` record.

**Engine v4: Winning-Format Adaptation (PR2)**

- R9. Add `"v4"` to `BATCH_KINDS` across `packages/shared/src/index.ts`, `services/api/`, and `web/` so operators and agents can create and manage Engine v4 batches alongside v1, v2, and v3.
- R10. Implement the Engine v4 ("Winning-Format Adaptation") workflow across API, MCP tools, house rules, and prompts: agents select proven format archetypes from `v4_swipe_search` (e.g., comparison/us-vs-them, annotated callout, social-proof review, price/value anchor, problem-agitate-solve), adapt the structure strictly to the target brand's verified facts (`facts_list`), lock real product photography via `skeleton_make` / `product_lock`, render 4:5 drafts, and apply the full Python pixel kit (`photo_finish`, `type_set`, `pack_check`, `lock_measure`, `print_patch`, `paper_clean`, `shape_fix`, `detail_merge`). Enforce identical owner guardrails as v2 (drafts wait for owner pick, spend gate at US$1+, no auto-finals, no auto-outreach, fact-backed claims only, zero copied ad copy or third-party assets).
- R11. Guarantee strict isolation: existing v1, v2, and v3 batch state machines, prompts, `swipe_search`, `references_get`, and E2E flows behave identically before and after PR2.
- R12. Keep all AWS infrastructure defined strictly in `infra/` (CDK), pass `npm run check`, `npm run check:public`, `npm run bench:check`, `docs/security-checklist.md`, and live post-deploy probes on both PRs.

### Success Criteria

- Every one of the 16 `a11-adgen` Python pixel scripts is runnable inside `a11-wild`'s AWS pixel Lambda and callable via MCP, with passing automated tests.
- `rules_get` and MCP prompts in `a11-wild` serve the complete `a11-adgen` Engine v2 rules, playbook guidance, render checklist codes, and specialist role workflows customized for `a11-wild` (zero Cloudflare/R2/D1/Exa references).
- All 544 static ad images (minus any permanently dead external URLs, which are explicitly logged with counts and fallback status) and brand logos are stored in S3 under `v4-swipe/`, indexed in DynamoDB `V4_SWIPE`, and accessible via `v4_swipe_search` / `v4_swipe_get` with presigned URLs.
- An E2E test proves a full Engine v4 batch lifecycle (`batch_create(kind: "v4")` -> `v4_swipe_search` -> idea/adaptation save -> blind critic -> render/pixel checks -> owner pick wait) while proving `swipe_search` on a v2 batch returns zero `V4_SWIPE` records.

### Scope Boundaries

**Out of scope**
- Video ads from `1000-winning-ads` (456 `type: "video"` records are excluded).
- Any edits to `/home/ubuntu/repos/a11-adgen` (read-only reference).
- Behavioural changes to Engine v1 or Engine v3 creative pipelines.
- Committing any third-party ad images, logos, or `full-data.json` into `hanlinC/a11-wild`.
- Automatic outreach sending or auto-rendering finals before owner selection.

### Deferred to Follow-Up Work

- Rendering Han's picked high-res Engine v2 final for Lipo Crystal (`00027`, batch `c1b54f35-b96f-4a01-bc0d-730902c2d598`) — resumes after PR1 deploys.
- Fresh 9-draft Engine v2 redo for Wayne Moveon (`00025`, product `7bea4e68-5ca2-430d-8af9-afdec836195b`) — resumes after PR1 deploys.
- Fresh 9-draft Engine v2 retry for Everything Good Singapore (`00021`, product `38871a99-a3d5-404c-9743-cb123a9259c8`, batch `fa5b0e06-8629-42a8-929a-c79aca150d57`) — resumes after PR1 deploys.

### Acceptance Examples

- AE1. Golden pixel parity via MCP
  - **Covers:** R1, R2, R3
  - **Given:** A deployed `a11-wild` studio with a v2 batch containing a skeleton, draft render, and high-res final.
  - **When:** An agent calls `lock_measure`, `print_patch`, `paper_clean`, `detail_merge`, `patch_merge`, and `tone_match` through MCP.
  - **Then:** Each job runs in the AWS pixel Lambda, writes its result/image to S3 under `batches/` or `jobs/`, and returns structured pass/fail metrics or the new image ID without leaving `a11-wild`'s AWS boundary.
- AE2. Strict v4 swipe isolation
  - **Covers:** R7, R8, R11
  - **Given:** 544 static ads imported into DynamoDB `V4_SWIPE` and S3 `v4-swipe/`.
  - **When:** An agent calls `swipe_search` during a v1, v2, or v3 batch, and calls `v4_swipe_search` during a v4 batch.
  - **Then:** `swipe_search` returns only owner-curated `SWIPE` items (0 `1000-winning-ads` records); `v4_swipe_search` filters `V4_SWIPE` by category, archetype, brand, or minimum days running and `v4_swipe_get` returns short-lived presigned URLs to our S3-hosted copies.
- AE3. Engine v4 truthfulness and owner gate
  - **Covers:** R9, R10
  - **Given:** A v4 batch adapting a USA supplement comparison ad for a Singapore brand.
  - **When:** The agent submits adapted ideas containing an unverified percentage or price from the USA swipe ad.
  - **Then:** `ideas_save` refuses the call because the number is absent from the target brand's `facts_list`; once fact-backed, drafts require the same checks and stop at `waiting_pick` for the owner.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Two sequential PRs (`PR1` Golden Engine v2, `PR2` Engine v4 + 544-Ad AWS Library)** `(session-settled: user-directed — chosen over one monolithic PR or parallel PRs: keeps diffs reviewable for Devin Review, deploys golden v2 immediately to unblock live outreach redos, and gives v4 a verified pixel kit foundation)`.
- KTD2. **AWS-native pixel Lambda integration over client-side finish kit downloads.** Unlike `a11-adgen` (which runs Python scripts locally on the agent's machine via `GET /finish/<name>` due to Cloudflare Workers' 10 ms CPU limit), `a11-wild` already runs all pixel scripts server-side inside the 3008 MB `PixelFunction` Docker Lambda (`infra/lib/constructs/pixels.ts`). All six newly ported scripts run inside `services/pixels/handler.py` using the existing async job pattern (`services/api/src/pixels/service.ts` + `pixel_status`), preserving the zero-local-setup AWS/MCP contract.
- KTD3. **Preserve `a11-wild`'s superior fixes when merging `product_lock.py` and `headline.py`.** Diffs show `a11-wild` has newer fixes (`PR #85` tabletop-bleed `pack_check`, `PR #86` full-silhouette two-tone `shape_fix`, `PR #87` `minHead: 0.06` v2 floor). We cherry-merge `a11-adgen`'s additive improvements (`cutout_scene`, `hole_map`, `LOGO_BUSY = 0.15`, `logo_check`, `logo_only`, APCA refinements, explicit pipe-break handling) without regressing any `a11-wild` fix.
- KTD4. **Single-table DynamoDB isolation (`pk = "V4_SWIPE"`) + dedicated S3 prefix (`v4-swipe/`).** Reuses the existing `Data` construct (`infra/lib/constructs/data.ts`) with zero new tables or buckets (zero extra fixed AWS cost). `PixelFunction` IAM stays read-scoped to `brands/*`, `products/*`, `batches/*` (and optionally `v4-swipe/*` only if a pixel tool ever needs it; by default v4 references are inspected by the agent via presigned GET URLs from the API Lambda, which already has bucket access).
- KTD5. **Deterministic local-to-AWS ingestion script (`scripts/import-v4-swipe.mjs`) executed against live AWS after PR2 deploys.** Reads `/tmp/1000-winning-ads/full-data.json` (or a CLI `--source` path), filters strictly to `type === "image"` (544 ads), classifies each ad into a clean structural archetype (`comparison`, `annotated_callout`, `social_proof`, `offer_anchor`, `problem_solution`, `editorial_hero`, `ingredient_breakdown`, `listicle_reasons`) from hook/title/copy heuristics, downloads each ad's `media` image and unique `_brand_logo` with concurrency throttling + retry + content-type validation, uploads directly to S3 (`v4-swipe/ads/<id>.<ext>` and `v4-swipe/logos/<brand-slug>.<ext>`), and batch-writes metadata records to DynamoDB `pk = "V4_SWIPE"`. Idempotent (safe to re-run; skips already-uploaded S3 keys) and keeps 0 bytes of third-party assets in git.
- KTD6. **Engine v4 reuses the v2 words/funnel state machine with v4-specific adaptation metadata.** Adding `"v4"` to `BATCH_KINDS` and `hasWords("v4") === true` lets v4 automatically inherit fact-claim validation, `type_set`, `photo_finish`, `pack_check`, `pick_check`, spend caps, and owner pick UI, while adding `swipeRefId` + `formatArchetype` fields on v4 ideas and requiring `v4_swipe_search` read-gating before `ideas_save` on v4 batches.

### High-Level Technical Design

The three diagrams below are directional architecture sketches illustrating component boundaries, data flow, and state transitions (not prescriptive code).

#### 1. Golden Engine v2 AWS/MCP + Pixel Kit Topology (PR1)

```mermaid
flowchart TB
  Agent[Connected AI Agent] -->|POST /mcp| ApiLambda[API + MCP Lambda]
  ApiLambda -->|rules_get + prompts| Brain[houserules.ts + prompts.ts + docs/]
  ApiLambda -->|Invoke async job| PixelLambda[Pixel Docker Lambda 3008MB]
  PixelLambda -->|Read/Write| S3[(S3 Pictures Bucket)]
  ApiLambda -->|Read/Write state| DDB[(DynamoDB Studio Table)]
  PixelLambda --> CoreTools[Existing: product_lock, headline, photo_finish, pack_check, shape_fix, ...]
  PixelLambda --> NewTools[Ported: lock_measure, print_patch, paper_clean, detail_merge, patch_merge, tone_match]
```

#### 2. 544-Ad AWS Ingestion & Strict v4 Swipe Isolation (PR2)

```mermaid
flowchart TB
  Source[1000-winning-ads full-data.json] -->|Filter type=image: 544 ads| Ingest[scripts/import-v4-swipe.mjs]
  Ingest -->|Download media + logos| ExternalHosts[heyparker.ai / fbcdn / supabase]
  Ingest -->|PutObject v4-swipe/ads + logos| S3[(S3 Pictures Bucket)]
  Ingest -->|BatchWrite pk=V4_SWIPE| DDB[(DynamoDB Table)]
  V123[Engine v1/v2/v3 Batches] -->|swipe_search| SwipePK[DynamoDB pk=SWIPE]
  V4[Engine v4 Batches] -->|v4_swipe_search + v4_swipe_get| V4PK[DynamoDB pk=V4_SWIPE]
  V4PK -->|Presigned GET URL| S3
```

#### 3. Engine v4 ("Winning-Format Adaptation") Batch Lifecycle (PR2)

```mermaid
flowchart TB
  Create[batch_create kind=v4] --> Research[facts_list + canon_get + v4_swipe_search]
  Research --> Adapt[ideas_save with swipeRefId + formatArchetype + fact claims]
  Adapt --> Critic[Fresh Blind Critic picks TOF/MOF/BOF]
  Critic --> Copy[copy_save approved headlines + sublines]
  Copy --> Render[skeleton_make + fal.ai draft renders]
  Render --> PixelKit[photo_finish + type_set + pack_check + lock_measure + optional repair scripts]
  PixelKit --> OwnerGate[waiting_pick: Owner picks draft or rejects]
  OwnerGate -->|Owner picks| Final[High-res final + detail_merge/pick_check]
```

### System-Wide Impact

- **IAM & Infrastructure (`infra/`):** `PixelFunction` container image grows minimally (~60 KB of pure Python using already-installed Pillow, NumPy, and OpenCV — no new pip packages required, keeping Docker build time and cold start unchanged). No new DynamoDB tables, S3 buckets, or Lambda functions are needed.
- **Public-repo security (`npm run check:public`):** No external dataset JSON, no downloaded ad images, no S3 bucket names, and no AWS account IDs ever enter git. `scripts/import-v4-swipe.mjs` reads bucket/table names from CloudFormation stack outputs or CLI flags at runtime.
- **Performance (`npm run bench:check`):** Existing `SWIPE` queries stay fast because `V4_SWIPE` lives under a completely separate partition key (`pk = "V4_SWIPE"`), so v1/v2/v3 `swipe_search` never scans the 544 v4 records.
- **Dashboard (`web/`):** `BATCH_KINDS` gains `"v4"`; `web/src/routes/showcase.tsx`, `web/src/routes/board.tsx`, and any badge/filter switches render `"v4"` cleanly without altering v1/v2/v3 UI layouts.

### Risks & Dependencies

- **External URL availability during 544-ad download:** Some `scontent-*.xx.fbcdn.net` URLs (approximately 130 of the 1,077 total image/logo URLs; 883 are on `auth.heyparker.ai`) may have expired CDN signatures. Mitigation: `scripts/import-v4-swipe.mjs` checks HTTP status + image magic bytes, falls back to checking if `/tmp/1000-winning-ads/public-swipe-file.html` embeds base64 copies of any expired images, logs exact downloaded vs. failed counts, and marks failed-media records with `mediaStatus: "unavailable"` so `v4_swipe_search` excludes broken images by default.
- **Rules version bump breaking in-flight sessions:** Raising `RULES_VERSION` in `services/api/src/houserules.ts` requires callers to re-read `rules_get` (intentional safety gate per `AGENTS.md`). Both PR1 and PR2 bump `RULES_VERSION` cleanly and document the change in `docs/decisions.md`.
- **Docker container size / Python dependency parity:** Verify `services/pixels/requirements.txt` has every dependency needed by the six ported scripts (`cv2`, `numpy`, `PIL`, `scipy` if any — inspect imports in U1 and avoid heavyweight additions if NumPy/OpenCV already suffice).

### Assumptions

- `aws login --remote` (already initiated in this session) provides AWS CLI credentials for running `scripts/import-v4-swipe.mjs` against the deployed `A11WildStudio` S3 bucket and DynamoDB table after PR2 merges and deploys via GitHub Actions OIDC.
- `public-swipe-file.html` / `full-data.json` in `/tmp/1000-winning-ads` remains on the VM (or can be re-cloned from `https://github.com/real-simple-labs/1000-winning-ads` if `/tmp` is cleared).

---

## Implementation Units

| U-ID | Title | Primary Files | Depends On |
|---|---|---|---|
| U1 | Port 6 missing Python pixel scripts + `product_lock`/`headline` upgrades | `services/pixels/*.py`, `services/pixels/handler.py`, `services/pixels/tests/` | — |
| U2 | Wire 6 new pixel tools into API PixelService and MCP registry | `services/api/src/pixels/service.ts`, `services/api/src/mcp/tools/pixels.ts`, `packages/shared/src/index.ts` | U1 |
| U3 | Port 100% of `a11-adgen` Engine v2 house rules and workflow prompts | `services/api/src/houserules.ts`, `services/api/src/mcp/prompts.ts`, `docs/decisions.md` | U2 |
| U4 | Port creative playbook, render checklist, taste/canon seeds, and specialist guides | `docs/creative-playbook.md`, `docs/render-checklist.md`, `docs/taste-seed.md`, `docs/canon-seed.json`, `docs/agents/*.md`, `docs/progress.md` | U3 |
| U5 | Verify, review, merge, deploy PR1, and run live AWS studio probes | `e2e/studio.e2e.test.ts`, `docs/progress.md` | U4 |
| U6 | Add isolated `V4_SWIPE` store, presigned URL service, and `v4_swipe_*` MCP tools | `packages/shared/src/index.ts`, `services/api/src/taste/v4-swipe.ts`, `services/api/src/mcp/tools/taste.ts` | U5 |
| U7 | Build idempotent 544-ad + logo AWS ingestion script (zero repo bloat) | `scripts/import-v4-swipe.mjs`, `package.json` | U6 |
| U8 | Add Engine v4 ("Winning-Format Adaptation") across batch/render/copy/rules/prompts | `packages/shared/src/index.ts`, `services/api/src/batch/*`, `services/api/src/ideas/checks.ts`, `services/api/src/houserules.ts`, `services/api/src/mcp/prompts.ts` | U6 |
| U9 | Update dashboard (`web/`) and E2E tests for Engine v4 + isolation proof | `web/src/routes/showcase.tsx`, `web/src/routes/board.tsx`, `e2e/studio.e2e.test.ts` | U8 |
| U10 | Verify, review, merge, deploy PR2, run live 544-ad AWS ingest, and verify probes | `docs/progress.md`, `docs/decisions.md` | U7, U9 |

### PR1: Golden Engine v2 100% Port

Waits on: none (starts immediately on branch `feat/golden-engine-v2-port`).

### U1. Port 6 missing Python pixel scripts and `product_lock`/`headline` upgrades

- **Goal:** Bring `services/pixels/` to 100% functional parity with `a11-adgen/scripts/` without regressing any `a11-wild` fixes (`PR #85`, `PR #86`, `PR #87`).
- **Requirements:** R1, R2, R3, KTD2, KTD3.
- **Files:**
  - Create: `services/pixels/lock_measure.py`, `services/pixels/print_patch.py`, `services/pixels/paper_clean.py`, `services/pixels/detail_merge.py`, `services/pixels/patch_merge.py`, `services/pixels/tone_match.py`
  - Modify: `services/pixels/product_lock.py`, `services/pixels/headline.py`, `services/pixels/handler.py`, `services/pixels/Dockerfile` (if needed to copy new scripts), `services/pixels/tests/`
- **Patterns:** Follow `services/pixels/exposure.py`, `services/pixels/shape_fix.py`, and `services/pixels/label_transfer.py` (ported in `PR #84`) for how `handler.py` invokes each module, downloads S3 inputs to `/tmp`, writes outputs to S3, and returns JSON result payloads.
- **Approach:** Copy and adapt the 6 missing scripts from `a11-adgen/scripts/`, verify every import is satisfied by `services/pixels/requirements.txt`, cherry-merge `a11-adgen`'s `product_lock.py` (`cutout_scene`, `hole_map`) and `headline.py` (`LOGO_BUSY`, `logo_check`, `logo_only`, APCA + pipe-break handling) while keeping `a11-wild`'s `shape_fix`, `pack_check`, and `minHead` fixes intact, and register all 6 actions in `handler.py`.
- **Test Scenarios:**
  - `lock_measure`: identical locked vs rendered geometry passes within tolerance; shifted/widened render fails with exact per-side drift percentages.
  - `print_patch`: restores sharp small print inside the target box while leaving surrounding lighting untouched.
  - `paper_clean`: removes grey halo/cloud from a matte pack face without flattening broad illumination.
  - `detail_merge`: preserves draft brightness/colour while transferring high-frequency detail from a high-res final (including `draft_only` mask support).
  - `patch_merge`: blends an edited region onto a base photo with feathering and alignment shift.
  - `tone_match`: matches colour tone inside the target hue range while preserving lighting structure.
  - `headline.py` + `product_lock.py`: verifies `LOGO_BUSY` busy-backdrop check, explicit `|` line-break preservation, and `cutout_scene` / `hole_map` execution, plus existing `shape_fix` two-tone and `pack_check` tabletop-bleed tests remain green.
- **Verification:** `python3 -m pytest services/pixels/tests` passes with 0 failures.

### U2. Wire 6 new pixel tools into API PixelService and MCP registry

- **Goal:** Expose `lock_measure`, `print_patch`, `paper_clean`, `detail_merge`, `patch_merge`, and `tone_match` as first-class async pixel jobs and MCP tools in `a11-wild`.
- **Requirements:** R1, KTD2.
- **Files:**
  - Modify: `packages/shared/src/index.ts`, `services/api/src/pixels/service.ts`, `services/api/src/mcp/tools/pixels.ts`, `services/api/src/pixels/runner.ts` (if job action union lives there)
- **Patterns:** Follow `photo_exposure`, `shape_fix`, and `label_transfer` in `services/api/src/mcp/tools/pixels.ts` and `services/api/src/pixels/service.ts`.
- **Approach:** Add the 6 new pixel action types to shared/service types, implement strict input validation (bounding box bounds `0..1`, valid batch image IDs, S3 key ownership checks so callers can only reference images belonging to the specified `batchId`), wire each method in `PixelService`, and register the 6 MCP tool definitions with concise descriptions and schemas.
- **Test Scenarios:**
  - Valid MCP tool call for each of the 6 tools enqueues a pixel job with validated S3 keys and returns a `jobId` pollable via `pixel_status`.
  - Cross-batch image ID or out-of-range box coordinates (`< 0`, `> 1`, `x0 >= x1`) are refused before invoking the pixel Lambda.
- **Verification:** `npm run check` passes (lint, typecheck, unit/API tests, CDK synth).

### U3. Port 100% of `a11-adgen` Engine v2 house rules and workflow prompts

- **Goal:** Give `a11-wild`'s `rules_get` and MCP prompts 100% of `a11-adgen`'s accumulated Engine v2 rules, defect lessons, and workflow guidance customized for AWS/MCP.
- **Requirements:** R4, R5, KTD1.
- **Files:**
  - Modify: `services/api/src/houserules.ts`, `services/api/src/mcp/prompts.ts`, `docs/decisions.md`
- **Patterns:** Follow existing section structure and `RULES_VERSION` format (`YYYY-MM-DD.N`) in `services/api/src/houserules.ts`.
- **Approach:** Diff `a11-adgen/worker/houserules.ts` and `a11-adgen/worker/prompts.ts` against `a11-wild`, port every missing Engine v2 rule (including Dr. Ora, Intact, B/SKIN, PopoMama, Zaccha, Cat & Fiddle lessons, `lock_measure`/`print_patch`/`paper_clean`/`detail_merge`/`patch_merge`/`tone_match` usage rules, food/prop rules, typography and contrast rules, and strict writer/critic/art-director separation), translate all Cloudflare/R2/D1/Exa/local-script references to `a11-wild`'s AWS/Parallel/MCP tool names, bump `RULES_VERSION`, and record the change in `docs/decisions.md`.
- **Test Scenarios:**
  - `rules_get` returns the new `RULES_VERSION` and includes all ported sections with zero stale Cloudflare/Exa/`a11adgen` references.
  - Creative MCP tools refuse calls passing an outdated `rulesVersion`.
  - `npm run check:public` passes with zero flagged strings.
- **Verification:** `npm run check` and `npm run check:public` pass.

### U4. Port creative playbook, render checklist, taste/canon seeds, and specialist guides

- **Goal:** Bring `a11-adgen`'s full creative reference library and specialist role guides into `a11-wild` alongside `docs/progress.md` so any agent operates at the golden bar with full continuity.
- **Requirements:** R5, R6.
- **Files:**
  - Create: `docs/creative-playbook.md`, `docs/render-checklist.md`, `docs/taste-seed.md`, `docs/canon-seed.json`, `docs/agents/writer.md`, `docs/agents/critic.md`, `docs/agents/art-director.md`, `docs/progress.md`
  - Modify: `AGENTS.md` (add `docs/progress.md` to Section 1 reading order if helpful so future agents always read it first)
- **Patterns:** Mirror `a11-adgen/docs/` and `a11-adgen/plugin/agents/`, adapted cleanly to `a11-wild` tool names and British spelling.
- **Approach:** Port each document with `a11-wild` tool names (`batch_get`, `ideas_save`, `skeleton_make`, `photo_finish`, `type_set`, `pack_check`, `lock_measure`, etc.), remove any Cloudflare/admin-token/private-URL specifics, and ensure `npm run check:public` stays completely clean.
- **Test Scenarios:**
  - `npm run check:public` passes on all newly added docs and JSON files.
  - `docs/canon-seed.json` parses as valid JSON.
- **Verification:** `npm run check` and `npm run check:public` pass.

### U5. Verify, review, merge, deploy PR1, and run live AWS studio probes

- **Goal:** Ship PR1 cleanly to `main`, verify AWS OIDC deploy, and prove the live studio and new pixel tools work end-to-end.
- **Requirements:** R12.
- **Files:**
  - Modify: `e2e/studio.e2e.test.ts` (verify new pixel tools + updated `RULES_VERSION` in E2E suite), `docs/progress.md`
- **Approach:** Run `npm run check`, `npm run bench:check`, `python3 -m pytest services/pixels/tests`, and `npm run test:e2e`; open PR1 against `hanlinC/a11-wild` with a "Security check" line per `AGENTS.md`; resolve every Devin Review finding until 0 new issues remain on the latest commit; squash-merge under the standing rule; wait for `.github/workflows/deploy.yml` to succeed; run live probes (`npm run probe`) and verify live `rules_get` + MCP tool listing on `a11-wild-310c`; update `docs/progress.md`.
- **Test Scenarios:**
  - Live `rules_get` returns PR1's bumped `RULES_VERSION`.
  - Live MCP `tools/list` exposes all 6 newly ported pixel tools.
  - Owner sign-in and studio probes pass (`docs/security-checklist.md`).
- **Verification:** All CI checks green, Devin Review 0 findings, GitHub Actions deploy green, live probe exit code 0.

---

### PR2: Isolated Engine v4 + 544-Ad AWS Swipe Library

Waits on: PR1 merged and deployed live to AWS (so PR2 branches cleanly from updated `main` and builds on the verified golden pixel kit and `RULES_VERSION`).

### U6. Add isolated `V4_SWIPE` store, presigned URL service, and `v4_swipe_*` MCP tools

- **Goal:** Create a completely isolated DynamoDB + S3 backing store and MCP tool surface for Engine v4's 544-ad swipe library so v1/v2/v3 never see v4 swipe items.
- **Requirements:** R7, R8, R11, KTD4.
- **Files:**
  - Modify: `packages/shared/src/index.ts`, `services/api/src/mcp/tools/taste.ts`, `services/api/src/wire.ts`
  - Create: `services/api/src/taste/v4-swipe.ts`
- **Patterns:** Follow `services/api/src/taste/swipe.ts` and `services/api/src/taste/references.ts` (short-lived presigned GET URLs from `Pictures` S3 bucket).
- **Approach:** Define `V4SwipeItem` and `V4FormatArchetype` types in `packages/shared/src/index.ts` (`id`, `brand`, `category`, `rank`, `launch`, `days`, `trend`, `hook`, `angle`, `copy`, `archetype`, `mediaKey`, `logoKey`, `mediaStatus`, `sourceMediaUrl`, `importedAt`). Implement `V4SwipeLibrary` using `pk = "V4_SWIPE"` and `sk = id`, supporting filtering by `category`, `archetype`, `query`, `minDays`, and `limit` (sorted by `days` desc then `rank` asc), plus `get(id)` returning presigned S3 GET URLs for `mediaKey` and `logoKey`. Register `v4_swipe_search` (marks `reads` for v4 batch) and `v4_swipe_get` in MCP tools. Leave `SwipeFile` (`pk = "SWIPE"`) and `swipe_search` completely untouched.
- **Test Scenarios:**
  - Inserting records into `V4_SWIPE` never causes `swipe_search` (reading `SWIPE`) to return them.
  - `v4_swipe_search` filters accurately by category, archetype, keyword, and `minDays`, excluding `mediaStatus: "unavailable"` unless explicitly requested.
  - `v4_swipe_get` returns short-lived presigned S3 URLs for stored `v4-swipe/` keys and refuses missing IDs cleanly.
- **Verification:** `npm run check` passes.

### U7. Build idempotent 544-ad + logo AWS ingestion script (zero repo bloat)

- **Goal:** Mirror all 544 static ads, brand logos, and linked image assets from `1000-winning-ads` directly into our AWS S3 `Pictures` bucket and DynamoDB `V4_SWIPE` partition without storing any third-party assets in git.
- **Requirements:** R7, R12, KTD5.
- **Files:**
  - Create: `scripts/import-v4-swipe.mjs`
  - Modify: `package.json` (add `swipe:import-v4` script)
- **Patterns:** Follow `scripts/invite.mjs` / `scripts/probe.mjs` for resolving AWS stack outputs (`A11WildStudio`) via AWS SDK without hardcoding bucket names, table names, or account IDs.
- **Approach:** Read `full-data.json` from `--source` (default `/tmp/1000-winning-ads/full-data.json`), filter to `type === "image"` (544 items), deterministically classify `archetype`, download each ad `media` image and unique `_brand_logo` with bounded concurrency (e.g., 10), retries, magic-byte validation (JPEG/PNG/WebP), and fallback extraction from `public-swipe-file.html` if any CDN URL has expired. Upload to S3 (`v4-swipe/ads/<id>.<ext>`, `v4-swipe/logos/<brand-slug>.<ext>`) skipping existing keys unless `--force`, and BatchWrite items to DynamoDB `pk = "V4_SWIPE"`. Print a clean summary (total static ads, images uploaded, logos uploaded, unavailable count) with zero secrets/URLs logged into git.
- **Test Scenarios:**
  - `--dry-run` against `/tmp/1000-winning-ads/full-data.json` selects exactly 544 static image ads (0 video ads) and assigns a valid `V4FormatArchetype` to all 544.
  - Re-running the script is idempotent (re-uses deterministic IDs and skips already-uploaded S3 objects).
  - `npm run check:public` passes (no hardcoded AWS resource names or third-party assets in repo).
- **Verification:** `node scripts/import-v4-swipe.mjs --dry-run` exits 0 with `544` static ads; `npm run check:public` passes.

### U8. Add Engine v4 ("Winning-Format Adaptation") across batch/render/copy/rules/prompts

- **Goal:** Implement Engine v4 end-to-end across API, MCP, house rules, and workflow prompts with full owner guardrails and Python pixel kit support.
- **Requirements:** R9, R10, R11, KTD6.
- **Files:**
  - Modify: `packages/shared/src/index.ts`, `services/api/src/batch/state.ts`, `services/api/src/ideas/checks.ts`, `services/api/src/mcp/tools/batch.ts`, `services/api/src/render/service.ts`, `services/api/src/render/prompt-guard.ts`, `services/api/src/pixels/service.ts`, `services/api/src/houserules.ts`, `services/api/src/mcp/prompts.ts`, `docs/decisions.md`
- **Patterns:** Extend `BATCH_KINDS` (`["v1", "v2", "v3", "v4"]`) and `hasWords(kind)` (`kind === "v2" || kind === "v3" || kind === "v4"`), mirroring how `v2` was added in `docs/plans/2026-11-22-0700-feat-v2-headline-ads-plan.md`.
- **Approach:** Allow `batch_create(kind: "v4")`; require `v4_swipe_search` read before `ideas_save` on v4 batches; accept optional/required `swipeRefId` and `formatArchetype` on v4 ideas while enforcing all v2 truthfulness/fact-number/packshot checks; enforce hero packshot gate (`skeleton_make`) and `minHead: 0.06` typography floor on v4; add dedicated `ENGINE_V4` rules section in `houserules.ts` (bump `RULES_VERSION`) and a dedicated `WINNING_FORMAT_ADAPTATION` MCP prompt explaining how to study the S3-hosted swipe reference visually, extract structure only (never copy brand copy/claims/assets), and finish with the Python pixel kit.
- **Test Scenarios:**
  - `batch_create(kind: "v4")` succeeds; `ideas_save` on v4 refuses until `v4_swipe_search` has been read and refuses any unproven number or missing `swipeRefId`.
  - `render_submit`, `photo_finish`, `type_set`, `pack_check`, and `lock_measure` work on a v4 batch and enforce the same owner pick gate (`waiting_pick`) and spend cap.
  - Existing v1, v2, and v3 tests pass completely unchanged.
- **Verification:** `npm run check` passes.

### U9. Update dashboard (`web/`) and E2E tests for Engine v4 + isolation proof

- **Goal:** Ensure the React dashboard renders Engine v4 batches cleanly and E2E tests prove full Engine v4 functionality and v1/v2/v3 isolation.
- **Requirements:** R9, R11, R12.
- **Files:**
  - Modify: `web/src/routes/showcase.tsx`, `web/src/routes/board.tsx` (and any other `BatchKind` exhaustive switch surfaced by TypeScript), `e2e/studio.e2e.test.ts`
- **Patterns:** Follow existing `BATCH_KINDS` handling in `web/src/routes/showcase.tsx` and E2E workflow tests in `e2e/studio.e2e.test.ts`.
- **Approach:** Update any `BatchKind` label maps or selectors in `web/` to display `v4` ("Winning Format" / `v4`), keep Fluid UI components untouched, and add an E2E test in `e2e/studio.e2e.test.ts` exercising a full v4 batch (`batch_create("v4")` -> `v4_swipe_search` -> `v4_swipe_get` -> `ideas_save` -> critic -> copy -> draft/pixel -> `waiting_pick`) alongside asserting `swipe_search` on a v2 batch returns 0 `V4_SWIPE` records.
- **Test Scenarios:**
  - `web` TypeScript build succeeds with `"v4"` in `BATCH_KINDS`.
  - E2E test verifies AE2 (strict isolation) and AE3 (v4 truthfulness + owner gate).
- **Verification:** `npm run check` and `npm run test:e2e` pass.

### U10. Verify, review, merge, deploy PR2, run live 544-ad AWS ingest, and verify probes

- **Goal:** Ship PR2 to `main`, deploy to AWS, mirror all 544 static ads + logos into live AWS S3/DynamoDB, and prove live v4 swipe search + presigned image access.
- **Requirements:** R7, R8, R12.
- **Files:**
  - Modify: `docs/progress.md`, `docs/decisions.md`
- **Approach:** Run `npm run check`, `npm run bench:check`, and `npm run test:e2e`; open PR2 with "Security check" line; resolve every Devin Review finding until 0 new issues remain; squash-merge under the standing rule; wait for `.github/workflows/deploy.yml`; run `npm run swipe:import-v4 -- --source /tmp/1000-winning-ads/full-data.json` using the authenticated AWS CLI session; verify live `v4_swipe_search` + `v4_swipe_get` returns S3-hosted presigned images and live `swipe_search` returns 0 v4 records; update `docs/progress.md` with final counts and deployed commit SHAs.
- **Test Scenarios:**
  - Live `v4_swipe_search` returns imported static ads with `days` and `archetype`; `v4_swipe_get` presigned URL returns HTTP 200 image bytes from our S3 bucket.
  - Live `swipe_search` on a v2 batch returns zero `1000-winning-ads` records.
  - Live probes (`npm run probe`) and owner sign-in pass.
- **Verification:** All CI checks green, Devin Review 0 findings, AWS deploy green, ingestion summary verified, live probes exit 0.

---

## Verification Contract

| Gate | Command | Applies To | Pass Signal |
|---|---|---|---|
| Full repo check (lint, typecheck, unit/API tests, web build, CDK synth, public-repo check) | `npm run check` | PR1, PR2 | Exit 0 |
| Public repository security scan | `npm run check:public` | PR1, PR2 | Exit 0 (zero secrets, URLs, or third-party media in git) |
| Python pixel test suite | `python3 -m pytest services/pixels/tests` | PR1, PR2 | Exit 0, all ported + existing tests pass |
| Benchmark regression gate | `npm run bench:check` | PR1, PR2 | Exit 0 within `benchmarks/baseline.json` thresholds |
| End-to-end studio workflow tests | `npm run test:e2e` | PR1, PR2 | Exit 0, including v4 lifecycle + isolation proof in PR2 |
| Live post-deploy studio probe | `npm run probe -- <public-origin>` | Post-deploy PR1 & PR2 | Exit 0, plus owner sign-in and MCP `rules_get` / tool verification |
| Security gate | `docs/security-checklist.md` | PR1, PR2 | All applicable checklist rows verified and noted in PR body |

---

## Definition of Done

- **Global criteria:**
  - Both PR1 and PR2 pass every row of the Verification Contract and Devin Review with 0 unresolved findings on the latest commit.
  - Both PRs are squash-merged to `main`, deployed cleanly to AWS via `.github/workflows/deploy.yml`, and verified with live probes.
  - All 544 static ads and available brand logos from `1000-winning-ads` are mirrored in AWS S3 (`v4-swipe/`) and DynamoDB (`V4_SWIPE`) with 0 third-party assets committed to git.
  - `docs/decisions.md` records both `RULES_VERSION` updates and the Engine v4 architecture decision; `docs/progress.md` accurately reflects completed work and exact resume state for paused live outreach batches (`00027`, `00025`, `00021`).
  - Cleanup: no dead-end scripts, temporary files, debug logs, or unused code remain in the repository diff before merge.
- **Per-unit criteria:** Every unit U1–U10 satisfies its listed Requirements, Test Scenarios, and Verification command before marking complete in `docs/progress.md`.
