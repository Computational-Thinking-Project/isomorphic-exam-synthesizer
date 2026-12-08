# PERF-P0 Baseline Report & Audit Inventory (C01)

## 1. Repository & PR State Verification

- **Repository**: `isomorphic-exam-synthesizer`
- **Working branch**: `perf/resolve-p0-bottlenecks`
- **Base branch**: `dev` / `origin/dev` at commit `8803d199276c175db806faa965aef483566174a6`
- **Pre-C01 `HEAD`**: `44228133e7bea63d852a7baa7f0c559ae579e7fe` (adds `docs/tasks/PERF-P0_IMPLEMENTATION_PLAN.md` over `a0ef8f8a`)
- **PR #153**: Open Draft PR (`isDraft: true`), `baseRefName: dev`, `headRefName: perf/resolve-p0-bottlenecks`, `0` comments, `0` reviews
- **Diff from initial investigation `78eaf47e` to `dev` (`8803d199`)**:
  - `git diff --stat 78eaf47e..8803d199 -- backend/`: empty (`0` backend files changed since initial investigation).
  - `git diff --stat 78eaf47e..8803d199`: `154` files changed (frontend routes/preview/export, docs, env).
- **Untracked paths verified absent / untouched**: `docs/research/`, `docs/reviews/`, `frontend-problems.md`.

---

## 2. Confirmed P0 Scope & Codebase Inventory

### 2.1 P0-01: Authentication Dependencies — Confirmed

| Location | Function / Context | Blocking I/O & Root Cause | Target Commit | Planned Fix |
|---|---|---|---|---|
| `backend/app/api/dependencies.py:34` | `async def get_current_user` | Calls synchronous `get_supabase_client()` (`:62`) and `supabase.auth.get_user(token)` (`:77`) directly on the asyncio event loop for every authenticated route (including sync `def` routes whose FastAPI dependencies run before threadpool dispatch). | `C02` | Keep `get_current_user` as `async def` (preserving `await get_current_user(...)` call contract in `tests/api/test_auth.py`), offload blocking client instantiation + `auth.get_user(token)` via Starlette `run_in_threadpool`, and keep per-request `Client` creation unshared (`supabase._sync.client.Client` binds `_listen_to_auth_events` which mutates `options.headers` / `auth._headers`). |
| `backend/app/api/dependencies.py:137` | `async def get_user_db` | Calls `get_authenticated_client(current_user.access_token)` (`database.py:37`), constructing a fresh `SyncClient` on the event loop. | `C02` | Offload `get_authenticated_client(current_user.access_token)` via `run_in_threadpool` (keep unshared per-request client). |

### 2.2 P0-02: Business Endpoints & Repositories — Complete Audit

#### Confirmed Blocking Locations

| Group | File & Symbol | Route / Service | Blocking I/O Type | Execution Context | Impact | Planned Fix |
|---|---|---|---|---|---|---|
| **P0-02A (`C03`)** | `routes/sessions.py:101` `create_session` | `POST /api/sessions` | Sync `exam_bank_rpc` / `.insert().execute()` | `async def` | Blocks event loop on DB write | Offload sync DB calls via `run_in_threadpool` / convert pure-sync handler to `def` preserving error mapping & response headers |
| **P0-02A (`C03`)** | `routes/sessions.py:158` `list_sessions` | `GET /api/sessions` | Sync `.execute()` queries (`exam_sessions`, `exam_bank_drafts`) | `async def` | Blocks event loop on Dashboard/list reads | Offload DB calls via `run_in_threadpool` (or sync `def`) |
| **P0-02A (`C03`)** | `routes/sessions.py:274` `get_session_detail` | `GET /api/sessions/{session_id}` | Sync `assert_ownership`, `source_preview`, `exam_versions`, `generation_configs`, `get_generation_source_snapshot`, `question_blueprints`, `ext04_draft_state` (up to 7 sync RPC/PostgREST calls) | `async def` | Highest-traffic route on session navigation; observed ~895ms `/health` P95 stall at 50ms simulated delay x3 concurrency | Extract sync DB reader and offload via `run_in_threadpool` preserving sequential/consistency guarantees |
| **P0-02A (`C03`)** | `routes/sessions.py:418` `update_session` | `PATCH /api/sessions/{session_id}` | Sync `assert_ownership`, select/update `.execute()` | `async def` | Blocks event loop on metadata update | Offload via `run_in_threadpool` |
| **P0-02A (`C03`)** | `routes/sessions.py:464` `update_ordering_preferences` | `PATCH /api/sessions/{session_id}/ordering-preferences` | Sync `assert_ownership`, RPC/update `.execute()` | `async def` | Blocks event loop on Stage 3 shuffle preference save | Offload via `run_in_threadpool` |
| **P0-02A (`C03`)** | `routes/sessions.py:563` `delete_session` | `DELETE /api/sessions/{session_id}` | Sync `delete_draft_session` RPC / `assert_ownership` / delete | `async def` | Blocks event loop on deletion | Offload via `run_in_threadpool` |
| **P0-02A (`C03`)** | `routes/sessions.py:593` `clone_session` | `POST /api/sessions/{session_id}/clone` | Sync `assert_ownership`, `ext04_create_draft` RPC or multi-table copy | `async def` | Blocks event loop on clone | Offload via `run_in_threadpool` preserving atomicity |
| **Shared Helper (`C02/C03`)** | `api/dependencies.py:175` `assert_ownership` | Called by `sessions`, `source_artifacts`, `review`, `finalize` | Sync `.table(...).select(...).maybe_single().execute()` | sync `def` called directly from `async def` | Blocks event loop inside callers | Run inside offloaded sync boundary (`run_in_threadpool`) in async callers |
| **P0-02B (`C04`)** | `routes/sessions.py:717` `ingest_file` (legacy `.docx`/`.tex`/`.md` branch) | `POST /api/sessions/{id}/ingest-file` | Sync `exam_sessions.select.execute()` (`:751`), sync ZIP validation/parsers (`:765-775`), sync `upload_exam_file_to_storage` when `pdf_operation_id is None` (`file_security.py:206-207`) *(PDF branch already offloaded)* | `async def` | Blocks event loop on non-PDF upload/parse/storage | Offload legacy DB pre-check, parsing, and storage upload via `run_in_threadpool` preserving `422` zero-mutation guard |
| **P0-02B (`C04`)** | `routes/sessions.py:940` `ingest_text` | `POST /api/sessions/{id}/ingest-text` | Sync `assert_ownership` (`:954`), `exam_sessions.select.execute()` (`:957`), sync parsers *(RPC replace already uses `to_thread`)* | `async def` | Blocks event loop on text ingest | Offload ownership/session check and CPU parsing |
| **P0-02B (`C04`)** | `routes/sessions.py:1008` `confirm_source`, `routes/source_artifacts.py:81,131,191,206`, `services/blueprint/producer.py:155` | `POST /confirm-source`, `GET /source-artifacts`, `POST /source-artifacts/retry`, `run_producer` | Sync `assert_ownership`, `source_preview`, `exam_sessions.select.execute()`, and `SourceArtifactRepository._call` running `self.worker.rpc(...).execute()` synchronously inside `async def` | `async def` + `BackgroundTasks` | Blocks event loop during confirmation, polling, and background blueprint production | Offload `SourceArtifactRepository._call`, `assert_ownership`, `source_preview`, and status reads via `run_in_threadpool` |
| **P0-02C (`C05`)** | `routes/review.py:63,93,129,155,194` & `services/review/repository.py` | `POST /accept`, `POST /reject`, `POST /revert`, `GET /review/progress`, `POST /review/recover` | Sync `assert_ownership` in routes + sync `ReviewRepository` DB/RPC calls (`acquire_attempt`, `verify_question_in_session`, `get_session_status_and_quota`, `lookup_regeneration`, `reserve_regeneration`, `complete_regeneration`, `load_question`, `perform_action`, `progress`, `settle_failure`, `recover_stale_operations`) *(Note: `read_current_snapshot` & `is_lazy_generation` already use `asyncio.to_thread`)* | `async def` | Blocks event loop for up to ~7 sync round-trips per `accept` (`~1046ms` `/health` P95 at 50ms delay x3) | Offload sync `ReviewRepository` RPC/table operations via `run_in_threadpool` (or `asyncio.to_thread` matching `read_current_snapshot`) while keeping async locks/AI timeouts/cancellation settlement intact |
| **P0-02C (`C05`)** | `routes/finalize.py:70,92,130,157` & `services/finalize/repository.py` | `POST /finalize/shuffle`, `POST /finalize/approve`, `GET /finalize/answers-matrix`, `GET /finalize/preview` | Sync `assert_ownership`, sync `fetch_bank_context`/`fetch_bank_receipt`/`fetch_internal_version_codes`/`commit_bank_approval`, plus `FinalizeRepository` sync `.execute()` inside `async def` methods (`get_session_meta`, `update_session_approved`, `fetch_matrix_raw`, `fetch_preview_snapshot`, etc.) | `async def` | Blocks event loop for up to ~10 sync round-trips per `finalize/preview` (`~1502ms` `/health` P95 at 50ms delay x3) | Offload sync DB/RPC methods in `FinalizeRepository` / `assert_ownership` / `ReviewRepository.progress` via `run_in_threadpool` preserving ordering & lock semantics |
| **P0-02D (`C06`)** | `routes/users.py:48,66,115,132` | `GET/PATCH /api/users/me/exam-settings`, `GET /api/users/me/statistics`, `GET /api/users/me` | Sync `.execute()` PostgREST calls | `async def` (3 wrapped with `@crud_rate_limit`) | Blocks event loop on profile/settings/stats calls (`~141ms` `/health` P95 at 50ms delay x3) | Convert or offload sync PostgREST calls via `run_in_threadpool` while explicitly preserving SlowAPI `@crud_rate_limit` behavior |

#### Already Handled / Legacy / Unused (No Change Required)

- **Already `def` / Threadpool-offloaded**:
  - `routes/sessions.py:240` `workspace_list` (`def`), `:399` `patch_bank_draft_metadata` (`def`), `:899` `reconcile_pdf_ingest` (`to_thread`).
  - `routes/exam_bank.py` (all `def`), `routes/exam_bank_reuse.py` (`def`).
  - `routes/generation_config.py` (all `def`), `generation_jobs.py` / `generation_snapshot.py` / `generation_stream.py` / `services/generation/recovery.py` (`run_in_threadpool`).
  - `routes/review.py:177` `get_review_snapshot_endpoint` (`asyncio.to_thread` in `read_current_snapshot`).
  - `routes/finalize.py:179` `finalize_receipt_endpoint` (`def`).
  - `routes/private_export.py` (`asyncio.to_thread(run_private_export, ...)`).
  - `routes/grading.py` (`def` and `run_in_threadpool`).
  - `routes/health.py` (in-memory metrics only).
  - `main.py` lifespan `_is_current_owner` & `_terminal_generation_state` (`run_in_threadpool`).
- **Legacy / Unused in Production Routes**:
  - `services/parser/blueprint_service.py:71` `ensure_blueprints_for_session` (only referenced in `tests/api/test_legacy_blueprint_helpers.py`).
  - `services/exporter/snapshot_adapter.py:21` `load_approved_export_snapshot` (unused in `backend/app/`; referenced only by tests; production export uses sync `user_snapshot_loader`).

### 2.3 P0-03: Frontend Duplicate-Fetch & Request Waterfall Inventory — Confirmed

- **Confirmed Duplicate `GET /api/sessions/{id}` Flows**:
  1. **Dashboard -> Stage 1 (`draft`)**: `DashboardRoute` (`createSessionOpener`) fetches `GET /api/sessions/{id}` -> navigates to `/session/:id/stage1` -> `Stage1Route` (`createSessionEntryController.load`) fetches `GET /api/sessions/{id}` a **2nd time**.
  2. **Dashboard -> Stage 2 (`blueprinted`/`configured`/`generating`/`failed`)**: `DashboardRoute` fetches `GET /api/sessions/{id}` -> navigates to `/session/:id/stage2` -> `Stage2ConfigPage` (`fetchSessionDetail`) fetches `GET /api/sessions/{id}` a **2nd time**.
  3. **Stage 1 -> Stage 2 (`confirm-source` -> `openConfirmed`)**: `Stage1Route` has validated `blueprinted` detail with `is_ready: true` and `supported_modes` from confirmation/`source-artifacts` -> navigates to `/stage2` -> `Stage2ConfigPage` still executes a **redundant `GET /api/sessions/{id}`**.
  4. **Dashboard -> Stage 3 Preview (`reviewed`)**: `DashboardRoute` fetches `GET /api/sessions/{id}` -> navigates to `/session/:id/stage3/preview` -> `ExtFinalizePage` calls `GET /finalize/receipt` (404) -> falls back to `GET /api/sessions/{id}` (**2nd time**) -> renders `Stage3PreviewPage` -> calls `GET /finalize/preview` (`BankPreviewResponse` / `PreviewSnapshotResponse` omits `ordering_preferences`) -> `loadPreferences` fetches `GET /api/sessions/{id}` (**3rd time**). Direct URL entry to `/stage3/preview` on `reviewed` still double-fetches `GET /api/sessions/{id}` twice.
  5. **Export (`SessionExportPage`)**: `exportController.load` calls `GET /api/sessions/{id}` unconditionally on mount even when entered via `ExtFinalizePage` or `DashboardRoute` (`bankEnabled=false`).
- **Distinct Requests to Preserve**:
  - `GET /api/sessions/workspace-list?view=round`, `GET /source-artifacts`, `POST /ingest-pdf/reconcile`, `GET /generation/snapshot` (when `generating`/`partial_generated`/`generated`), SSE `events/ticket` & `events`, `POST /generation/focus`, `GET /review/snapshot`, `POST /review/recover`, `GET /finalize/receipt`, `GET /finalize/preview`, `GET /export`, and all direct URL / F5 reload / retry / post-mutation reads.
- **Root Cause & C07 Invalidation / Security Boundaries**:
  - Navigation via `navigate(...)` does not pass/reuse the freshly fetched session detail across route handoffs, and `Stage3PreviewPage` falls back to `fetchOrderingPreferences(sessionId)` because `PreviewSnapshotResponse` omits `ordering_preferences`.
  - Any handoff/short-lived session cache introduced in C07 must be keyed strictly by `(sessionId, accountKey = userId + ':' + sessionVersion)`, single-consume or strictly short-TTL, ignored on F5/direct URL load, cleared on logout / account switch, and invalidated on any local mutation (`ingest`, `confirm`, `saveConfig`, `startGeneration`, `accept/reject/revert`, `shuffle`, `approve`), while preserving `GET /api/sessions/{id}` for post-mutation recovery and stale-response cancellation.

---

## 3. Plan Review & Commit Scope Refinements (C02–C07)

Based on the verified audit against `PERF-P0_IMPLEMENTATION_PLAN.md`:
- **C02 (P0-01)**: Offload `get_supabase_client()` + `supabase.auth.get_user(token)` in `get_current_user` and `get_authenticated_client(...)` in `get_user_db` via `run_in_threadpool`, keeping `get_current_user` `async def` and never sharing mutable client instances.
- **C03 (P0-02A)**: Refactor blocking handlers in `routes/sessions.py` (`create_session`, `list_sessions`, `get_session_detail`, `update_session`, `update_ordering_preferences`, `delete_session`, `clone_session`).
- **C04 (P0-02B)**: Target confirmed blocking points (`ingest_file` legacy branch + `file_security.py` non-PDF upload, `ingest_text`, `confirm_source`, `routes/source_artifacts.py`, `blueprint/producer.py`). `generation_config.py`, `generation_jobs.py`, `generation_snapshot.py`, `generation_stream.py`, and `recovery.py` are **already handled** and require no change.
- **C05 (P0-02C)**: Target `routes/review.py` + `ReviewRepository` blocking methods and `routes/finalize.py` + `FinalizeRepository` blocking methods (already offloaded `read_current_snapshot`, `is_lazy_generation`, `finalize_receipt_endpoint` remain intact).
- **C06 (P0-02D)**: Narrowed exclusively to `routes/users.py` (`@crud_rate_limit` preserved cleanly); `private_export.py`, `grading.py`, `exam_bank.py`, `exam_bank_reuse.py`, and `health.py` are already handled or sync `def`.
- **C07 (P0-03)**: Address verified duplicate `GET /api/sessions/{id}` across `DashboardRoute -> Stage1Route / Stage2ConfigPage / ExtFinalizePage / SessionExportPage`, `Stage1Route -> Stage2ConfigPage`, and `ExtFinalizePage -> Stage3PreviewPage` (`fetchOrderingPreferences`) without altering UI/UX, `ApplicationShell`, or `PERF-P0` non-target assets.

---

## 4. Baseline Benchmark Conditions & Measurements

### 4.1 Live Docker Container Benchmark (`http://127.0.0.1:8000`)

- **Tool**: `python scripts/perf/benchmark_p0.py live --base-url http://127.0.0.1:8000 --health-samples 50 --samples 30 --concurrency 3 --stagger-ms 15`
- **Conditions**: Docker container `isomorphic-exam-synthesizer-backend-1` (`uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`, single worker `--workers 1`, Python 3.11.17), connected to remote Supabase configured in `.env`. Expected `401` responses separated cleanly from unexpected errors.

| Scenario | Samples | Median (ms) | P95 (ms) | Max (ms) | Expected Statuses | Error Rate (Unexpected) | Status / Notes |
|---|---|---|---|---|---|---|---|
| `idle_health` (`GET /health`) | 50 | 14.14 | 16.09 | 25.68 | `200: 50` | 0.0% (0/50) | `MEASURED` |
| `auth_invalid_single` (`GET /api/users/me`, invalid Bearer) | 30 | 298.54 | 498.53 | 614.48 | `401: 30` | 0.0% (0/30) | `MEASURED` — sync Supabase `get_user` latency |
| `auth_invalid_concurrent_plus_health` — **Auth calls** (3x parallel) | 90 | 568.74 | 913.19 | 1190.23 | `401: 90` | 0.0% (0/90) | `MEASURED` — requests serialized on event loop |
| `auth_invalid_concurrent_plus_health` — **`GET /health` mid-load** | 30 | 841.13 | 964.59 | 1175.26 | `200: 30` | 0.0% (0/30) | `MEASURED` — **~59.5x median stall** vs idle `/health` |
| `auth_valid_single` | — | — | — | — | — | — | **`BLOCKED`** — no test user credentials/token in `.env`; shared DB must not be mutated |
| `auth_valid_concurrent_plus_health` | — | — | — | — | — | — | **`BLOCKED`** — same |
| `p0_02_live_authenticated` | — | — | — | — | — | — | **`BLOCKED`** — same |

### 4.2 Controlled Single-Worker Uvicorn Benchmark (Simulated 50ms Sync Blocking I/O)

- **Tool**: `docker run --rm -v "${PWD}:/repo:ro" -w /repo isomorphic-exam-synthesizer-backend:latest python /repo/scripts/perf/benchmark_p0.py controlled --samples 30 --delay-ms 50 --concurrency 3 --stagger-ms 15 --assert-nonblocking`
- **Conditions**: Real single-worker `uvicorn.Server` (`workers=1`, no `--reload`) serving unmodified `app.main:app` over local TCP, with deterministic `50.0ms` `time.sleep` inside mocked sync Supabase SDK / PostgREST boundaries. Zero production files altered.

| Scenario | Samples (Req / Health) | Req Median (ms) | Req P95 (ms) | `/health` Median (ms) | `/health` P95 (ms) | Error Rate | Non-Blocking SLA (`< 50ms`) |
|---|---|---|---|---|---|---|---|
| `idle_health` (`GET /health`) | — / 50 | — | — | 0.43 | 0.77 | 0.0% | Baseline |
| `control_offloaded_def_workspace_list` (`def` route control) | 90 / 30 | 53.10 | 56.81 | 0.71 | 1.21 | 0.0% | Control PASS |
| `p0_01_auth_valid_single` (`GET /api/users/me`, sync auth delay) | 30 / — | 51.25 | 51.68 | — | — | 0.0% | — |
| `p0_01_auth_valid_concurrent_plus_health` (3x parallel) | 90 / 30 | 102.49 | 153.65 | 138.83 | **139.37** | 0.0% | FAIL (`>= 50ms`) |
| `p0_01_auth_invalid_concurrent_plus_health` (`401` x 90) | 90 / 30 | 102.22 | 153.27 | 138.42 | **139.06** | 0.0% (`401: 90`) | FAIL (`>= 50ms`) |
| `p0_02a_get_session_detail` (`GET /api/sessions/{id}`) | 90 / 30 | 604.80 | 907.93 | 892.43 | **895.21** | 0.0% | FAIL (`>= 50ms`) |
| `p0_02b_source_artifacts_status` (`GET /source-artifacts`) | 90 / 30 | 203.11 | 304.84 | 289.75 | **290.57** | 0.0% | FAIL (`>= 50ms`) |
| `p0_02c_review_accept` (`POST .../accept`) | 90 / 30 | 706.46 | 1060.31 | 1044.91 | **1046.36** | 0.0% | FAIL (`>= 50ms`) |
| `p0_02c_finalize_preview` (`GET .../finalize/preview`) | 90 / 30 | 1009.72 | 1515.54 | 1499.07 | **1501.67** | 0.0% | FAIL (`>= 50ms`) |
| `p0_02d_users_me` (`GET /api/users/me`, sync DB delay) | 90 / 30 | 102.90 | 154.99 | 139.36 | **141.48** | 0.0% | FAIL (`>= 50ms`) |

### 4.3 Frontend Production-Build Waterfall Benchmark (`frontend/dist`)

- **Tool**: `node scripts/perf/measure_frontend_waterfall.mjs --runs 30 --api-delay-ms 25`
- **Conditions**: Production Vite bundle (`VITE_PRIVATE_EXPORT_ENABLED=true npm run build`), served locally via Node HTTP with `25ms` simulated `/api/*` latency, Microsoft Edge Headless (`msedge.exe`) over CDP (`1440x900`), `supabase.co` Auth intercepted locally via CDP `Fetch.enable`. `30` runs per flow.

| Flow | Runs | Total API Calls | `GET /api/sessions/{id}` Count (Duplicates) | Nav-to-Ready Median (ms) | Nav-to-Ready P95 (ms) | Waterfall Span Median / P95 (ms) | Observed Request Waterfall Sequence |
|---|---|---|---|---|---|---|---|
| `dashboard_to_stage1` | 30 | 2 | **2** (`1` dup) | 185.69 | 199.66 | 73.58 / 101.49 | `GET /sessions/:id` -> `GET /sessions/:id` |
| `dashboard_to_stage2` | 30 | 2 | **2** (`1` dup) | 185.94 | 189.66 | 73.65 / 89.17 | `GET /sessions/:id` -> `GET /sessions/:id` |
| `stage1_to_stage2` | 30 | 2 | **1** (redundant after confirm) | 199.57 | 214.70 | 110.53 / 118.78 | `POST /confirm-source` -> `GET /sessions/:id` |
| `dashboard_to_stage3_preview` | 30 | 5 | **3** (`2` dup) | 296.73 | 313.51 | 168.11 / 182.55 | `GET /sessions/:id` -> `GET /finalize/receipt` (404) -> `GET /sessions/:id` -> `GET /finalize/preview` -> `GET /sessions/:id` |
| `ext_finalize_to_export` | 30 | 3 | **1** | 136.57 | 139.78 | 85.98 / 101.48 | `GET /workspace-list`, `GET /sessions/:id`, `GET /sessions/:id/export` |
| `direct_url_stage2_control` | 30 | 2 | **1** (`0` dup) | 266.45 | 329.14 | 80.94 / 86.48 | `GET /users/me` -> `GET /sessions/:id` |
