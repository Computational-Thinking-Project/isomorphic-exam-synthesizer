# EXT-02 — Reuse and shuffle: plan and handoff (M2)

- Assignment source: `Ke-hoach-phan-cong-EXT-v3.1-final.md` (EXT v3.1, 25/11/2026), sections 1, 3 (EXT-02), 4 and acceptance rows A03–A08, A11, A12, A20. Repository link TBD (the file is not in the repo yet).
- Owner: Tam (`@AI-WFox`). Reviewers: `@nhatquynh1107` (DB/ACL, EXT-04 boundary) and `@johannguyen015` (Review boundary), requested on this PR.
- Repo / branch: `isomorphic-exam-synthesizer`, `feat/ext-02-reuse-shuffle` → `dev`. Draft PR: this PR.
- Base checked: `dev@b292443` (after #109).
- Batch deadline: results report Tuesday evening 01/12/2026. ETA for this task: 30–40 h of direct work (confirmed by owner on 26/11), coding 27/11–01/12; integration time with EXT-04/EXT-01 is extra and depends on I-EXT-01 / I-EXT-02 dates.
- Status: **plan only (proposed)**. No product code in this PR yet. Statements about current code are static inspection of `dev@b292443`.

## 1. What this task must deliver

Behaviour (from EXT v3.1, EXT-02):

1. **Generation mode.** Stage 2 lets the teacher choose `ai_generation` (similar exams) or `shuffle_only` after source verification. `generation_mode` is stored in the request and saved config; old configs/jobs without the field mean `ai_generation`.
2. **Frozen at claim.** The job snapshot freezes mode, source/revision, number of versions and per-slot policy. Resume/retry use only the snapshot.
3. **Shuffle-only = zero AI.** Every slot is a verified copy of the source, even when the Blueprint allows AI. DB claim, worker, persistence and ledger guarantee no AI call and no quota reservation. Mode is never inferred from empty variation modes.
4. **Backend-verified review for shuffle-only.** Backend checks versions, slots, questions, keys, provenance and state before confirming the copies, moving to `reviewed` and allowing shuffle. AI mode still requires per-question Accept (including clone/fallback slots). The client never sets `approved`.
5. **1–20 questions** checked on the canonical revision before a job is claimed, for new import, clone and reuse; reject before job/quota/AI. Preview/Export also check old data.
6. **Shuffle preferences.** Stage 2 saves `shuffle_questions` / `shuffle_options`; in `reviewed`, before the permutation is persisted, Preview can confirm/change both. Both off keeps order; identical versions allowed with a UI warning. After persisting, flags are locked and shown; a lost response is recovered by reading saved data. Preview/matrix/export use post-shuffle data only.
7. **Reuse from Bank.** `POST /exam-bank/{bank_item_id}/reuse` with `source_type` (`original` / `version`), `source_version_id` (required for `version`), `generation_mode`, `Idempotency-Key`. Checks owner, version belongs to the bank item, source round approved. Returns session ID, real status and next step. Canonical source: original = immutable source of the first round (reuse Blueprint if content and mode match); approved version = post-shuffle projection (question order, options, key, solution) as a new source ID, old seed not applied. Same user/key/payload returns the same session; different payload returns 409. Failure before success rolls back.
8. **Compatibility.** `POST /sessions` and `POST /sessions/{id}/clone` keep payload, response and Dashboard semantics (including clone `new_title`); both create independent drafts and never inherit job token, quota, export history or locks.
9. **Metadata consumer check.** `exam_sessions.subject` / `grade` keep the current contract (`Toán`, `12` default); EXT-02 checks how Stage 2 consumes them and, if they affect AI, shows the effective values for confirmation. Operational parameters never fill null metadata.
10. **Bank entry points.** The reuse endpoint serves both Bank actions requested by the team: "Reuse (shuffle and export)" = `generation_mode='shuffle_only'`, skipping generation and going straight to the shuffle options; "Clone to generate similar" = `generation_mode='ai_generation'`. The Bank buttons themselves (including a Shuffle button next to Clone) are Hung's UI (EXT-04); EXT-02 provides the API and next-step contract.

Findings covered by this task: F-002, F-017 (A03), F-008 (A05, A06), F-009 (A04). F-018 (receipt read, Quynh/Hung) and F-019 (Review baseline, Duy) are not EXT-02 items but must be decided in M2.

Reuse-before-create rule (team agreement): every step below first reuses an existing route/RPC/migration helper (listed under "Already in dev"); anything new is checked for duplicates against open PRs (#111, #110) and announced in this PR's conversation before it is created.

Out of scope: Bank/Finalize/codes/receipts (EXT-04), Export/OMR (EXT-03), Review actions (EXT-01), web grading, merging export rounds.

Already in `dev@b292443` (checked by reading code):
- 1–20 source check at config save: `backend/app/services/generation/config_service.py` (`validate_generation_config`, line ~114).
- `n_versions` 1–4 and `ordering_preferences` in `backend/app/models/generation_config.py`.
- Preferences update in `reviewed`: `PATCH /sessions/{id}/ordering-preferences` → RPC `update_generation_ordering_preferences` (`backend/app/api/routes/sessions.py:299`).
- Per-question policy and clone detection: migration `026` (`_generation_question_policy`, `_generation_is_clone`, `_generation_claim_010` with `mapping_version='1.1'` and `snapshot_payload.question_policies`).
- Clone route `POST /sessions/{id}/clone` (`sessions.py:426`).
- No `generation_mode`, no `shuffle_only`, no Bank reuse endpoint yet.

## 2. Files and order of work (from Friday 27/11)

| Step / files | Change | Output | Needs first | How to check |
|---|---|---|---|---|
| 1. Migration `0NN_generation_mode.sql` (number agreed in Q05) | `generation_configs.generation_mode text NOT NULL DEFAULT 'ai_generation' CHECK (IN ('ai_generation','shuffle_only'))`; same frozen column on `generation_job_snapshots` (nullable for history, no backfill rewrite). New claims write `mapping_version='1.2'` + `generation_mode` + per-slot `question_policies` (all `ORIGINAL_CLONE` in shuffle-only). Helper `public._generation_job_mode(job)` returns `ai_generation` for `mapping_version IN ('1.0','1.1')`, the frozen value for `'1.2'`, and raises `ERR_CONFIG_CONFLICT` for null/unknown. `_generation_is_clone` extended for 1.2. Retry compares frozen mode with config. | Mode frozen at claim; legacy rule checkable | Q05 numbering | PG tests: legacy 1.0/1.1 jobs → `ai_generation`; 1.2 null/unknown → conflict; retry with changed mode → conflict |
| 2. Claim / worker / persistence (`job_repository.py`, `service.py`, `ai_batch_adapter.py`, clone path in 016/024/026) | Shuffle-only: every slot goes through `persist_generation_clone`; no AI reservation, no `gemini_call_count` change; DB rejects AI results for shuffle-only jobs | Zero AI / zero quota guaranteed in DB, not only in Python | Step 1 | A03: AI-capable Blueprint in shuffle-only → 0 AI calls, quota unchanged, also after interrupted resume |
| 3. Backend review for shuffle-only (new RPC `confirm_shuffle_only_copies`, Review/progress readers) | Verify versions/slots/keys/provenance, then move to `reviewed`; AI mode unchanged | Server-side `reviewed` without client `approved` | I-EXT-01 (readiness contract) | A03 + Review regression |
| 4. API + models (`generation_config.py`, `routes/generation_config.py`, `config_service.py`) | `generation_mode` in request/response (default `ai_generation`), 1–20 check also on clone/reuse before claim | Stage 2 contract | Step 1 | API tests, 0/21 rejected before claim |
| 5. Stage 2 UI (`Stage2ConfigPage.jsx`) | Mode choice after verification, effective values shown, warning for identical versions when both shuffle flags are off | Teacher can pick mode | Step 4 | Component tests + native check |
| 6. Shuffle preferences / lock (existing RPC + Preview hook) | Keep current RPC; return locked flags after persist; recovery read on lost response | Preferences contract for Preview (Hung) | I-EXT-02 for post-shuffle naming | A04 (4 combinations, reload before/after persist) |
| 7. Reuse endpoint (`routes/` new `exam_bank_reuse.py`, RPC `reuse_bank_item`) | Owner/version checks, canonical source creation (original vs approved version projection), idempotency table or reuse of existing receipt pattern, rollback on failure | Reuse returns session ID + next step | I-EXT-02 (bank item / version ID shape from Quynh) | A05, A06, A07 |
| 8. Create/clone compatibility | No contract change; add 1–20 and mode default | Old callers unaffected | — | A06 |

## 3. Inputs and questions — answered on this Draft PR

| ID | Provider → receiver | Needed for | Need-by / ETA | Status |
|---|---|---|---|---|
| I-EXT-01 | Duy → Tam | Readiness and accept/revert contract (step 3) | Contract 26/11 per #111; ETA TBD | Requested; reading #111 plan v1.2 |
| I-EXT-02 | Quynh → Tam | Bank item / version IDs, source/target rules, metadata null, receipts (step 7) | Before step 7; ETA TBD | Requested |
| I-EXT-03 | **Tam → Quynh, Dat** | Canonical source rules, reopen state, post-shuffle projection with keys/solutions | Decision 26–27/11 | Contract proposed in §4 below; fixture v1 accepted for planning by EXT-04 at 88eb197; v2 (26/11) adds version/source identity, new source, reopen cases and a label-changing solution: `docs/tasks/fixtures/I-EXT-03.json` |
| Q04 (#111) | Duy ↔ Tam | Mode guard in Review | 26/11 | Answered on #111 (see link in PR conversation) |

Integration order from EXT v3.1: EXT-01/02 → EXT-04 → EXT-03. Schedule risk: steps 1–3 and 7 are the critical path; step 7 depends on I-EXT-02. Overlap risk: Draft PR #110 (Dat) also changes `backend/app/services/generation/service.py` and `test_per_question_policy.py`; step 2 will rebase on it or agree the split with Dat before editing the same functions. If I-EXT-02 is late, steps 1–6 are delivered and accepted independently and step 7 is reported as pending.

## 4. I-EXT-03 contract (proposed)

- **Frozen mode:** `generation_job_snapshots.generation_mode` and `snapshot_payload.generation_mode`, `mapping_version='1.2'`. Legacy = `mapping_version IN ('1.0','1.1')` → `ai_generation`. Read through `public._generation_job_mode(job)` only; never through live `generation_configs`.
- **Per-slot policy:** `snapshot_payload.question_policies[source_question_id] = {canonical_dimensions, result_kind}`; shuffle-only → every slot `ORIGINAL_CLONE`, `canonical_dimensions=[]`.
- **Reopen state:** reuse creates a new draft session at the first step whose evidence is missing (confirm source / analysis / Stage 2); never reopens the source session.
- **Post-shuffle projection:** read from persisted permutation (question order, option order, display key, solution) per `version_id`; the canonical key is unchanged. Fixture: `docs/tasks/fixtures/I-EXT-03.json` (synthetic, for contract agreement only): one AI slot, one clone slot with missing solution, one shuffled version in both modes, and reuse request/response examples (idempotent retry, 409, 21-question rejection).
- **Python reader:** `mode_mapper.job_generation_mode` and `mode_mapper.slot_result_kind` mirror 028 (parity-tested); consumers import them instead of re-implementing the rules.

## 5. Self-check plan

- Real PostgreSQL in Docker (`.\scripts\dev.ps1 test`) for claim/retry/mode/quota/rollback; backend `pytest backend/tests`, `ruff`, `mypy`; frontend `npm test`, `npm run lint`, `npm run build`.
- A03, A04, A05, A06 led by Tam; A07, A08, A11, A12, A20 jointly with Quynh/Hung.
- Not verifiable here: live Gemini (shuffle-only must need none), OMR (EXT-03).

## 6. Handoff — to fill with real results

Phase 1 (26/11, author self-check, not reviewed or accepted). Base `dev@b292443`.

- **Done (code):** migration `backend/migrations/028_generation_mode.sql`; `generation_mode` in `GenerationConfigRequest` / saved config / claim receipt; job repository reads the mode from the frozen snapshot (`frozen_generation_mode`, `mode_question_policy`); Stage 2 mode choice "Sinh đề tương tự" / "Chỉ xáo trộn"; [DEC-EXT02-001](../change_log.md) (proposed).
- **Checked (local, Windows, PostgreSQL 15 in Docker, no live Gemini/Supabase):**
  - `backend/tests/migrations/test_generation_mode_pg.py` (real PostgreSQL): legacy 1.0/1.1 → `ai_generation` without rewriting history; 1.2 null/unknown/inconsistent → `ERR_CONFIG_CONFLICT`; shuffle-only with an AI-capable Blueprint → every slot `ORIGINAL_CLONE`, `reserve_generation_quota` and AI results rejected, quota 0, also after an interrupted retry; changed mode on retry → conflict; 1 and 20 questions accepted, 0 and 21 rejected before claim (no job, no quota); old payload without the mode works; single `save_generation_config` signature with unchanged grants; replay of 028 is idempotent; preferences locked once versions are finalized; the real job runner on shuffle-only makes 0 AI calls and 0 reservations and the result goes through review accept, shuffle and export.
  - Python unit/API tests for the model, config repository, frozen-mode reader and route; Stage 2 card and service tests.
- **Shuffle flags (D):** no new fields. `ordering_preferences.shuffle_questions` / `shuffle_options` (019) are the EXT v3.1 flags; `PATCH /sessions/{id}/ordering-preferences` already allows changes only in `reviewed` and is locked once `finalize_persist_shuffle` marks versions finalized; "both off keeps order" is covered by the existing shuffler tests.
- **Design notes:**
  - Claim also counts 1-20 source questions on the legacy pre-confirmation path; before 028 that path accepted 0 sources.
  - The identical-versions warning is shown only in shuffle-only mode with N > 1 and both flags off; in AI mode the versions differ anyway.
  - Stage 2 has no shuffle checkboxes (Issue #94); the flags are still edited at Preview before the permutation is persisted.
  - Migration number `028` is tentative until Q05 on #111; the EXT-01 Review guard must come after it.
- **Step 3 (28/11, after I-EXT-01 at 8fb21e6):** migration `028b_ext02_shuffle_only_confirm.sql` (number tentative; order 028 -> 028b -> 029 -> 029b).
  - `public.confirm_shuffle_only_copies(p_session_id)` (owner or service_role) runs under the session lock. It requires a 1.2 `shuffle_only` job, status `generated` (or `reviewed` for replay), no active Review operation, every version x slot current, and each slot one `ORIGINAL_CLONE` row of `_generation_committed` with a 64-hex fingerprint (content/options/key/solution equal to the frozen source, placeholder kept). It then marks the candidates `approved` and lets `_review_recalculate` set `reviewed` with `progress.ready = true`. Idempotent (`replayed`); any failure raises (`ERR_MODE_NOT_SHUFFLE_ONLY`, `ERR_SHUFFLE_ONLY_NOT_READY`, `REVIEW_BUSY`, `REVIEW_LOCKED`) and changes nothing.
  - The worker calls it right after a shuffle-only job finishes `generated`. If it fails, the session stays `generated`, and the owner retries with `POST /api/sessions/{id}/shuffle-only/confirm` (in `routes/generation_config.py`, not `sessions.py`).
  - Manual Accept: `review_accept_question` is wrapped in 028b like the 029b Revert guard. A new Accept on a shuffle-only job raises `ERR_MODE_SHUFFLE_ONLY`; a stored receipt still replays. 029/029b do not redefine Accept, so Duy's files are unchanged.
  - Evidence gap from I-EXT-01: a question policy must bind to exactly one frozen confirmed source in both modes (`_generation_is_clone` in 028, `mode_mapper.slot_result_kind`).
  - Audit: an owner-triggered confirmation (recovery route) writes one `review_logs` `ACCEPT` row per copy with the verified owner and reason `SHUFFLE_ONLY_CONFIRM`. The worker path writes none: `ck_review_logs_actor_required` forbids a NULL actor and the schema has no system-actor marker. Proposal for EXT-01: add an explicit system-actor marker if Review wants worker rows too.
- **Step 7 core (28/11, no EXT-04 tables yet):** migration `028c_ext02_reuse_source.sql` (tentative) adds `public.reuse_session_source(source_session_id, source_type, source_version_id, generation_mode, idempotency_key)` (authenticated owner only) and private table `ext02_reuse_receipts`.
  - It creates a new draft session (title/subject/grade inherited) whose source questions come from the frozen confirmed source (`original`) or from the stored post-shuffle projection of one finalized version (`version`: display order, options, display key, solution; old seed not applied; the solution placeholder becomes NULL).
  - It enforces 1-20 questions and returns `next_step = confirm_source` (the new source is confirmed through the normal pipeline).
  - Same user + key + payload replays the same session; a different payload raises `ERR_IDEMPOTENCY_CONFLICT`; any failure rolls back.
  - Python: `services/generation/reuse_repository.py` validates the request and receipt and maps errors.
  - Bank lookup, capacity check and HTTP route: see the 29/11 Bank wiring entry below.
- Review retry button (28/11, Q-T01 on #111 agreed with EXT-01):
  - `frontend/src/features/stage3-review/ShuffleOnlyConfirmRetry.jsx` shows "Đã tạo đủ bản sao. Phiên chưa hoàn tất xác nhận." with "Thử xác nhận lại" only for a `shuffle_only` session in `generated` with a copy of every source in every version. The snapshot is owner-only, so this also means the owner.
  - It calls `POST /api/sessions/{id}/shuffle-only/confirm` (`stage2Service.confirmShuffleOnlyCopies`), then re-reads the session; on `reviewed` with `progress.ready` it opens Preview, otherwise it shows the backend reason. It is disabled while in flight.
  - The mode comes from the review snapshot (`generation_mode`, EXT-01 029b) or, before that lands, from the saved Stage 2 config.
  - Integration point: one import and one render line in `Stage3ReviewPage.jsx`, right after `<Stage3ReviewNotifications ... />`, which exists at both `dev` and #111 head 307b649. Whichever of #111/#112 merges second resolves a trivial conflict.
- Dev merge (29/11): `dev@b19eb0c` with EXT-01 #111 merged into this branch; the chain 028 -> 028b -> 028c -> 029 -> 029b now exists on one head and the EXT-02 PG suites run on all of it (including Accept, Reject and Revert blocked on shuffle-only 1.2 slots). The retry button mount stays one line after `<Stage3ReviewNotifications ... />`. F03 (Quynh): `adaptReviewSnapshot` keeps `generation_mode`; the session detail API is read only when the snapshot lacks it, with adapter-level regression tests.
- I-EXT-03 v3 (28/11): `new_source` stores a missing solution as `null`, matching the reuse core; source confirmation renders the placeholder again (migration 024).
- **A03 local rehearsal (28/11, not the agreed integration head):** EXT-02 `749c5b9` merged locally with EXT-01 `8fb21e6` (only a `change_log.md` conflict), chain 028 -> 028b -> 029 -> 029b.
  - EXT-01 PG suites: 36 passed.
  - EXT-02 suites plus A03 checks: 63 passed. These cover the worker auto-confirm to `reviewed`, Reject/Revert/Accept blocked with `ERR_MODE_SHUFFLE_ONLY`, an AI-mode clone slot with Reject `ERR_SLOT_POLICY_CLONE_ONLY` and Accept/Revert allowed, 0/21 vs 1/20 sources, and resume.
  - One expected difference: the 028-only worker test that uses manual Accept is superseded by auto-confirm once 028b is applied. One 028b-before/after test was deselected.
- **Bank wiring (29/11, Q05 request on #114):** wired against the EXT-04 rehearsal fixture at `d70e6ff`; it activates by itself when the EXT-04 migration is applied, in either rollout order.
  - Capacity: `public._ext02_bank_capacity` (in `028`) is a no-op until `public._bank_capacity_check(uuid,integer)` exists and when there is no owner JWT. Callers: `save_generation_config` (requested version count), claim and retry (before job change, quota or AI call) and the legacy claim path. Reuse does not check capacity (decision 2 on #114, 30/11). `ERR_BANK_CAPACITY_EXCEEDED` is HTTP 409.
  - Reuse: `reuse_session_source(..., p_bank_item_id uuid DEFAULT NULL)`; `original` = the item's first session (an MVP round without a job snapshot uses its own intact `source_questions`), `version` = one of its coded versions. A reuse of a banked round (by item or by session) writes `exam_bank_drafts` with the item's metadata and `save_action` NULL. Errors: `ERR_BANK_UNAVAILABLE` 503 (tables absent), `ERR_BANK_ITEM_NOT_FOUND` 404.
  - Route: `POST /api/exam-bank/{bank_item_id}/reuse` (201 new, 200 replay), body and `Idempotency-Key` as in I-EXT-03.
  - Evidence: `backend/tests/migrations/test_reuse_bank_pg.py` (with and without the EXT-04 SQL; it reads the SQL from the checkout or from commit `d70e6ff` and skips otherwise), `backend/tests/api/test_ext02_bank_reuse_api.py`. The legacy pre-confirmation claim path guard has no PG case.
  - The three open questions were decided by EXT-04 on 30/11 ([#114](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7259420921)) and are implemented in `028c`: MVP `original` fallback with an integrity check, no capacity block at reuse, `next_step` from the draft's own evidence (`confirm_source` / `stage2_config`). The I-EXT-03 fixture is unchanged: its example already says the draft opens at the first step whose evidence is missing.
- **Target DB and forward migration (30/11):** Duy applied `028 -> 028b -> 028c -> 029 -> 029b` to the target Supabase with #112 at `5c3cf44` ([#114](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7266800271)). `028`, `028b` and `028c` stay byte-identical to that commit (`test_ext02_applied_history.py`). New `029c_ext02_confirm_reuse_followup.sql` (tentative number; apply after `029b`, order with EXT-04 still to be fixed by Quynh) carries the 30/11 Reuse decisions and F01/F02 for `confirm_shuffle_only_copies`. `test_ext02_followup_pg.py` covers F01 (6 malformed sources, no session/candidate/audit change), F02 (owner and worker replays keep `updated_at`, candidates and logs) and the upgrade path (applied files, 029, 029b, 029c twice) giving the same function bodies, ACLs and `SECURITY DEFINER` as the current chain.
- **Review F05/F06 (30/11):** the target DB applied `029c` as well ([#114](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7270506206)), so `028..029c` stay byte-identical to the applied commits (`test_ext02_applied_history.py`: `5c3cf44`, `34604c5`, `a11b9de`). New `029d_ext02_reuse_legacy_guard.sql` (tentative; apply after `029c`) limits the MVP `original` fallback to legacy Bank rounds (F05). `ShuffleOnlyConfirmRetry` only applies a confirm response while the owner is still on the session that sent it (F06). EXT-04 plans `030`/`031` after `029c`; `029d` does not depend on them.
- **Dev merge (30/11):** `dev@34604c5` with #110 merged in. #110 batches versions per source question in `GenerationService`; shuffle-only jobs use the clone-only plan and never reach it, and in AI mode clone sources stay out of the batch (unit test in `test_generation_mode.py`).
- **Not done yet:** check against the real EXT-04 migration and applied ledger, A03 on the agreed integration head.
- I-EXT-03 v2 delivered on 26/11 after EXT-04 feedback; Integrated: not yet (needs the real DB projection after step 7).
- **Accepted:** none yet.
- **Pending:** Q05 numbering (028, 028b, 028c), A03 end to end with EXT-01, EXT-04 migration on an integration head, reviewer check of this head.
