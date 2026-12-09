# SQE — Validation and handoff

## Status and environment

- Phase: C06 integration/regression verification & C07 documentation/handoff on PR #154.
- Base: `735150886ca018984deeb0870947b44b99873eb7` (`dev`).
- Branch: `feat/sqe-source-question-editing`, PR target `dev`.
- Committed implementation head at verification: `e18862af` (`C05` `feat(ingestion): integrate source editing and write recovery`), plus local uncommitted/new C06/C07 deliverables under test:
  - `backend/migrations/039_update_source_question_rpc.sql` (warning-only legacy-array option preservation fix)
  - `backend/tests/migrations/test_source_question_editing_pg.py`
  - `backend/tests/migrations/test_source_question_editing_flow_pg.py`
  - C07 documentation updates (`docs/api/ingestion-endpoints.md`, `docs/api/source-confirm-handoff.md`, `docs/tasks/SOURCE_QUESTION_EDITING_VALIDATION.md`, `docs/tasks/SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md`, `docs/change_log.md`)
- Untracked manual browser fixture (retained local, not executed in headless browser): `scripts/fixtures/sqe-browser.html`.
- Environment: Windows (`Python 3.14.8`, `Node v24.16.0` / `npm 11.13.0`, Docker CLI `29.9.3` with daemon pipe `npipe:////./pipe/docker_engine` returning `permission denied` / `config.json: Access is denied`).
- [Implementation plan V3, C01 inventory and C02–C07 status](SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md).
- Exact C07 commit SHA is in PR metadata; this report does not embed its own SHA.
- Status vocabulary: `PASS` / `FAIL` / `SKIP` / `NOT_RUN` / `BLOCKED`. `SKIP`, `NOT_RUN`, and `BLOCKED` are never reported as `PASS`.

## C01 checks

| Check | Status | Evidence / limit |
|---|---|---|
| Base/clean checkout | PASS | `git status --short`, `git rev-parse HEAD`, `git ls-remote origin refs/heads/dev`; initial tree clean; base matches supplied V3 |
| Workflow and M2/M3 | PASS | Read AGENTS, CONTRIBUTING, WORKFLOW and TEMPLATES; workflow/template docs commit `7b7387f4` |
| V3 preservation | PASS | Python text-prefix comparison and SHA-256 match; original V3 unchanged, C01 evidence appended separately |
| Caller/ACL inventory | PASS | Static source-write/RPC searches and inspected definitions; see C01 inventory in plan; not deployed effective ACL proof |
| PR #150 allocation | PASS | GitHub head `c247273c`; patch contains migration 038; dev through 037; propose 039 |
| Document links/Markdown/diff | PASS | Python verified 21 local links, balanced code fences and existing named test paths; `git diff --check` passed; no production tests implied |
| Documentation-only file boundary | PASS | Working changes restricted to the plan, validation report and change log; repeat staged check before commit |
| Commit/push/Draft PR | NOT_RUN at report preparation | Final Git/GitHub metadata and PR handoff are authoritative for subsequent publication |

## Independent implementation review (C07 Gate 2)

Conducted across 4 cold-start shards reviewing `cada2c03..e18862af` plus uncommitted `039_update_source_question_rpc.sql`, `test_source_question_editing_pg.py`, `test_source_question_editing_flow_pg.py`, `docs/api/ingestion-endpoints.md`, `docs/api/source-confirm-handoff.md`, and `scripts/fixtures/sqe-browser.html`:

| Shard | Scope | Verdict | Findings & resolution |
|---|---|---|---|
| DB & Migration | `039_update_source_question_rpc.sql`, PG tests, `002`/`006`/`009`/`011`/`013`/`029d`/`030`/`031`/`032` & PR #150 `038` | **PASS** | 0 high-impact defects. Verified parent-first lock ordering (`exam_sessions FOR UPDATE` then `source_questions FOR UPDATE`), `service_role` + `p_actor_id` check, table + column `REVOKE` + catalog assertions, nested `032` definer check, true no-op skipping `UPDATE`/revision bump, warning-only preserving legacy array representation, and `solution_md` exclusion from `UPDATE SET`. |
| Backend API & Services | `sessions.py`, `schemas.py`, `ingestion_service.py`, `source_question_editing.py`, `check_local_auth.py`, API tests | **PASS** | 0 high-impact product defects. 1 documentation envelope bug found in `docs/api/ingestion-endpoints.md:189` (claimed `{"detail":{"code":"...","message":"..."}}` instead of actual `ReviewDomainException` `{"error_code":"...","detail":"..."}` from `backend/app/main.py:190-193`) — **fixed in C07** and recorded as an actual V3 §7.5 deviation. Non-blocking notes recorded in plan C02–C07 section (`validate_persisted_rows` `dict \| list` shape, legacy `session_id: str` parameter typing, sync `replace_source_questions_sync` for `clone_session`). |
| Frontend & UI Scope | `Stage1SourcePanel.jsx`, `SourceQuestionEditor.jsx`, `SourceQuestionPreview.jsx`, `SourceEditorLeaveGuard.jsx`, `sourceQuestionOptions.js`, `sourceIngestion.js`, `sourceWriteIntent.js`, `sourceQuestions.js`, `ingestion.js`, `sqe-browser.html` | **PASS** | 0 high-impact defects. Verified single open inline editor, strict stem/A–D/correct_key only, zero `solution_md` editing or payload fields, short warning banner only when `solution_md` is non-empty, persist-before-dispatch `sessionStorage` intent scoped by user/session, no auto-replay on uncertain mutations, fence recovery isolated from PDF/confirmation intents, and strict Paper Atelier UI preservation. |
| Adversarial Challenger | Cross-layer races, stale responses, account switching, ACL bypass, PR #150 compatibility | **PASS** | 0 high-impact defects across SQL/ACL/CAS/backend allowlist/upload ordering/async offload/FE recovery/PR #150 compatibility. |

## Required feature validation (C06/C07 status)

| ID | Coverage | Status | Measured evidence / blocker |
|---|---|---|---|
| DB01 | Owner, foreign owner, pairing, missing resource, draft/frozen states | **BLOCKED** | Current tree (`039` uncommitted fix + `test_source_question_editing_pg.py`) blocked by Docker daemon pipe `permission denied` (`npipe:////./pipe/docker_engine`); `RUN_POSTGRES_MIGRATION_TESTS=1` raises 10 `setUpClass` errors. Handed-off pre-fix PG logs exist in `.artifacts/sqe/` (see audit below). |
| DB02 | Stem/options/key edits; identity/count/order; other rows; forbidden fields | **BLOCKED** | Same Docker PG blocker at current tree; covered in `test_source_question_editing_pg.py` (`test_exact_solution_and_identity_preservation`, `test_warning_or_missing_answer_and_other_row`, `test_invalid_payload_owner_pairing_and_rollback`). |
| DB03 | Exact NULL/empty/Markdown/LaTeX solution preservation, no-op/warning/fence/failure | **BLOCKED** | Same Docker PG blocker at current tree; `039` warning-only legacy-array fix (`test_warning_only_update_keeps_legacy_option_representation`) unexecuted against live PG here. |
| DB04 | CAS, stale no-op, revision/timestamp, array no-op, artifacts/history | **BLOCKED** | Same Docker PG blocker at current tree; covered in `test_source_question_editing_pg.py`. |
| DB05 | Edit/edit, legacy/PDF/confirm, fence/late writer, both lock orders | **BLOCKED** | Same Docker PG blocker at current tree; concurrency tests in `test_source_question_editing_pg.py` require real PG. |
| DB06 | Write-first/fence-first/never-arrives/repeat/advanced/frozen/foreign recovery | **BLOCKED** | Same Docker PG blocker at current tree; covered in `test_source_question_editing_pg.py` (`test_fence_never_arrived_repeated_and_frozen`). |
| DB07 | SELECT retained; DML/column grants/revision/RPC bypass rejected; nested PDF works | **BLOCKED** | Same Docker PG blocker at current tree; ACL catalog + nested `032` checks in `test_source_question_editing_pg.py` + `039` DO-block assertions require PG. |
| DB08 | Both clone paths, empty/history, reuse, identity, cleanup/cascade | **BLOCKED** | Same Docker PG blocker at current tree; prior pre-fix run in `.artifacts/sqe/clone-reuse-pg-tests.txt` passed (`70 passed in 176.87s`), un-rerun at current tree. |
| API01 | Strict payload/UUID/text/options/key; reject solution/flags; Unicode/LaTeX | **PASS** | `test_source_question_editing.py` + `test_sessions.py` + `test_p0_ingestion_offload.py` + `test_p0_sessions_offload.py` + `test_confirm_source.py` -> `281 passed` (3.91s). |
| API02 | Warning OR, missing-answer flag, errors/uncertainty/malformed success/logging | **PASS** | Included in `281 passed` scoped API/service suite (`test_source_question_editing.py`). |
| API03 | Revision required, stale rejection, atomic real-ID response, no fallback | **PASS** (non-PDF) / **FAIL** (5 PDF spawn timeouts) | Non-PDF `test_ingest.py -k "not test_ingest_pdf_boundary"` -> `42 passed, 9 deselected`; exact `test_ingest.py` command fails 5 `test_ingest_pdf_boundary` cases on Windows because `anyio.to_process.run_sync(inspect_pdf)` under `fail_after(3)` (`sessions.py:929-930`) exceeds 3s cold Python process spawn (`503 PDF_INSPECTION_TIMEOUT`). |
| API04 | No invalid/stale upload; verified commit before upload; archival failure | **PASS** | Included in `42 passed` non-PDF `test_ingest.py` + `281 passed` scoped suite. |
| API05 | No AI/Blueprint on save/fence; P0 offload | **PASS** | `test_p0_ingestion_offload.py`, `test_p0_sessions_offload.py`, `test_confirm_source.py`, `test_source_question_editing.py` all included in `281 passed`. |
| FE01 | Prefill, no solution control/payload, preview/cancel/errors/focus/array | **PASS** | `npm test -- --test-concurrency=1` (`1185 passed, 0 failed`), scoped Stage 1/SQE (`219 passed, 0 failed`), `npm run lint` (`0` warnings), `npm run build` (`35.13s`). |
| FE02 | Double save, guards, stale revision, account/session/unmount/auth | **PASS** | Covered in frontend `219 passed` scoped Stage 1/SQE suite + `1185 passed` full suite. |
| FE03 | Persist-before-dispatch, lost/never-arriving writes, F5/corrupt/storage/retry | **PASS** | Covered in frontend `219 passed` scoped Stage 1/SQE suite (`sourceQuestions.test.js`, `Stage1SourcePanel` controller tests). |
| FE04 | Dirty input, baseline binding, solution state, superseded response, replace-required | **PASS** | Covered in frontend `219 passed` scoped Stage 1/SQE suite + `ingestion.test.js`. |
| FE05 | Closed/open editor, existing layout/assets/input/transition, desktop/narrow | **NOT_RUN** | Static UI-scope inspection passed (Paper Atelier preserved, scoped editor CSS only). `scripts/fixtures/sqe-browser.html` is an untracked manual fixture; no live headless/Vite browser comparison executed at final tree. |
| E2E01 | Ingest → edit → save → reload → confirm → canonical/Blueprint input | **BLOCKED** (PG) / **NOT_RUN** (live AI) | Cross-layer HTTP→real SQL→canonical Blueprint test `backend/tests/migrations/test_source_question_editing_flow_pg.py` is **BLOCKED** at real-PG boundary (Docker pipe `permission denied`). API + FE halves verified **PASS** independently; live AI extraction/Blueprint generation **NOT_RUN** (verified up to Canonical Blueprint input boundary only). |
| E2E02 | Existing no-edit confirmation/generation flow | **BLOCKED** (PG) / **PASS** (API+FE) | Real-PG flow **BLOCKED** by Docker; `test_confirm_source.py`, `test_sessions.py`, and FE Stage 1 tests **PASS**. |
| E2E03 | Text/MD/TeX/DOCX/PDF/clone/reuse origins | **BLOCKED** (PG) / **PASS** (non-PDF API+FE) / **FAIL** (5 PDF Windows spawn) | Clone/reuse/PDF SQL flows **BLOCKED** at current tree by Docker; non-PDF ingestion + FE **PASS**; 5 `test_ingest_pdf_boundary` cases **FAIL** on Windows 3s spawn timeout. |
| E2E04 | Historical solution preserved in source and canonical mapping | **BLOCKED** (PG) / **PASS** (API+FE) | Full PG→canonical proof in `test_source_question_editing_flow_pg.py` **BLOCKED** by Docker; API/FE unit preservation verified **PASS**. |

## Commands and additional gates (measured at C06/C07)

### Backend lint, typecheck, and tests (Windows, Python 3.14.8, head `e18862af` + local tree)

- `python -m ruff check backend/app scripts/blueprint` → **PASS** (`All checks passed!`, exit `0`).
- `python -m mypy backend/app --ignore-missing-imports` → **PASS** (`Success: no issues found in 142 source files`, exit `0`).
- `python -m pytest backend/tests/api/test_source_question_editing.py backend/tests/api/test_ingest.py backend/tests/api/test_sessions.py backend/tests/api/test_p0_ingestion_offload.py backend/tests/api/test_p0_sessions_offload.py backend/tests/api/test_confirm_source.py -q` → **FAIL** (`327 passed, 5 failed` in `32.14s`).
  - All 5 failures are `backend/tests/api/test_ingest.py::test_ingest_pdf_boundary[success-200 | 429-429 | invalid_math-422 | write_timeout-504 | storage_deadline-504]` hitting `503 PDF_INSPECTION_TIMEOUT` because `anyio.to_process.run_sync(inspect_pdf, ...)` under `fail_after(3)` (`backend/app/api/routes/sessions.py:929-930`) exceeds 3 seconds on Windows cold Python subprocess spawn.
- Scoped non-PDF follow-up:
  - `python -m pytest backend/tests/api/test_source_question_editing.py backend/tests/api/test_sessions.py backend/tests/api/test_p0_ingestion_offload.py backend/tests/api/test_p0_sessions_offload.py backend/tests/api/test_confirm_source.py -q` → **PASS** (`281 passed` in `3.91s`).
  - `python -m pytest backend/tests/api/test_ingest.py -k "not test_ingest_pdf_boundary" -q` → **PASS** (`42 passed, 9 deselected` in `1.21s`).
- `python -m pytest backend/tests scripts/blueprint/tests -q` → **FAIL** (`2921 passed, 7 failed, 1001 skipped` in `394.58s`).
  - 7 failures = the same 5 `test_ingest_pdf_boundary` Windows 3s spawn timeouts + 2 Windows `OSError: [WinError 6] The handle is invalid` from `subprocess.run(..., capture_output=True)` without `stdin=subprocess.DEVNULL` on Python 3.14 Windows non-interactive host (`backend/tests/ai/test_blueprint_service.py::test_backend_resources_are_self_contained_without_repo_docs_or_scripts`, `scripts/blueprint/tests/test_cli.py::test_output_cannot_overwrite_input`).
  - `1001 skipped`: PG migration suites (`RUN_POSTGRES_MIGRATION_TESTS` unset) and gated tests; `SKIP` is not `PASS`.

### Frontend lint, tests, and build (`frontend/`, Node v24.16.0)

- `npm run lint` (`eslint . --max-warnings 0`) → **PASS** (exit `0`).
- `npm run build` (`vite build`) → **PASS** (`2079 modules transformed`, `35.13s`, exit `0`).
- `npm test -- --test-concurrency=1` → **PASS** (`1185 passed, 0 failed, 0 skipped` across 3 suites in `179.29s`).
- `node --test --test-concurrency=1 src/features/stage1-ingestion/*.test.js src/services/sourceQuestions.test.js src/services/ingestion.test.js` → **PASS** (`219 passed, 0 failed, 0 skipped` in `16.81s`).
- Browser fixture `scripts/fixtures/sqe-browser.html` → **NOT_RUN** at final tree (untracked manual fixture; inspected statically against `Stage1SourcePanel.jsx` and `sourceQuestions.js`).

### Real disposable PostgreSQL & `.artifacts/sqe/` audit

- Current tree: **BLOCKED**. `docker info` fails with `permission denied while trying to connect to the docker API at npipe:////./pipe/docker_engine` and `C:\Users\ASUS Vivobook\.docker\config.json: Access is denied`. Running `RUN_POSTGRES_MIGRATION_TESTS=1 python -m pytest backend/tests/migrations/test_source_question_editing_pg.py -q` fails in `setUpClass` with `10 errors` (`docker run ... postgres:15-alpine` exit `1`).
  - Consequently, `test_source_question_editing_pg.py` (including `test_warning_only_update_keeps_legacy_option_representation` for the uncommitted `039` fix), `test_source_question_editing_flow_pg.py`, `test_stage3_schema.py`, and `test_union_variation_policy.py` are **BLOCKED** at the current tree in this environment and must run in CI / Linux Docker PG before merge.
- Handed-off `.artifacts/sqe/` audit (prior session, **pre-current uncommitted `039` fix**):
  - `.artifacts/sqe/clone-reuse-pg-tests.txt`: `70 passed in 176.87s` (`-q` summary only; un-rerun after `039` edit due to Docker block).
  - `.artifacts/sqe/existing-pg-tests.txt`: `62 passed, 16 failed, 13 errors in 328.90s` (**NOT a clean pass**; 0 regressions attributable to `039`):
    - `test_ext04_delete_session_pg.py` (13 `setUpClass` errors): Windows Python 3.14 `WinError 6` in `git_output` `subprocess.run` without `stdin=subprocess.DEVNULL`.
    - `test_source_confirmation_revision.py` / `test_source_artifacts.py` (`SourceRevisionTests`, 15 failures): pytest ignores `unittest` `load_tests` in `test_source_confirmation_revision.py` when collecting `test_source_artifacts.py`, causing double-adoption (`column "source_content_revision" ... already exists`), ambiguous `confirm_source_artifacts` overload, and guard mismatches (`ARTIFACT_STALE`, `ARTIFACT_SOURCE_LOCKED`, `AttributeError` on `NoneType.splitlines`).
    - `test_source_artifacts.py` (`SourceArtifactTests.test_public_confirmation_to_real_adapter_and_postgres_completion`, 1 failure): `503 != 200` (`ERR_DATABASE_UNAVAILABLE`) due to missing migration `029` / adapter setup in that pytest invocation.
  - `.artifacts/sqe/frontend-tests.txt`: `1185 passed, 0 failed` (re-verified **PASS** on current tree).

### Isolated PR #150 (`origin/codex/generation-union-policy`, `c247273c`) compatibility

- Verified in an isolated temporary clone in `$env:TEMP` (`e18862af` + uncommitted `039` patch merged with `c247273c`):
  - Migrations `038_union_variation_policy.sql` (PR #150) vs `039_update_source_question_rpc.sql` (PR #154): **conflict-free** (distinct numbers and RPCs).
  - `backend/app/services/finalize/repository.py`: **auto-merged cleanly**.
  - `docs/change_log.md`: expected append conflict (`UU docs/change_log.md`) — resolved on merge.
  - Checks on merged temp tree: `ruff` **PASS**, `mypy` **PASS** (`142 source files`), `pytest backend/tests/generation/test_union_policy.py backend/tests/api/test_source_question_editing.py backend/tests/generation/test_generation_mode.py -q` → **PASS** (`158 passed`), `backend/tests/migrations/test_union_variation_policy.py` → **SKIP** (`5 skipped`, `RUN_POSTGRES_MIGRATION_TESTS` unset / Docker blocked).

### Other gates

- `git diff --check` → **PASS** (exit `0`; zero whitespace or conflict-marker errors).
- `scripts/dev.ps1` up/smoke/test, live hosted Supabase ACL/migrations, live Gemini AI calls → **NOT_RUN**.

## Scope confirmations, known limitations, and cutover requirements

- **Strict UI scope confirmed:** Paper Atelier layout, typography, palette, assets, navigation, input flow, Stage 1 → Stage 2 transition, and all Stage 2+ screens remain untouched. Only per-question Edit action, single inline editor (`raw_content`, `options.A..D`, `correct_key`), Save/Cancel/Preview, editor-scoped CSS, and inline recovery/warning notices were added.
- **`solution_md` preservation confirmed:** Editor has no solution control or state; PATCH rejects `solution_md` (including `null`) with `422`; `039` `update_source_question` excludes `solution_md` from `UPDATE SET`, preserving `NULL`, `""`, CRLF, Markdown, and LaTeX unchanged. Canonical `confirmed_input.solution`, `supplied_solution`, and fingerprints remain unchanged.
- **Known limitations:**
  1. Manual editing does not re-verify mathematical consistency between edited stem/options/key and any pre-existing `solution_md` (accepted V3 §5.3 trade-off; editor shows a short non-blocking notice only when `solution_md` is non-empty).
  2. After page reload, frontend does not track whether a draft row was previously manually edited (accepted V3 §6.6 trade-off).
  3. On Windows cold Python 3.14 hosts, `test_ingest_pdf_boundary` (3s `run_in_process` spawn) and two `WinError 6` `subprocess.run` tests fail locally unless run in Linux/CI.
  4. Real disposable PostgreSQL (`DB01`–`DB08`, `test_source_question_editing_flow_pg.py`) and live browser `FE05` remain unverified in this Docker-blocked Windows environment and are required gates in CI/author Linux check before merge.
- **Breaking change for legacy ingestion callers:** `POST /api/sessions/{id}/ingest-text` and `POST /api/sessions/{id}/ingest-file` (all formats, including `.docx`/`.tex`/`.md`) now **require** `source_revision` (UUID) and fail with `422` when missing/malformed or `409 ERR_SOURCE_REVISION_CONFLICT` when stale, with no unguarded fallback.
- **Deployment cutover order (never run against hosted from PR tooling):**
  1. Temporarily block/drain in-flight source writes (`ingest-text`, `ingest-file`, `clone`, `patch`, `confirm-source`).
  2. Apply approved migration `039_update_source_question_rpc.sql` (after `038` if PR #150 lands first, or verify numbering before cutover).
  3. Verify effective table/column ACLs on `public.source_questions` (`anon`/`authenticated` have zero `INSERT`/`UPDATE`/`DELETE`) and verify `public.apply_pdf_ingest` / `public.replace_source_questions` definer owners retain `EXECUTE` on internal 2-arg `public.replace_source_questions(uuid, jsonb)`.
  4. Reload PostgREST schema cache (`NOTIFY pgrst, 'reload schema'`).
  5. Deploy compatible backend and frontend builds together.
  6. Run smoke workflow (`Create draft -> Ingest -> Edit -> Save -> Reload -> Confirm -> Verify Blueprint input`) before reopening source writes.

## Handoff and gate

- Local branch `feat/sqe-source-question-editing` holds C01–C07 commits/updates; no push, merge, PR state change, or hosted deployment has been performed.
- Merge blockers before `dev` merge: run real disposable PostgreSQL suites (`test_source_question_editing_pg.py`, `test_source_question_editing_flow_pg.py`, `clone`/`reuse`/`artifacts` under `unittest`/Docker PG) and Linux CI (`ruff`, `mypy`, backend `pytest` incl. `test_ingest_pdf_boundary`, frontend `lint`/`test`/`build`, Docker CI), plus resolve the `docs/change_log.md` append conflict if PR #150 merges first.
