# W4-MVP-12 — Security/negative baseline và regression tích hợp

## Applicability and refresh gate — 09/12/2026

- Author continuation under workflow v0.1 proposed / INPUT-20261109. Publish the
  independently reviewed 06/12 ledger/expiry checkpoint and refresh regression
  against integrated `dev@7351508`; do not carry historical PASS into a new head.
- The **153 unique hosted assertions** and genuine expiry observations below
  belong only to FE `75afdb3` / BE `168710f` and their then-observed DB/config.
  They remain historical evidence. The expiry receipt remains overall false:
  11 PASS plus one supplemental direct-Auth classification inconclusive.
- Localhost now runs the merged development product `7351508`. The PR refresh
  integrates that dev into the TASK-12 branch in an isolated checkout. A new
  offline result on this combined source is separate from the earlier hosted
  receipt, and is not a deployed/frozen-head/G1/G2 acceptance result.
- No hosted migration or environment-file read is authorized by this refresh.
  Applied hosted migration/runtime compatibility must be checked before a new
  live increment. The owner approved UI-11 on 09/12: Chrome local 1440×900,
  A/B authentication, read access, navigation and Review/Finalize/Export states;
  no AI, migration/reset or write-fault injection.
- New impact and required rechecks:

  | Changed area since the historical pair | Evidence to refresh on the new candidate |
  |---|---|
  | Lazy generation / review during generation, migrations 033–034 | Snapshot, active-window scheduling, reservation/recovery, SSE/cursor and review-lock/provenance regressions; live partial/retry/fallback still open |
  | EXT export identity/configuration/OMR and workspace, migrations 035–037 | Owner isolation, Bank link/round identity, configured format selection, ledger replay/recovery and download authorization; historical default-export results do not prove these new modes |
  | Auth/session/ingestion/Review/Finalize nonblocking changes (#153) | Auth-before-transport, account/session fencing, mutation cancellation/receipt recovery and concurrent requests; no inherited live performance acceptance |
  | New Paper Atelier UI/navigation/handoff (#151–153) | Frontend regression and separately authorized browser checks; prior screenshots do not establish parity of these screens |
  | Unmerged #150 and #154 | Not included in this candidate. Reserve targeted policy/snapshot and source-edit revision/confirmation/ACL checks if/when those changes are integrated; do not report them covered now |

- Offline runs, independent review and publication results for this refresh are
  recorded below only after execution. No new AI generation, write-fault test,
  multi-worker proof or whole-task acceptance is claimed by this planning gate.

### Executed refresh — 09/12/2026

- Offline source: combined TASK-12 + `origin/dev@7351508`, merge commit
  `ec91fb4683c7421ae6fde98170d37dea3cdb9cc2`. This retains the four earlier
  TASK-12 parser/validator worker-isolation files absent from dev. It is **not**
  the exact deployed localhost candidate. Runs used copied Linux sources in
  disposable containers, no external network and synthetic Supabase settings.
- Backend: `python -m pytest tests/security tests/api tests/services
  tests/generation tests/exporter tests/ai tests/test_worker_imports.py -q
  -p no:cacheprovider` — **2548 passed, 4 skipped**, exit 0. This does not include
  opt-in hosted/real-DB acceptance. Frontend: `npm test -- --test-concurrency=1`
  — **1157 passed, 0 failed, 0 skipped**, exit 0.
- Supplemental disposable PostgreSQL 17 run of
  `tests/migrations/test_lazy_generation_window.py`: initially **4 passed,
  1 failed, 7 skipped**. The failing HTTP/review case observed current_slots=0
  rather than 1; a validation-process stop warning was also logged, without
  establishing causation. Unmodified targeted comparison then passed on both
  dev7351508 (1 PASS) and combined ec91fb4 (1 PASS). Do not erase the initial
  failure or claim the full PostgreSQL suite passed from targeted reruns.
  A subsequent unmodified full-file rerun on combined ec91fb4 completed
  **5 passed, 7 skipped** (28.22s). The initial intermittent failure remains
  unexplained; this rerun does not establish a root cause or all-migrations PASS.
- Hosted compatibility preflight used read-only CLI catalog queries, without
  reading `.env`: **30 directly declared function bodies** from migrations
  033–037 matched the current source (final definition wins). Required new
  columns were present; six selected function signatures, security-definer /
  search_path attributes and effective role grants were inspected. The three
  internal focus/attempt/legacy-identity tables have RLS enabled and no direct
  SELECT/INSERT/UPDATE/DELETE grants to anon/authenticated/service_role. This is
  a scoped compatibility observation, not proof of every migration/constraint/
  policy. The standard Supabase migration ledger was absent; no migration was run.
- UI-11 runtime: **dev7351508**, Chrome local A/B persistent profiles at
  1440×900. Existing sessions were distinct; credentials/tokens were used only
  in browser memory. Browser contexts blocked non-GET/HEAD/OPTIONS `/api/**`
  requests. Used the existing exported TASK-12 fixture, without creating data.
  **18 read checks passed**: A/B auth, distinct accounts, draft/completed/Bank
  lists, stable fixture, owner/other session detail, review snapshot, receipt
  and export status. Owner Review returned 423 on the exported fixture; this
  does not verify an editable Review payload. Other-account targets returned 404.
- Initial Export status returned 503 because both mandatory runtime timeouts
  were unset. The owner explicitly selected **RPC30s / Storage120s** for local
  testing. An ignored Compose override applied these values; no `.env` was
  read/edited and no DB setting changed. After backend healthy, owner Export
  status returned 200 and other-account status 404. The override is local only.
- A navigation probe reached Bank, Review, Finalize and Export, with main
  content and no login redirect; Finalize displayed the saved receipt. No
  write request was attempted. This is functional navigation evidence on A,
  **not** screenshot/layout acceptance or A/B navigation equivalence.
- Local ignored receipts/logs: `scratch/task12-refresh-20261209/` (backend and
  frontend logs/exit files, compat/catalog/table-ACL JSON, UI read/navigation
  JSON and the initial/targeted PostgreSQL logs). Raw account IDs, question
  data, tokens, signed URLs and environment files are not published.
- Remaining gates: investigate PostgreSQL intermittency; partial/retry/fallback
  and storage-fault/multi-worker coverage; same-candidate Golden/G1/G2 and group
  freeze. Keep PR73 Draft. No new generation or complete TASK-12 acceptance.

### Product follow-up: validation cold start and timeout classification — 09/12/2026

- After the test-only follow-up, Hùng explicitly requested an end-to-end root
  cause investigation and product fix. This extends the earlier test-only scope;
  no hosted migration, provider call or database repair is included.
- A disposable offline PostgreSQL run used the historical unmodified HTTP test
  and real validation worker. A new natural reproduction failed: source 1's
  worker expired at its 6s fixture budget while the shared job still had about
  593s; SQL saved a failed result with zero successful slots, then dispatched
  source 2. The old test mistook that dispatch for successful persistence. This
  proves the chain for this reproduction, not the exact cause of the earlier
  minimally logged historical invocation. Original failure logs are retained.
- Profiling the real combinatorics fixture identified unnecessary symbolic
  comparison of a resolved answer label (`A`) against numeric option contents.
  `check_distractor_reasonableness` now short-circuits that membership comparison
  only; option count, empty/degenerate choices and duplicate checks remain.
  The historical test with real validation then passed **5 PASS / 7 SKIP**;
  worker observations were about 1.04s and 0.80s, with the first slot committed
  before the second dispatch. These are observations, not performance SLAs.
- Expanded regression exposed a second cold path: the wrong answer `9` for
  `x+1=3` exceeded the default 10s enclosing worker budget. A corrected direct
  profile measured about 14.43s, dominated by imports, including about 5.38s in
  LaTeX parsing. An earlier malformed diagnostic script is excluded as evidence.
  The parser now directly constructs only decimal-integer/single-letter sums
  and differences from a restricted AST. Base/scientific literals, decimals,
  implicit multiplication, powers, functions and LaTeX keep the original parser.
  No evaluation of user Python, budget increase or answer-check bypass is added.
- Worker-budget expiry while the job deadline remains live is now persisted as
  `VALIDATION_TIMEOUT`; actual shared deadline expiry remains `JOB_DEADLINE`.
  [Generation contract](../api/generation-job-endpoints.md#validation-worker-timeout-versus-job-deadline)
  covers accounting and explicit retry. This does not add a detailed error field
  to the Review snapshot or claim that its UI displays this diagnostic code.
- Local environment retest: Docker loaded root `.env` without reading its file
  contents; the prior runtime had used a stale checkout-local file. With the
  temporary timeout override omitted, runtime reported RPC15s / Storage60s,
  backend/frontend healthy and **18/18** read-only A/B assertions passed,
  including owner Export200 / other404. This supersedes the prior local
  RPC30s / Storage120s override only for the current runtime. Recovery startup
  logs reported zero recovered stale jobs and zero scan warnings; read-only
  test requests alone do not prove the application performed no lifecycle writes.
- Final copied-source offline regression: `python -m pytest` on
  `tests/api/test_generation_jobs.py`, `tests/generation/test_ai_batch_integration.py`,
  `tests/generation/test_ai_request_context.py`, `tests/test_worker_imports.py`,
  `tests/ai/test_generation_pipeline.py` and validation `test_process_runner.py`,
  `test_rule_checker.py`, `test_logic_checker.py`, `test_aggregator.py`,
  `test_sympy_evaluator.py`, with `-q -p no:cacheprovider`: **328 PASS**, exit0
  (48.18s; one TestClient deprecation warning). The earlier **275 PASS / 1 FAIL**
  run remains evidence of the second cold path; the first parser follow-up's
  **322 PASS / 1 FAIL** was the newly added test using the wrong boundary's check
  name, corrected to `sympy_evaluator`, without changing its answer assertions.
- Final disposable PostgreSQL17: `RUN_TASK207_REAL_DB_TESTS=1` with
  `python -m pytest tests/migrations/test_lazy_generation_window.py -q
  -p no:cacheprovider`: **8 PASS / 7 SKIP**, exit0 (35.40s). Skips are opt-in
  mock/real Gemini benchmarks; no real provider call was made. The SQL tests
  cover both timeout codes, persisted failure/no fabricated candidate, ordinary
  wake versus explicit retry and quota accounting. They do not replace live JWT
  or PostgREST acceptance.
- Ruff on app/blueprint and changed tests passed; `mypy backend/app
  --ignore-missing-imports` passed all143 source files; `git diff --check` passed.
  Local ignored logs: `e2e-after-fix.log`, `equation-profile-exact.log`,
  `e2e-cas-final.log` and `e2e-cas-pg.log` under the receipt folder above.
- Independent GPT-6.1 Sol High reviewed the four product files and regressions;
  its base-literal and test-boundary findings were fixed. Author and reviewer
  agree that the current code, evidence and documentation are ready to publish
  for peer review; this is not GitHub Approve. Full TASK-12, live generation,
  Golden and frozen-head acceptance remain open; keep PR73 Draft.

### HTTP503 policy and midnight quota implementation — 10/12/2026

- Author continuation on PR73, parent367fdcf, workflowv0.1 proposed /
  INPUT-20261109. Hùng authorized503 failover across eligible keys, dated daily
  flags and the exact unavailable message; remaining implementation details
  were discussed with independent GPT-6.1 Sol High.
- Implement shared-gateway transport failover, process-local Pacific-day flags,
  per-dispatch reservation/observer/concurrency, all503 nonretryable diagnostic,
  and Blueprint local budget `(3 + distinct_key_count) * total_question_count`.
  Preserve source/answer/invariants/prohibitions, three logical repair attempts,
  source360s deadline/420s lease and durable review/generation quota contracts.
  CLI/legacy/PDF are not promised an unlimited/full-pool retry.
- Fix independently reproduced quota undercount across Pacific midnight with
  day-scoped, idempotently released reservation tokens and atomic current-day
  quota transfer at dispatch. No migration or hosted DB operation is needed.
- Stage1 maps only the allowlisted exhausted-pool code (all failed entries) to
  "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau"; mixed errors stay
  generic, accepted retry uses its waiting text, and Continue remains blocked.
- Initial targeted regression90PASS/1deselected (3.62s), before the later
  concurrency/durable-cancel/generation-fallback regressions were added. Ruff
  passed with the repository config; mypy144files passed on the same product
  code before the docstring-only edit. An earlier lint command omitted that
  config and reported1139 unrelated stricter-rule errors; no mass fix was made.
- Final expanded offline suite: `python run-tests.py` runs `tests/ai` and
  `tests/api/test_generation_jobs.py` with pytest `-q -p no:cacheprovider`,
  excluding only the unrelated self-contained resource subprocess test:
  **226 PASS / 1 SKIP / 1 deselected**, exit0,21.22s. The skipped opt-in live
  Gemini case was not run. Tests use fake keys/SDK, disable dotenv reads and
  network, and run in a fresh Docker container with `--network none`, no env file.
  Root's first expanded runner lacked a Python main guard: spawned validator
  workers reran pytest recursively, producing **220 PASS / 6 FAIL** timeouts
  (85.78s). Adding `if __name__ == "__main__"` only to the ignored runner fixed
  this; product/test assertions and validator deadlines were not changed.
  That failed trace is retained in chat tool history, not as a raw log file.
- Final `ruff check app` with repository configuration PASS; `mypy app
  --ignore-missing-imports` PASS,144files. Frontend `node --test
  src/features/stage1-ingestion/sourceIngestion.test.js
  src/features/stage1-ingestion/Stage1SourcePanel.test.js`: **139 PASS**,14.39s.
  `npm run lint` and `npm run build` PASS (22.94s); existing OpenCV browser
  externalization/chunk-size warnings remain. All checks used isolated copies.
- Hùng approved UI-13: actual BlueprintStatusCard browser fixture on visible
  Chrome1440x900. Exact503 text/Continue disabled/no horizontal overflow,
  keyboard Retry replacing stale error, generic non503 failure and ready state
  all passed; zero API/outbound requests and zero page errors. This is not a
  full Stage1 HTTP/controller/E2E check; production-code-to-state mapping is
  covered by the controller tests. Initial fixture startup failed on an invalid
  plugin import path and is kept separately from the final PASS receipt.
- Ignored evidence under scratch/task12-refresh-20261209: `ui13-receipt.json`,
  `ui13-setup-failed-receipt.json`, `ui13-503.png`, `ui13-retry.png`; backend log
  `final-503-backend.log` copied from `/tmp/503audit/final-backend.log` in
  audit container task12-503-audit-be.
  No real Gemini request, environment-file read, migration or app localhost
  reload was performed. Original application containers were left stopped.
  Independent GPT-6.1 Sol High reviewed code/tests, independently read the final
  backend log, verified UI receipt/images, and agrees with the author: no open
  implementation blocker. Frontend command results are author-run evidence.
  This is not GitHub Approve or live E2E acceptance. PR73 stays Draft and its
  pre-existing conflict with dev is not resolved by this implementation.

### Provider failure on the real retry — 10/12/2026

- The user retried localhost after535cdb2; the actual runtime log at01:40:25
  UTC+7 reports extraction failure `API_REQUEST`, with no duplicate_id rule.
  This is a different recorded failure, not evidence that the ID repair itself
  caused the failure or that all possible duplicate outputs are eliminated.
- Gateway APIError mapping discarded the HTTP status. API_REQUEST can represent
  both non-retryable errors and retryable upstream failures; existing logs do
  not identify the historical status. No request/schema/key cause is inferred.
- Add a boundary diagnostic containing only a strict integer HTTP status in
  100..599 (otherwise unknown) and the existing nonsecret credential ordinal.
  Never log SDK messages, bodies, URLs, keys or exception tracebacks. Error
  categories, retries, quota charging, key disabling and public API stay intact.
  Tests cover400/404/500/503/401/403/429 and malformed status/privacy sentinels.
  Final gateway/Blueprint service/producer regression75PASS, exit0,5.79s;
  Ruff PASS. Mypy144 files PASS on the same product code before the added
  unknown-status/401 test cases. No provider call was made by these tests.
- No additional Gemini task is authorized by unused capacity from the earlier
  two-task cap. A real Stage1 retry on the existing failed session needs a new
  bounded authorization; it differs from isolated extraction because successful
  canonical publication and normal request-accounting writes may occur.

### UI-12 bounded real retry — 10/12/2026

- Hùng approved one actual Stage1 retry, capped at3 Gemini requests for the one
  missing source; ordinary canonical publication/accounting was permitted.
  No variant generation, export, migration or source edit was authorized.
- Baseline3548989, existing failed session with3 questions and2 completed.
  The first harness click was blocked by the earlier UI-11 launcher context's
  GET-only API guard: resource responseStatus0/duration16.4ms, no matching
  backend POST/provider log and unchanged failed state on reconciliation.
  Its raw TimeoutError receipt is retained; it is not a production PASS.
  A subsequent independent Chrome setup stopped before clicking because CDP
  storageState omitted the existing auth origin (post_count0). Neither setup
  attempt is counted as an effective production retry.
- Final runner used a separate visible Chrome process, one app auth entry in
  RAM only (no token file/cookie copy/trace/HAR), a context guard permitting only
  one exact-origin/path retry POST, and a fresh owner/state/source-hash check.
  Original A/B Chrome windows were preserved. No environment file was read.
- The runner clicked at02:02:26 UTC+7; the single POST returned202. State moved running2/3 to
  failed2/3 at02:02:57. Gateway logged two APIError warnings with HTTP503 on
  credential ordinals1 and3; final extraction code API_REQUEST, rules empty.
  These warnings are not an exact SDK-call count; the approved bound remains3.
  This retry observed upstream HTTP503 failures; no duplicate_id or local
  validation timeout was reported for this retry. It does not identify the HTTP status of the earlier
  historical failure or establish the provider's internal reason for503.
- Source-question hash stayed equal; the two previously ready entries retained
  their source_revision_id and ready status. This is not a comparison of stored
  Blueprint bytes/revision IDs. UI continued to show preparation failed with
  Continue disabled. No second actual retry or additional Gemini task was run.
- Private ignored receipts: ui12-retry-receipt.json (client-blocked),
  ui12-effective-retry-receipt.json (setup posts0), and
  ui12-effective-retry-v2-receipt.json (actual202 then failed) under the existing
  task12-refresh-20261209 scratch folder. This is a reproduced live failure,
  not successful Blueprint/E2E acceptance. Independent GPT-6.1 Sol High
  verified the receipt/logs and agrees with these conclusions and limits.
  PR73 remains Draft; current dev's
  later source-edit integration is outside this tested3548989 baseline.

### Duplicate-ID preparation follow-up — 10/12/2026

- Runtime2c146e1 emitted `BLUEPRINT_INVALID`, rule `duplicate_id`, at01:25:18
  UTC+7 in extraction. All7 diagnostic/validator files matched the checkout.
  The persisted failed source is still the two-round enterprise question; its
  1540-character input passes source/schema validation. The old invalid output
  was not retained: the exact duplicated identifier/locations remain unknown.
- Static review confirms uniqueness counts `id` declarations globally after
  source assembly; repeated reference strings are legitimate and not counted.
  Source validation precedes extraction. No evidence of an assembly-created
  collision or validator false positive was found. Model/model and model/source
  declaration collisions both correctly fail; neither may be auto-renamed.
- Repair feedback previously supplied only the duplicated ID. It now includes
  at most8 declaration locations per ID, privately in VALIDATION_ERRORS. The
  prompt distinguishes source-owned declarations, AI-owned declarations and
  repeatable reference fields, and requires semantically correct reference
  updates while preserving the source, answer, invariants and prohibitions.
  Prompt version1.0.2/hash changes normally; no schema, retry count, request
  budget, publication/fencing or source identity changes. Logs remain rule-only;
  no raw identifier/output/location is added to the public diagnostic logger.
- Tests cover model/model and model/source collision repair, immutable source
  and invariants/prohibitions, legitimate repeated references, bounded location
  feedback and3 consecutive invalid outputs failing without any Blueprint.
  Repair responses in these tests are mocked. Invariant/prohibition equality is
  asserted against that fixture, not a programmatic freeze or proof that Gemini
  always preserves their meaning. The diagnostic privacy test also verifies
  private locations are dropped from exception details and public logs.
  Targeted Blueprint service/producer/API and standalone CLI regression:
  **133 PASS / 1 SKIP**, exit0,21.84s (one TestClient warning). Ruff PASS;
  mypy144 source files PASS. This is not a new full-backend/hosted E2E result.
- Hùng approved two live extraction-only tasks, each capped3 requests, no variant
  generation/publication/DB repair. Before:2 reservations,42.71s, API_REQUEST then
  one valid response. After:1 reservation,8.74s, one valid response. Both passed
  canonical and math/answer-conflict profile checks; neither reproduced duplicate
  IDs. The second task used the candidate Blueprint package in a separate Python
  process on the existing backend container/runtime environment, not a server
  restart. `Settings(_env_file=None)` was used; no environment file was read.
- Total3 reservations within the6 approved cap; unused capacity does not authorize
  extra tasks. These two successes are not proof that arbitrary Gemini responses
  will always have unique IDs, nor proof of the historical duplicate's exact
  identity. The fix improves private repair guidance; global uniqueness and
  fail-closed behavior remain mandatory. No failed database row was rewritten.

### Additional cold-parser / deadline regression — 09/12/2026

- A final offline run before this follow-up failed2, passed3233, skipped496
  (260.57s): the 50ms transport test did not raise TimeoutError; the legacy
  quadratic aggregator returned rule-only after its CAS process was stopped.
  These failures are retained; passing earlier snapshots does not erase them.
- The first test did not establish SDK entry before its absolute deadline.
  The replacement captures the adapter's real timeout context and expires it
  only after SDK entry, retaining cancellation/no-completed-row assertions.
  Separate pre-expired and deliberately slow-preparation cases assert no SDK,
  no quota, no candidate and JOB_DEADLINE. This demonstrates the alternate path,
  not retrospective proof of the original run's exact dispatch timing.
- The quadratic still required expensive LaTeX startup in the5s CAS budget.
  A narrow direct constructor handles only single-letter, single-variable
  integer polynomials of degree at most2, preserving signs and coefficients.
  Separate numeric tokens, scientific/hex-like literals, repeated powers,
  multiple variables/functions/fractions/braced powers keep the existing parser.
  Tests compare strict LaTeX, reject other syntax and verify correct/wrong roots
  in a cold subprocess without ANTLR. The budgets remain unchanged; complex
  expressions can still time out and must not be reported as verified.
- A first targeted snapshot passed297/failed2 because the test-local asyncio
  proxy omitted CancelledError. That test harness defect was corrected; do not
  report that intermediate run as passing. A superseded full run was stopped
  after the final guard/test edits, not counted as a test result.
- Final copied-Linux-root snapshot: Ruff PASS; mypy144 files PASS;
  `python -m pytest backend/tests scripts/blueprint/tests -q -p no:cacheprovider`
  **3267 PASS / 496 SKIP / 43 warnings**, exit0,155.69s. This includes strict
  LaTeX parity, cold correct/wrong quadratic, pretransport slow preparation,
  in-flight transport cancellation/deadline and per-source diagnostics tests.
  It is offline regression, not hosted SQL/live generation acceptance.

### Blueprint preparation failure investigation — 09/12/2026

- User reported the failed preparation card at67% after running localhost on
  `7df5914` and requested fixes for both the preparation failure and lost cause.
  Read-only owner API inspection found the matching session:2of3 canonical
  Blueprints ready, one failed with historical `BLUEPRINT_PRODUCTION_FAILED`.
  The failed source is the two-round enterprise game-theory example; its exact
  input passes existing offline source/schema checks. This does not prove
  provider output or subject correctness. No credential/environment file was read.
- The previous producer discarded extractor error codes, and artifact validation
  wrapped underlying ToolError; the background log recorded only the exception
  class. The cause of that historical production failure cannot be recovered
  from those records. An older, separate test result is not evidence of this run.
- The diagnostic fix preserves only known cause codes in the existing per-source
  field and logs allowlisted rules plus stage/revision/job. It follows bounded
  ToolError causes without serializing messages, payloads, arbitrary paths or
  IDs embedded in model output. Unknowns stay generic; readiness and source,
  answer, schema, quota, cancellation and publication fencing checks remain.
  Background summaries do not reclassify an item timeout after a slow settlement.
  See [source artifacts contract](../api/source-artifacts-contract.md#production-failure-diagnostics--09122026-follow-up).
- Diagnostic/producer tests cover known/unknown codes, malformed output, secret
  sentinels, real answer-conflict rejection, cancellation, settlement uncertainty,
  partial publication and timeout classification across a later global deadline.
  Latest combined diagnostics/service/API run:88PASS,exit0 (15.25s; one
  TestClient warning), including18diagnostic tests. No provider request was made.
  Ruff passed; mypy passed all144 source files on final code.
  Full offline root suite on the snapshot before the final summary-race change
  completed3234PASS/496SKIP,exit0 (144.91s,43warnings); the final18-test targeted
  run verifies the later change. This is not full-suite evidence for final code.
- Hùng approved one exact-source replay, bounded to3 outbound Blueprint requests,
  without generation/publication/DB repair. The replay used runtime environment
  variables via `Settings(_env_file=None)`; no environment file was read. It
  succeeded in38.12s using2 reservations, with canonical validation and the
  mathematics/answer-conflict profile passing. Only one returned response was
  recorded; the first attempt's reason is unavailable in current metadata.
  Do not infer rate limit, timeout or malformed output from that count alone.
- This replay does **not** reproduce or identify the historical preparation
  failure. The diagnostic fix addresses lost attribution, not proof that the
  original source failure is permanently resolved. No result was published.
- Rechecked the already-committed validator fix against the exact current
  `frontend-latest-backend:latest` runtime image (`sha256:b0e36cda9ba8`),
  isolated with `--network none`,
  using fresh spawned workers and the unchanged default5s CAS/10s overall budget:
  exact source3.791s (answer unsupported, teacher review retained), arbitrary
  unsupported fixture0.924s, false Vietnamese equation1.655s (answer failed),
  correct equation1.668s (answer verified). An earlier English equation probe
  was unsupported and is not evidence of mathematical verification. No AI or
  database was used in these validator checks.
- GPT-6.1 Sol High independently reviewed diagnostics and the committed timeout
  fix; no new blocker found. Keep PR73 Draft; no GitHub approval or full TASK-12
  acceptance is implied. Runtime has not yet loaded the diagnostic changes.

### CI working-directory follow-up — 09/12/2026

- Initial publication `1ba52db` passed five GitHub checks but failed Backend:
  **3192 PASS / 2 FAIL / 519 SKIP**. The new cold-process test could not import
  `app` because CI invokes pytest from the repository root. Its child now uses
  the explicit backend directory derived from `__file__`; the product code and
  wrong/right-answer / no-LaTeX-import assertions are unchanged.
- The other failure was the existing workspace-list performance control:
  health p95 about 191.82ms against 50ms, with all worker and health responses
  200. The two-sample p95 is the maximum observation; the route does not invoke
  the changed validator. This is not sufficient to identify load/noise or prove
  the original performance failure's cause. The 50ms assertion is retained.
- A full offline run from the repository root using `python -m pytest
  backend/tests scripts/blueprint/tests -q -p no:cacheprovider` completed:
  **3217 PASS / 496 SKIP**, exit0 (154.69s,43 warnings), including both failing
  CI cases. A separate root-invoked cold-process test passed (1 PASS,4.42s).
  Raw output stays ignored in `e2e-ci-root.log`; skips remain uncovered and the
  container's available optional dependencies differ from GitHub's environment.
  This retest does not establish the cause of the earlier performance outlier.
  A new GitHub run on the follow-up commit is still required; the earlier
  328-test PASS alone is not repository-root or full-CI evidence.

### Deterministic overlap / timeout regression fix — 09/12/2026

- Test-only follow-up to head `2656b61`; no product, API, SQL, schema or timeout
  budget change. The original intermittent failure remains historical evidence;
  its exact cause has not been proven.
- A controlled local diagnostic made the first validator raise TimeoutError and
  reproduced the original current_slots=0/expected1 assertion. This proves a
  sufficient path: the second SDK call does not establish a successful first
  source commit (it may also be a retry of that same source).
- The HTTP/PostgreSQL overlap test now uses deterministic validation only in
  that test, leaving the shared real-validator fixture unchanged. The barrier
  follows the actual dispatched source ID and verifies the first source's
  successful persisted SQL result before inspecting Review. Both first-pass
  and retry-first-source variants retain the existing Review/focus/approve/
  Finalize/Export assertions and check actual request/quota counts (2 and 3).
- A separate real-PostgreSQL test forces validation timeout: source1 records
  JOB_DEADLINE/attempt1, has no version-question candidate and stays blocked;
  source2 succeeds. The snapshot reports 1 current slot, no approvals and a
  parked lease. An ordinary worker wake consumes no extra quota. Explicit retry
  advances the focus revision, creates no candidate by itself and then completes
  generation with two successful slots and total quota3. No exhausted-attempt
  fallback is invented for a validation timeout.
- Full `tests/migrations/test_lazy_generation_window.py`: **7 passed, 7 skipped**
  (31.30s), exit0 on disposable PostgreSQL17, external networking disabled,
  synthetic Supabase settings and real-AI benchmark explicitly disabled. An
  unmodified full-file confirmation run also completed **7 passed, 7 skipped**
  (25.46s), exit0. Repeated runs are not counted as new unique test cases.
- Regression: `tests/api/test_generation_jobs.py`,
  `tests/generation/test_ai_batch_integration.py`,
  `tests/generation/test_ai_request_context.py`, `tests/test_worker_imports.py`:
  **51 passed** (45.55s), exit0. These retain the real validator coverage.
  `ruff check backend/tests/migrations/test_lazy_generation_window.py --no-cache`
  passed. No timeout increase or relaxed expected slot count was used.
- Independent GPT-6.1 Sol High reviews the implementation and unexpected
  behavior before publication. This fixes an invalid test precondition, not a
  demonstrated runtime bug; it does not complete the live TASK-12/Golden gates.

## Current continuation gate — 04/12/2026 (after Q05 cutover)

- The partial UI-08 receipt below belongs only to historical candidate `2190c0e`
  and its then-current DB/runtime. Q05 subsequently reset/cut over the hosted DB;
  the two old TASK-12 runtime containers were stopped. Do not restart that MVP
  writer against the cutover DB or extend the old receipt using a different pair.
- Current EXT evidence is pinned to FE `75afdb3` / BE `168710f`, separately recorded
  in [the Q05 conversation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7406677006)
  and the [UI-10 checkpoint](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/4d9dbd59cba91891a12ed06d3b3e4d64fec81dfb/docs/tasks/EXT04_BANK_PLAN.md).
  UI-09/UI-10 do not complete TASK-12's fault/security matrix or TASK-13 G1/G2.
- Hùng explicitly chose FE `75afdb3` / BE `168710f` as the new TASK-12 baseline.
  A separate local receipt is reserved at `.artifacts/task12-ext-20261204/`;
  old-case results are not copied into its PASS count. Runtime image hashes match
  the UI-09 pair, EXT is enabled and all four Gemini keys are currently disabled
  (boolean checks only). A/B authenticated profiles were independently verified
  as distinct. Live mutations and results below are separate from this runtime preflight.
- First increment (results below): invalid-signature/malformed/missing auth, fresh A/B
  draft ownership/export-state negatives, and bounded SSE ticket/cursor/replay/
  expiry checks. No Gemini, source confirmation, migration or existing-fixture
  write is required. Execution/results are recorded separately after review.
  Quỳnh's same-candidate Golden requirement must be reconciled before calling
  any result the shared G1 baseline; selection does not itself close G1/G2.
- Accounting remains separate: the historical TASK-12 receipt records one accepted
  generation run (2 questions × 2 versions). UI-10's zero question-generation
  counters do not mean zero Blueprint calls; its source preparation had a maximum
  three-request Blueprint budget, with actual provider count unmeasured. Neither
  the original TASK-12 ten-run ceiling nor UI-10's three-round limit is reset here.
- The bounded main flow and genuine JWT/signed-URL expiry checks below are now
  executed, with a supplemental Auth classifier limitation recorded. Producer
  partial/retry/fallback, ambiguous export/Storage recovery and multi-worker
  coverage remain NOT RUN live. Bounded Storage mutation and direct
  read-ACL observations are recorded below. Keep #73 Draft; these increments do
  not close the full matrix.

### Genuine JWT / signed-URL expiry: executed — 06/12/2026

- Hùng authorized real expiry on the same FE `75afdb3` / BE `168710f`.
  No AI, environment-file read, migration, purge or Storage write; unrelated
  teammate DB writes were allowed. Only the selected synthetic owner/session/
  export object needed to remain unchanged. Tokens/URLs stayed in RAM.
- The initial attempt stopped at `TIMER_OVERDUE_OR_CLOCK_CHANGED` before either
  after-expiry check; its four prechecks do not prove expiry. Its exact receipt
  and checksum remain separately preserved. Cause beyond the timing guard is
  unconfirmed. The authorized fresh attempt passed all four setup controls.
- Original genuine JWT: backend and Supabase Auth both returned 200 before expiry.
  At **06/12 07:28:27 Asia/Saigon**, **91 seconds after actual JWT exp**, the
  unmodified old JWT returned **401 + WWW-Authenticate: Bearer** from the backend.
  A new JWT for the same owner returned **200**. This verifies backend expiry.
- The supplemental direct Auth request returned **403**, with the sanitized
  classifier observation `expiryReason: token_expired`, but no recognized error
  code. Keep that observation **inconclusive**, not expiry PASS. Offline mocks
  reproduce a numeric `code` hiding string `error_code`; the original raw body
  was not retained, so this is a plausible harness cause, not a confirmed actual
  payload. Future classifier logic was corrected and **17 offline checks PASS**;
  this does not retroactively change the live receipt.
- Signed URL: valid before expiry, with original and nonce requests both returning
  the expected **339,175 bytes** and SHA256. At **06/12 07:29:47**, **90 seconds
  after actual signed-token exp**, both the exact warmed URL and an unchanged-token
  fresh `cacheNonce` variant returned **400, InvalidJWT**, with explicit
  `exp_claim_timestamp_failed`. Both responses were CDN DYNAMIC and private,
  no-cache. A newly issued URL for the same object returned **200**, matching the
  original bytes/hash. Artifact metadata and approved preview remained unchanged.
- This proves observed link expiry on this run, not a universal CDN cutoff rule.
  The pre-expiry nonce response was CDN HIT, so a unique query parameter alone
  did not establish origin revalidation. No purge or delete was used to force a
  result. Timer deadlines used actual token exp +90s and both monotonic/wall clocks.
- Final raw receipt: **11 PASS, 1 supplemental Auth check inconclusive/false**;
  harness exit status **1**, overall `pass: false`, with both phases completed
  and no phase exception. Keep that result unchanged. No all-green run or full
  TASK-12 acceptance is claimed, and repeated positive controls are not added to
  the existing **153 unique** assertion total.
- Raw ignored evidence: `.artifacts/task12-expiry-20261206/`, including the
  executed script/classifier copies and receipt checksum. Independent GPT-6.1
  Sol High verified the final receipt, script provenance, preserved overall false
  result and future classifier tests. Author/reviewer agree the two main expiry
  behaviors are verified with the supplemental limitation above; producer
  partial/retry/fallback, ambiguous live export/Storage recovery and multi-worker
  coverage remain untested live. **Keep #73 Draft**.

### Hosted ledger write/RPC ACL and recovery gate — 06/12/2026

- Same pinned FE `75afdb3` / BE `168710f`; no runtime replacement, AI call,
  source migration or environment-file read. Before testing, all **42 public/Storage
  table checksums** matched the application-domain backup baseline. A/B were
  independently authenticated as distinct users; the inspection role's BYPASSRLS
  flag was checked so hidden rows could not produce false unchanged results.
- A fresh random synthetic approved session and its ledger were the only shared
  write targets. The deployed EXT RPC also supports legacy identity mappings;
  this fixture used explicit `identity_kind: ext_default`, avoiding creation of
  legacy mappings. Cleanup was not widened to delete other dependent tables.
- Before live execution, author and independent GPT-6.1 Sol High each ran the
  isolated PostgreSQL 17.11 rehearsal: **20 checks PASS**, including valid positive
  executions of all five mutation actions, identity/collision/deadline guards,
  unexpected incoming-FK rejection, exact cleanup and unchanged nonfixture data.
  Reviewer also checked six read-retry safety scenarios. Only read-only CLI
  queries may retry, at most three attempts; no write request is retried.
- **24/24 new hosted HTTP/invariant assertions PASS**, with a real service-role
  claim as positive control and valid state/token/receipt for each action:

  | Principal | Direct INSERT/PATCH/DELETE (3) | RPC claim/checkpoint/complete/fail/restart (5) |
  |---|---|---|
  | A, owner | 403, SQLSTATE `42501` | 403, SQLSTATE `42501` |
  | B | 403, SQLSTATE `42501` | 403, SQLSTATE `42501` |
  | Anonymous | 401, SQLSTATE `42501` | 401, SQLSTATE `42501` |

  Each denial named the expected table or function. Complete fixture session/
  ledger JSON and all nonfixture table checksums were compared after every probe,
  before reset; all remained unchanged. Parent-first, identity-guarded cleanup
  removed the exact new session/ledger. Final 42-table checksums match baseline;
  no Storage write request was sent and no backup restoration was needed.
- Two earlier attempts remain separate failed evidence: a pre-seed cached-asset
  preflight failure (zero writes/probes), and a 22-case partial run whose next
  post-request CLI inspection was unconfirmed. The latter waited out its dispatch
  window, cleaned its fixture, and was rechecked by a fresh read-only query before a new UUID
  was used. Neither failed attempt is counted as a completed matrix. The final
  24-case run required no read retries and left no uncertain dispatch or cleanup.
- **153/153 cumulative unique live assertions** = prior 129 + these 24; generation
  reservations remain **2/10**. Raw receipts stay ignored/private under
  `.artifacts/task12-ledger-20261206/`; they contain no access tokens, API keys or
  signed URLs. The encrypted pretest backup is private on the owner's Google Drive;
  recovery rehearsals do not imply generic restore support for managed Supabase.
- Independent GPT-6.1 Sol High verified the final receipt, script hashes and
  fresh hosted read-only snapshot: fixture absent and all 42 tables match backup
  and final receipt. Author/reviewer agree this increment is complete; this is
  not GitHub Approve or full TASK-12 acceptance.
  Genuine JWT/signed-URL expiry is executed with the supplemental limitation above. Producer partial/retry/fallback,
  ambiguous live export/Storage recovery and multi-worker coverage remain NOT RUN;
  **keep #73 Draft**.


### Post-cutover ledger ACL regression: isolated PostgreSQL — 05/12/2026

- Continue from `1419a98`; the running FE `75afdb3` / BE `168710f` pair was not
  changed. Added `test_post_cutover_client_ledger_writes_and_mutation_rpcs_denied`
  in `backend/tests/migrations/test_private_export_pg.py` to extend the earlier
  pre-030 SQL evidence through migrations **030, 031 and 032**. These three SQL
  files and the pre-existing test module match the pinned BE commit before the
  test addition. This is a migration/ACL regression, not full EXT writer coverage.
- A successful service-role claim is the positive control: the test operates on
  a real existing ledger row. Owner, foreign user and anonymous PostgreSQL roles
  each attempt direct INSERT/UPDATE/DELETE and all five mutation RPC actions
  (`claim`, `checkpoint`, `complete`, `fail`, `restart`). Each fails at permission
  enforcement, before command payload validation; complete ledger/session JSON
  snapshots remain unchanged after every attempt. An accidental EXECUTE grant
  plus forged JWT role claim is separately rejected by the actual-invoker guard.
- Author and independent GPT-6.1 Sol High each ran the focused test in disposable
  PostgreSQL 15: **1 passed, 24 subtests passed, 22 deselected, 1 warning**
  (`anyio` pytest assert-rewrite). Ruff and diff checks passed. The database and
  network were internal-only, test transport replaced Docker/SQL invocation, and
  settings were synthetic. Both runs removed their exact temporary resources;
  no app container, shared DB, migration on Supabase or environment file was used.
- Re-run using the existing PostgreSQL opt-in instructions below and
  `pytest backend/tests/migrations/test_private_export_pg.py -q -rs -k post_cutover_client`.
  The local SQL-wire adapter is test infrastructure, not hosted JWT/PostgREST proof.
  **Live receipt stays 129/129; generation reservations stay 2/10.** Direct hosted
  ledger writes/mutation RPCs still need a separately approved disposable fixture
  and cleanup path. Genuine expiry stays deferred; #73 remains Draft.

### Storage write ACL: approved disposable ZIP fixtures — 05/12/2026

- Author continuation from PR head `29c6135` (6/6 CI PASS), same pinned FE
  `75afdb3` / BE `168710f`. Hùng explicitly approved six valid synthetic ZIP
  fixtures, nine fresh exact paths for A/B/anonymous × INSERT/UPDATE/DELETE,
  and exact cleanup. All paths belong to one new random subprefix under the
  existing synthetic session; the current export object is outside this allowlist.
- The privileged fixture helper used only the existing backend container's
  service-role credential in process memory. No environment file was read;
  credentials, access tokens and signed URLs were not persisted or published.
  Its transport allows only exact fixture GET/create/cleanup requests and the
  original-artifact positive GET; no SQL, ledger/RPC write or migration.
- Before any write, the original ZIP matched its recorded size/SHA and all nine
  fixture paths were absent. Six ZIPs were created without upsert; three INSERT
  targets stayed absent. Authenticated A/B `/users/me` controls were checked
  before every probe; existing targets also had owner-positive Storage GETs.
  Each probe compared privileged before/after bytes, size and selected object
  headers (`etag`, `last-modified`, `content-type`, `cache-control`).
- **14/14 new assertions PASS; 129/129 cumulative unique live HTTP/invariant
  assertions**, not completed requirements. Actual responses:

  | Principal | INSERT | UPDATE | DELETE |
  |---|---|---|---|
  | A (owner) | HTTP 400, `AccessDenied`, storage 403 | HTTP 400, `AccessDenied`, storage 403 | HTTP 200, empty array, object unchanged |
  | B | HTTP 400, `AccessDenied`, storage 403 | HTTP 400, `AccessDenied`, storage 403 | HTTP 200, empty array, object unchanged |
  | Anonymous | HTTP 400, `AccessDenied`, storage 403 | HTTP 400, `AccessDenied`, storage 403 | HTTP 400, `AccessDenied`, storage 403 |

  All nine targets remained unchanged by client probes. The two authenticated
  DELETE responses prove **functional no-op for these existing fixtures**, not
  explicit permission denial or acceptance of all Storage mutation paths.
- Exact privileged cleanup completed and verified **all nine paths absent**.
  No unresolved mutation, pending cleanup or evidence-save failure remained.
  Original ready-artifact metadata and full finalize preview stayed unchanged;
  no export rebuild or Gemini/Blueprint request. Runtime pins and keys OFF were
  rechecked; generation accounting remains **2/10**.
- The local harness persists reservations and unsettled writes before dispatch,
  stops on unexpected/uncertain outcomes, and has cleanup-only recovery. Cleanup
  still runs if evidence saving fails; an absent read cannot clear an unresolved
  possibly late write. Offline safety checks: **Node 9/9 + Python 11/11 PASS**
  (Python in pinned image, network disabled). GPT-6.1 Sol High independently
  reran both suites and reviewed the harness before live execution.
- Post-run, the same reviewer independently reconciled the 129-case receipt,
  exact responses, unchanged targets, successful cleanup and sanitized checkpoint;
  author/reviewer agree to publish this bounded result. This is not GitHub Approve.
- A post-run conservative HTTP 500/408 guard also keeps a dispatched write
  unresolved. Its offline safety suites passed **Node 10/10 + Python 12/12**,
  independently rerun by the same reviewer. No live rerun was performed or needed:
  actual fixture creates were HTTP 200; client probes were only HTTP 200/400.
- Direct ledger writes/privileged mutation RPCs remain **NOT RUN** and require
  their own disposable fixture/scope; this Storage-only approval does not cover
  them. Genuine JWT/signed-URL expiry remains deferred by Hùng. Partial/retry
  generation, producer fallback, ambiguous Storage faults, multi-worker, G1/G2
  and the remaining full matrix are still open. Keep #73 Draft.

### Direct read ACL: hosted PostgREST/RPC/Storage — 05/12/2026

- PR checkpoint `212c6b9` reached **6/6 CI PASS**, with no new peer conversation
  response at the continuation check. Docker Engine and the two existing EXT
  containers were stopped; restarted them without rebuilding or changing config.
  Exact FE `75afdb3` / BE `168710f` image hashes, EXT enabled and Gemini keys OFF
  were reverified. Legacy MVP containers stayed stopped. Existing isolated A/B
  Chrome profiles were reopened and both identities matched the receipt pins.
- Supabase public origin/key were obtained only from served same-origin frontend
  JavaScript, matched to the authenticated session issuer and memory-only download
  grant origin. Only an unambiguous publishable/anon key was accepted. No
  environment file or service-role credential was read; keys/access tokens and
  signed URLs were not saved in QA evidence or published.
- The independently reviewed one-shot increment passed **14/14 assertions**:
  **115/115 cumulative live HTTP/invariant assertions**, not whole requirements.
  A/B direct PostgREST controls returned 200; the owner's exact synthetic session
  produced one matching row, while B saw an empty result under RLS.
- Direct ledger SELECT on that one session and RPC
  `private_export_ledger_command` with **only `p_action='read'`** returned
  **403 / PostgreSQL `42501`** for both A and B; anonymous returned
  **401 / `42501`** for both. No absent-function/table response was counted as
  ACL acceptance. The pinned SQL read branch performs no DML or row lock; no
  claim/checkpoint/complete/fail/restart or direct table write was attempted.
- Direct authenticated Storage GET for the known fixture object returned
  **200 for A**, with exact downloaded size/SHA matching the verified ZIP.
  This is intentional owner SELECT policy, not a leak. B received HTTP 400 with
  structured `NoSuchKey` / storage status 404; anonymous received HTTP 400 with
  `AccessDenied` / storage status 403. The owner-positive control distinguishes
  cross-owner concealment from an actually missing fixture. These observations
  cover this object/read path, not general Storage mutation ACL or signed expiry.
- An owner download grant and final ready-artifact/preview reads accounted for
  the other three assertions; immutable artifact metadata and full preview stayed
  unchanged. No hosted export-build request, Blueprint/Gemini request, shared-DB
  write or hosted migration. All Gemini keys remained OFF, total generation
  reservations **2/10**. The preflight harness initially reported a generic image
  failure when Docker was off; engine/image/state checks established runtime
  unavailability, not an actual image change or product failure.
- Hùng chose **defer genuine JWT/signed-URL expiry** and finish ACL first. No token/
  URL retention or timed expiry run was started. Signed-expired JWT, actual URL
  expiry, privileged write/object-mutation ACL, partial/retry-generation,
  producer fallback, real Storage outcome faults, multi-worker and G1/G2 remain
  open. Read-denial observations do not imply write ACL acceptance. Keep #73 Draft.
- Independent GPT-6.1 Sol High reconciled the runner, completed 115/115 receipt
  and this documentation; author/reviewer agree there is no blocker to publishing
  this bounded read-ACL checkpoint. This is not full TASK-12 acceptance or GitHub Approve.

### A/B restored: read-only artifact checks — 04/12/2026

- Reopened the existing isolated A/B Chrome profiles; both authenticated reads
  returned 200. Distinct identities were rechecked against the receipt's owner
  pins before any probe. No password or environment file was read; browser
  access tokens were not saved in QA evidence or published.
  This resolves the local CDP prerequisite recorded in the earlier checkpoint.
- Exact FE `75afdb3` / BE `168710f` images and keys OFF were verified before and
  after the increment. PR checkpoint `f60f8c7` reached **6/6 CI PASS**.
- **26/26 new assertions passed**, bringing the separate live receipt to
  **101/101 recorded HTTP/invariant assertions** (not independent requirements).
  Owner lists for PDF/TeX/Markdown returned 200 and exactly matched the verified
  ZIP filenames/sizes. All six owner file downloads returned 200, no-store,
  and byte size/SHA-256 matching the ZIP reference. B's three lists and six file
  requests all returned 404, with no-store and no file payload accepted.
- Filename traversal and a missing filename returned 404; invalid format returned
  422. A fresh owner grant returned 200/no-store with 3600-second TTL metadata;
  its signed URL stayed in memory. The same known synthetic object's unsigned
  public Storage route returned 400, as did a tampered-signature URL. These are
  narrow denial observations, not proof of authenticated Storage ACL, real URL
  expiry, or rejection of a genuinely signed expired token. A signed URL remains
  a bearer capability; cross-account possession was not treated as an ACL error.
- Ready artifact metadata and the full exported preview were unchanged after all
  probes. No export-build POST, new generation, Blueprint/Gemini request, hosted
  migration or shared-DB write was sent. Total TASK-12 generation runs remain
  **2/10**. The previously listed direct RPC/ledger/object ACL, signed expiry,
  producer/fault and G1/G2 gaps remain open; keep #73 Draft.
- Independent GPT-6.1 Sol High reconciled the runner, completed 101/101 receipt
  and this documentation. Author/reviewer agreed there is no blocker to publishing
  this bounded checkpoint; full matrix remains open and #73 stays Draft.

### Earlier continuation: focused offline recovery/security regression — 04/12/2026

- PR head `b576d64` reached **6/6 CI PASS**. No new peer response was present at
  the continuation check. Author mode remains workflow v0.1 proposed +
  INPUT-20261109; scope and the selected FE/BE pair are unchanged.
- Pinned product code from `168710f` was mounted read-only into its backend image;
  TASK-12-only test modules came from this PR (`b576d64`). The product backend
  tree in the local integration checkout matches `168710f`. The focused pytest group ran from
  `/tmp`, with fake Supabase settings and `--network none`, without loading
  environment files or contacting Supabase/Gemini.
- A **single corrected run passed 359 tests**, one deprecation warning. Targets:
  `security/test_w4_negative_baseline.py` and `test_golden_renderer_regression.py`
  from TASK-12; pinned `api/test_generation_stream.py`,
  `exporter/test_private_http.py`, `test_snapshot_r09.py`, and
  `test_private_q01.py`. Coverage includes registered-route auth/fail-closed
  configuration, SSE boundary/cleanup, export unknown-outcome handling, missing-
  solution provenance and unchanged Golden renderer fixtures. This is offline
  HTTP/service/renderer evidence, not hosted JWT/PostgREST/Storage acceptance.
- A disposable **PostgreSQL 15** run passed **10 tests**, with 12 deselected and
  one pytest warning: concurrent claims; atomic complete/replay; upload, complete
  and claim response loss; ambiguous Storage 404; recovery network failure;
  completion rollback; privileged RPC/ledger ACL; restrictive Storage policies.
  Tests use the existing SQL-wire adapter and fake Storage ports, with legacy
  export fixtures explicitly stopping before migration `030`. They do not prove
  the EXT cutover writer, hosted ACL/Storage, or multiple deployed workers.
  The temporary internal network had no published ports; exact temporary
  container/network resources were removed after the run. No shared DB writes.
- Harness history is retained separately: the first focused attempt had 357
  passes and two missing-fixture-path failures; the two Golden cases then passed
  after fixing the mount, followed by the actual consolidated 359-pass run above.
  PostgreSQL setup initially produced 10 errors because the fake Docker transport
  still needed `DOCKER_BIN`; setting its local shim fixed setup. These were setup
  corrections, not product patches or silently relabelled successful attempts.
- Prepared a bounded read-only artifact increment: owner file lists/bytes against
  the verified ZIP, foreign denial, invalid filename/format, unsigned public
  Storage route and tampered-signature denial, with before/after artifact and
  preview checks. Reference hashes and runner were independently reviewed before
  execution. Preflight confirmed pinned runtime and keys OFF, but **both A/B
  Chrome CDP connections were refused**, before the probe latch or any new case.
  Hùng was asked to restore A/B or choose offline-only continuation. This increment
  is **NOT RUN live**; no direct PostgREST/RPC or Storage ACL result is claimed.
- Existing live count remains **75/75 assertions**, total generation runs **2/10**.
  No new Blueprint/Gemini request, export build, migration or environment-file
  read. Logs and prepared runners remain ignored local evidence. Full TASK-12,
  G1/G2 and the previously listed live gaps remain open; keep #73 Draft.
- Independent GPT-6.1 Sol High reconciled both saved logs, the sanitized receipt
  and runner isolation; author/reviewer agreed there is no blocker to publishing
  this bounded checkpoint. Live artifact/ACL checks remain NOT RUN, #73 remains
  Draft, and this is not GitHub Approve or G1/G2 acceptance.

### New EXT baseline: completed bounded main-flow increment — 04/12/2026

- Exact runtime remains FE `75afdb3` / BE `168710f`; no migration, DB reset,
  runtime code patch or old MVP writer restart. The separate ignored receipt has
  **75/75 recorded HTTP/invariant assertions** across the first and new increments.
  This is not 75 independent requirements or a whole-matrix PASS. The earlier
  canonical failure below remains historical evidence, not erased by recovery.
- Hùng authorized one failed-source-only retry with an additional maximum three
  Blueprint provider requests. One retry POST returned 202; the failed row was
  observed progressing to ready, while the previously ready source stayed unchanged.
  Canonical readiness reached **2/2**. Preparation caps are **6 + 3 requests**;
  actual provider-request usage is unmeasured, so neither cap is reported as usage.
  No source reconfirm or second retry was sent.
- Exactly one new generation POST returned 202 for **2 questions × 2 versions**;
  terminal progress was **4/4 generated**: two AI results and two deterministic
  `ORIGINAL_CLONE` results, not producer fallback. The stream was disconnected and
  reopened with a fresh ticket while generation was active; the resumed stream
  reached terminal done. This does not cover partial/retry-generation recovery.
  New reservations 1 + historical 1 = **2/10 total TASK-12 generation runs**.
  All four Gemini keys were disabled after terminal completion; boolean/image
  checks only, no environment-file contents read or logged.
- Synthetic math/key/solution checks were independently reconciled before review
  writes. One AI slot was accepted then reverted to its frozen source; all four
  current slots were accepted. Revert warning and missing-solution placeholders
  remained visible. `parameter_coverage`, `blueprint_equivalence` and
  `solution_reasoning` stayed `unknown`, with teacher review required; manual
  inspection is not an automated validator PASS.
- Finalize preview/matrix identities, question-number sets and public mapping were
  checked with ordering OFF/OFF. Missing revision returned 422 and stale revision
  409 without altering preview. Correct approve was forwarded exactly once and
  committed with upstream 200; its response was intentionally lost. GET receipt
  recovered the same committed revision/mapping, with no approve replay. Receipt
  reread was stable; B could not read receipt/Bank detail (403/404). A committed
  accept replay returned 200, while new accept/revert/shuffle returned 423, without
  changing locked content.
- Concurrent export requests returned **202 + 200**; status became ready. This
  observes accepted concurrent requests, not a measured single compiler invocation.
  B's download-grant request returned 404; A's returned 200 with no-store and
  3600-second TTL metadata. Signed URL remained only in memory. Downloaded bytes
  matched declared size and SHA-256; exported preview content/matrix stayed fixed.
- Offline ZIP verification (network disabled) passed: exactly **9 safe unique
  members**, **8 manifest file checksums/sizes**, and manifest revision independently
  recomputed from locked content/title. Each public code has one combined PDF,
  TeX and Markdown. Question/options/keys and per-question solution sections match;
  the Q06 persisted missing-solution sentinel intentionally renders as
  `Chưa có lời giải` under R09/Q06. The first checker assumed raw sentinel equality
  and failed; it was corrected to check the exact documented display label per
  section, while real solution text remains exact. This was a QA assumption error,
  not an established product defect.
- Author inspected all **4 rendered PDF pages**: each exam is on page 1, with
  matrix/solutions starting on page 2; no visible clipping/overlap in this fixture,
  and Vietnamese/math text is legible. TeX page-break checks also passed. These
  two short synthetic questions do not establish full glyph coverage, Golden,
  physical print/scan/OMR, alternate layouts or long-content pagination acceptance.
- Actual first-round public codes are 101/102 and coincide with internal codes.
  Successful comparison does **not** establish Bank snapshot identity, append/
  remapped-code behavior or G5. Remaining full TASK-12 matrix and same-candidate
  G1/G2 acceptance stay open. Raw receipt/ZIP/PNGs remain ignored local evidence.
- Independent GPT-6.1 Sol High reconciled the 75/75 receipt, artifact size/hash,
  receipt mapping/revision, exact placeholder-checker correction, all four PDF
  renders and this documentation delta. Author/reviewer reached agreement on
  publishing this bounded checkpoint, with no scoped blocker. This is not GitHub
  Approve, full TASK-12 completion, or G1/G2 acceptance.

### Historical first increment (34/34 assertions; superseded by main-flow checkpoint)

- Local API → hosted Supabase/PostgREST, FE `75afdb3` / BE `168710f`. Both
  controlled A/B profiles returned 200 and were distinct. Exact running image
  hashes matched the prior pinned pair; EXT enabled, four Gemini keys disabled.
- Auth **5/5**: missing/malformed/random JWT, modified signature and modified
  `exp` with an invalid signature returned 401 with no profile ID. This does not
  prove rejection of a legitimately signed expired JWT.
- Draft **19/19**: two fresh synthetic A/B sessions, own reads, mutual foreign
  reads, B's foreign session-title write/snapshot/review/preview/export/link/ticket
  issuance denied (403/404); owner draft export/status/link returned 409; invalid
  text ingestion returned 422. A's before/after status/title/source/revision/
  config/versions/counters/Bank draft snapshot was identical. No source confirmed.
- SSE **10/10** on a fresh empty draft: missing ticket 422, random ticket 401,
  wrong-session ticket 401 without consuming it, valid stream 200, single-use
  replay 401, malformed header cursor 422 without consuming the ticket, subsequent
  valid stream 200, future cursor 409, wrong epoch 409, and actual ticket expiry
  after more than 60 seconds returned 401. The 200 responses were event streams;
  streams were cancelled after headers. This is not reconnect-under-generation
  or owner-transfer coverage. Tickets and bearer tokens stayed in browser memory.
- New generation reservations **0**; historical TASK-12 remains **1/10**. No
  Blueprint job, AI call, migration, schema reset, cleanup or existing-fixture
  write. Two fresh test drafts remain for the next increment. Cache headers were not asserted in this increment. Actual cases live in the separate ignored
  receipt; 34 assertions are not 34 independent security requirements.
- The next main-flow increment needs two canonical source questions (at most six
  Blueprint requests, no manual reconfirm/retry) and one 2-question × 2-version
  generation run. Hùng explicitly approved this preparation budget; the
  earlier UI-10 three-request ceiling is not reused. Keys stay off except during that bounded preparation/generation increment.
- Partial/retry-generation, producer fallback/empty solution, ambiguous upload/
  completion/Storage recovery, privileged RPC/ledger/object ACL, signed URL expiry,
  multi-worker, new-baseline generation/review/finalize/export and Golden/PDF visual
  acceptance remain **NOT RUN live**. Old receipts do not close these on this pair.
  Keep #73 Draft and G1/G2 unaccepted. Independent review is reported in delivery.
### Historical preparation failure (resolved by the bounded retry above)

- Hùng approved a separate two-question preparation (at most six provider
  requests) plus one 2-question × 2-version generation. One synthetic ingest and
  one confirm returned 200; no manual retry or reconfirm was sent.
- Authoritative status reached terminal **failed**, completed **1/2**: one
  production row ready, the other failed with `BLUEPRINT_PRODUCTION_FAILED`.
  Both rows were terminal before the backend was recreated with keys disabled;
  image/EXT/key-off booleans were verified. No generation/config/save-destination
  request ran. New generation reservations remain 0; total remains historical1/10.
- This is a failed main-flow preparation, not a successful two-question Blueprint
  acceptance or proof of a specific provider/validator defect. Producer code
  collapses extraction/publication failures to the generic durable code and
  discards extraction diagnostics; the actual cause and provider-call count are
  not recoverable from this receipt. Six is the allowed cap, not measured usage.
- The initial 34 assertions remain 34/34 PASS. Ingest/confirm add two successful
  HTTP observations (36 recorded PASS assertions total); **do not report the
  complete main-flow attempt as PASS**. The separate canonical terminal failure
  is retained in the same receipt's canonicalDiagnostic and current checkpoint.
- At this historical checkpoint, the failed-source-only retry needed Hùng's
  authorization. That authorization and its successful bounded execution are
  recorded above; the old failure remains preserved, not a current pending choice.
- At this historical checkpoint, the authorized single generation was unused;
  it was later consumed exactly once in the main-flow checkpoint above. No second
  generation allowance or automatic Blueprint retry is implied.
## Historical pre-cutover checkpoint — 04/12/2026 (partial live receipt)

- Author: Hùng. This run used candidate `2190c0e9ec83b2b7d40b5156d8eaf8d85f90e683`;
  Compose project `task12-live`, frontend `localhost:3000`, backend
  `localhost:8000`. Controlled A/B browser sessions were manually authenticated
  by Hùng under UI-08. Test API mutations targeted only fresh synthetic sessions;
  this does not constitute an audit of background scanner activity.
- Updated local authorization: Docker Compose may load `.env`; its contents
  must not be opened, read or printed. No environment-file contents, credentials,
  tokens, identities or signed URLs were included in evidence. The earlier
  prohibition on implicitly loading this file is historical, superseded by this
  explicit permission. No direct DB repair, DDL, migrations or EXT activation.
- **Export runtime blocker resolved:** the initial foreign-owner export status
  check returned `503 ERR_EXPORT_UNAVAILABLE`; this was an unavailable runtime,
  not a successful ownership-denial check. A local-only Compose override enabled
  private export, selected `exam-export-bundles`, and supplied RPC/storage
  timeouts of 15/60 seconds. Backend was recreated from the same candidate image.
  Controlled draft snapshots were checked before/after. Subsequent owner draft
  export/status/download-url returned 409, and B's calls against A returned
  403/404 without URLs, with `no-store`. Original 503 evidence is retained.
- **Generation/review live observations:** confirmation produced two ready source
  artifacts; one accepted generation run used 2 questions × 2 versions, with
  ordering OFF/OFF. A duplicate generation request returned 409. SSE reopened
  with a fresh ticket while generation was active and reached 4/4 completed.
  The initial result contained two AI variants and two deterministic original
  clones; clones are not fallback evidence. AI variants retained teacher-review
  warnings/unknown checks. Mathematical answers and solutions were independently
  checked for this controlled QA fixture, without declaring those unknown checks
  passed. One accepted variant was reverted to the frozen source, preserving its
  warning and missing-solution placeholder, then all four current slots accepted.
  Review actions did not increase observed generation/retry counters.
- **Finalize/export live observations:** shuffle replay and preview were stable;
  OFF/OFF content/options/keys/solutions matched the accepted packet. Approval
  replay retained its timestamp. An existing accept action key replayed after
  lock; new accept/revert keys and shuffle returned 423, with locked preview
  unchanged. The approved answers matrix matched preview. Two concurrent export
  requests returned 200/202, followed by ready status; this alone does not prove
  a single compiler invocation. B could not obtain a ready artifact's signed
  link (404); A obtained a no-store, 3600-second grant and downloaded the ZIP.
- **Artifact checks:** downloaded size 339,516 bytes and SHA-256 matched API
  metadata. Nine unique safe ZIP entries matched the exact expected member set;
  all eight manifest file hashes/sizes passed. `w4-export-v2` manifest revision
  matched an independent recomputation from locked display content and title.
  Each of two codes has one combined PDF, TeX and Markdown. Markdown content,
  keys and solutions matched preview; TeX contains the page break before the
  matrix. PDF checks were structural only, not a visual/page-layout acceptance.
- Local-only sanitized receipts and synthetic bundle are under
  `.artifacts/task12-live-20261204/`; runners are under `scratch/tools/`.
  Neither directory is a committed public artifact. The receipt contains 64
  assertions: 63 passed and the original resolved runtime-503 observation.
  These are assertions, not 64 distinct security requirements.
- **Still partial / NOT RUN live:** expired or cryptographically invalid JWT
  cases; exhaustive SSE single-use/owner/cursor negatives; partial generation
  and retry-generation; producer fallback with verified empty solution;
  upload/complete response-loss and ambiguous Storage failure recovery;
  direct privileged RPC/ledger/object ACL attacks; URL expiration/private
  direct-object enforcement; multi-worker race; Golden fixture and PDF visual
  acceptance. Revert with a nonempty placeholder does not close empty-solution
  provenance coverage. No global fault injection was performed. TASK-12 is not
  Done; G1/G2 are not accepted and PR73 is not promoted from this partial receipt.

## Earlier checkpoint — 03/12/2026 (historical)

- **Controlled live scope and AI budget are approved.** Duy's
  [scope confirmation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6146794600),
  reaffirmed in the [worker review](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6153044122),
  permits only controlled accounts' own sessions, API-only retry/faults,
  no direct DB changes, DDL, 031/032, cutover or EXT-04 activation.
  Limit: **2 questions × 2 versions per generation, 10 generation runs per
  person for TASK-12**. Retain candidate `2190c0e`; TASK-13's separate Golden
  budget is not borrowed. Do not ask for this scope/budget again.
- **I-W412-03 received in part:** Quỳnh's
  [G0 handoff](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7346643442)
  and [receipt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/a3897b50d4441e4f0af133b2bbee5c0e5af62ce7/docs/tasks/W4-MVP-13_EVIDENCE.md#g0-live-20261202)
  identify run `w4-task13-20261202-g0-2190c0e-01`: SSE 200, final progress 3/3,
  F5/Resume after export, one generate POST and one export POST. Accepted as
  provider evidence for those observations only. Its Stage 1 Blueprint retry
  is not a generation retry. Disconnect/reconnect during generation,
  partial/retry-generation, fallback live and B's direct ZIP-link issuance
  remain NOT RUN. G1 waits for TASK-12 baseline on the same candidate/runtime/DB.
- **Execution input still missing:** independently usable controlled A/B access
  and verification of the actual runtime against the agreed candidate.
  Hùng requested that environment files not be read; neither `.env` nor
  `abcd.env` is an authorized input to this preparation. Do not start Compose
  or an app that would implicitly load them. Keep credentials, tokens and
  signed URLs out of evidence, GitHub and generated artifacts.

### Next live run sequence (prepared, NOT RUN)

1. Confirm the supplied runtime is candidate `2190c0e`, its DB is the repaired
   DB0 target and EXT-04 remains off. Reuse Đạt's clean-archive instructions;
   do not apply the repair again or substitute current dev. Obtain controlled
   A/B sessions through an explicitly authorized private login/config path.
2. Start a case-level receipt with candidate/runtime/DB references, expected,
   actual, PASS/FAIL/BLOCKED/NOT RUN and generation-run count (initially zero).
   Record anonymous/invalid-token auth and owner-vs-other-user API reads first.
3. Create fresh permitted A-owned fixtures through APIs. Reuse at most a
   2-question × 2-version round for generation/review/shuffle/approve/export
   checks; record pre-approval rejection, lock/conflict behavior, duplicate
   requests and B's denial at the direct link-issuance endpoint. Do not use
   historical session IDs after the cleanup or expose a signed URL.
4. Run only authorized API-level interruption/retry cases; distinguish a
   lost response from a confirmed rejection and account for uncertain AI
   attempts within the 10-run ceiling. If the outcome cannot be reconciled,
   stop that write path and mark it BLOCKED instead of blindly generating again.
   Any visual/browser run still needs its own scoped UI approval.
5. Publish sanitized per-case results and remaining gaps on #73, link accepted
   I-W412-03 evidence, and hand the baseline to Quỳnh for G1. Do not mark the
   complete baseline, G1/G2 or PR Ready from preparation or partial G0 evidence.

### Earlier checkpoint — 02/12/2026 (historical)

- Author Hùng; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Latest local test revision follows merge `deea384` of `dev@4f7e64b` into
  #73. This changes the local regression context, not the hosted candidate.
  No shared DB writes or new live run were performed.
- **DB0 is applied, PASS within its recorded scope, with acceptance limitations.**
  Duy's [hosted receipt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7315841892)
  records candidate `dev@2190c0e9ec83b2b7d40b5156d8eaf8d85f90e683`, repair
  #125 at `379105bc9b26f610026cacb94137ae7a23d0720c`, applied on 01/12 around
  21:41 ICT. Do not rerun the repair, replay 026/031 or reset the shared database.
- Received evidence: SQL postconditions 8/8; Stage 1 confirmation, config,
  generation (2 questions × 2 versions), review 4/4, shuffle, approve, ZIP and
  HTTP PDF download passed. Signed HTTPS download: 200, TTL 3600s, no-store.
  User B received 404 on seven protected endpoints; anonymous session GET 401;
  owner draft DELETE 204; exported-session DELETE 423 with subsequent GET 200.
  These are **provider-reported smoke results**, not Hùng's independent rerun,
  complete TASK-12 coverage, Golden 3-question acceptance or a visual PDF check.
  The initial answer-recognition failure noted in the receipt remains unexplained;
  the successful retry must not be recorded as proof that its cause was fixed.
- Đạt's [full catalog follow-up](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7316210582)
  closes the historical baseline comparison gap: all 13 catalog groups plus
  column ACLs compared, zero changes outside repair; all 110 hosted functions
  match the isolated repaired reference. This does **not** prove writers stopped
  writing data during repair; writer-freeze evidence remains UNVERIFIED.
- No new DDL is needed for the DB0 target defects. Keep EXT-04 disabled until a
  compatible caller/runtime cutover is separately accepted. This receipt does
  not validate newer dev commits or #119/#122/#124. No candidate is newly frozen.
- Đạt's [stack handoff](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7330439862)
  supplies clean-archive Docker build instructions for `2190c0e`, single-process
  worker, image references and export configuration. Accepted for preparation;
  controlled A/B access and Duy's confirmation of the proposed own-session
  writes, API-only faults and AI budget remain pending. No credentials were
  delivered through this document. G0 is **not pending DB0 repair**.
  Quỳnh [received the receipt for G0 preparation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-7316881751),
  The stack instructions have now been received; access and allowed A/B scope
  must be confirmed before execution.
  G1/G2 NOT RUN; #73 stays Draft. No deployment/test ETA is inferred.

### Local CI repair — 02/12/2026

Follow-up for the eight local failures: isolated PDF boundary tests reproduced
5 failures before any model call. Independent cold-import profiling found
`pdf_parser` taking 3.0–4.4 seconds against a 3-second process deadline and
validator pipeline import taking 2.8–5.5 seconds before validation work in the
initial profile (warm runs were faster). Locked
dependencies matched; no cgroup CPU throttling was recorded in that profile.
The implementation moves the unchanged PDF inspector into `services/pdf_inspection.py`
and the unchanged four-tier worker into `validator/worker.py`. Old PDF exports
retain identity. Deadline values, cancellation, cleanup and fail-closed behavior
are preserved. New subprocess tests guard against SDK/blueprint imports in worker
entrypoints; existing boundary and real-process tests provide behavior coverage.
This is internal startup isolation, not a hosted candidate change. Final checks
and independent review are recorded in the publication comment.

After the split, Docker Linux-native/network-none full backend + blueprint run:
**2813 passed, 457 skipped**, with original deadline settings. New import tests
were separately verified **3 passed** from repository root with `PYTHONPATH`
unset. Backend Ruff passed; mypy passed for 137 source files. Independent review
initially observed two batch timeouts under simultaneous diagnostic load;
serialized follow-up and its limits are reported with the published revision.
That independent serialized batch run passed **19/19**, with 12 real workers
finishing in 1.39–1.88 seconds under the unchanged fixture limits. No guarantee
of completion under arbitrary concurrent load is inferred.
Skipped database/live tests remain unverified.

- The merged CI context failed 12 auth cases: disabled EXT-04 metadata/receipt
  routes intentionally return `404 ERR_EXT04_UNAVAILABLE` before authentication.
  The baseline incorrectly expected 401 with the feature gate off. Production
  dependency ordering and the default-off gate remain unchanged.
- The auth inventory now includes `/api/exam-bank`; its fixture enables the
  rehearsal gate to reach the real auth boundary. Separate disabled-gate tests
  require 404 for anonymous/invalid-token calls and verify no auth/DB transport.
- Docker, network disabled, actual merged source with locked `pypdf==7.2.0`:
  security suite plus `api/test_exam_bank.py`: **348 passed**. Independent
  GPT-6.1 Sol High run: **286 passed** for the changed baseline plus Bank API
  suite. Ruff for the changed test passed after import ordering correction.
  Broad backend/blueprint run on the read-only Windows bind mount: **2801
  passed, 457 skipped, 12 failed**, with PDF inspection/validator process
  deadlines (not auth failures). A Linux-native source rerun is recorded in
  the publication comment. These results do not establish a code root cause
  for the timing failures; no production timeout was changed to mask them.
- These are local tests with controlled substitutes at external boundaries;
  they do not validate hosted JWT/PostgREST or complete G0/G1/G2.
- Duy's [test-data cleanup](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7337444746)
  removed prior sessions/artifacts. Create fresh owner-controlled fixtures in
  the approved scope; historical fixture IDs are not usable acceptance inputs.

### Remaining execution after the handoff

1. Record the actual runtime SHA/images, non-secret config, DB repair identity,
   test URL or clean local setup, controlled A/B principals and permitted fixtures.
   If the runtime differs from `2190c0e`, obtain owner compatibility confirmation
   and rerun affected checks; do not borrow the old receipt for the new head.
2. Hùng runs TASK-12 negatives against the confirmed stack: auth variants/SSE
   ticket boundary, cross-user access and signed-link issuance, 409 conflicts,
   423 mutation lock/replay, export before approval, duplicate export and
   fallback/revert provenance. Execute controlled fault/recovery cases only
   within the confirmed scope; record BLOCKED/NOT RUN for unavailable cases.
   A received smoke result is partial evidence for its exact case, not closure
   of the full SEC12 matrix below.
3. Coordinate SSE/F5/resume and Golden UI-to-artifact evidence with Quỳnh's
   TASK-13; share case/run IDs rather than duplicate or assume ownership of
   that task. Clone/Reuse/shuffle-only remain unverified in the DB0 receipt;
   include only the modes selected by the integration owners for this run.
4. Publish expected/actual/status and sanitized evidence for each case; hand
   failures to the module owner. Full PDF inspection/LaTeX recompilation remain
   NOT RUN for the hosted artifact. Any browser inspection needs Hùng's scoped
   approval under the current working agreement. Duy selects the frozen candidate;
   Đạt hands off the actual deployed SHA/stack. Rerun affected security checks
   before final acceptance.

## Integration checkpoint — lịch sử 25/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Đồng bộ `origin/dev@efed79b` vào TASK12 từ `95d957a`, không conflict.
  Candidate đã gồm PR105 Stage3 UI, PR99 recovery marker và PR100 Stage1 UI.
  PR109/110 còn mở và **không nằm trong candidate này**; proposed batching/
  tải file riêng của110 chưa thay contract export của TASK12.
- Delta dev kể từ base tích hợp `ad7c313` chỉ có frontend/docs; backend và SQL
  không đổi. Không chạy lại PG để biến bằng chứng22/11 thành nghiệm thu mới.
  PostgreSQL full chain027/Storage-double trước đó vẫn là receipt có ngày.
- Docker candidate25/11: Ruff PASS; mypy128 files PASS;
  security/API/services/exporter **1349 passed, 2 skipped**,6 cảnh báo, có
  Typst/XeLaTeX thật. Hai module asyncpg thiếu dependency vẫn skip, không phải PG
  hoặc live PASS. Frontend Node22 **607 passed**, lint/build PASS (chunk warning).
- Working delta TASK12 tiếp tục chỉ gồm tests/docs, không đổi production contract.
  Review Đạt273 PASS thuộc `ffeb4f0`, CI5/5 trước đó thuộc `95d957a`; không tự
  gán review/checks đó cho merge head mới. Review độc lập và CI mới ghi tại PR73.
- Chưa có DB0/runtime receipt mới tại handoff chuẩn #101 hoặc Golden #74 so với
  lần tiếp nhận23/11. I-W412-01/02 chưa đủ; I-W412-03 mới nhận kế hoạch, chưa live
  evidence. Giữ PR73 Draft, G0 BLOCKED, G1/G2 NOT RUN; không apply shared DB,
  chọn frozen head thay Duy, bật export hoặc gọi Gemini thật.

## Peer review và tiếp nhận input — 23/11/2026

- Đạt kiểm độc lập đúng candidate `ffeb4f0` (base `ad7c313`): security và
  statistics API **273 PASS**, gồm Golden full/empty, Windows + Typst0.11.1.
  [Review COMMENTED](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6018152739)
  không có finding cần sửa fixture. Không phải GitHub Approve hoặc kiểm lại PG/live;
  số273 của Đạt không cộng với các lượt author/agent bên dưới. CI candidate5/5 PASS.
- I-W412-03: [Quỳnh đã giao kế hoạch kiểm](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/101#issuecomment-7081748500),
  nhận đủ để phối hợp thứ tự SSE/F5/reconnect, partial/retry và fallback riêng.
  **Chưa nhận live evidence**, chưa Accepted/Integrated cho mục tiêu runtime.
  Kế hoạch chạy còn cần runtime/proxy, DB/applied receipts, principals, quota và
  fault scope được xác nhận; ETA TBD. Giữ ID và trao đổi tại handoff chuẩn #101.
- DB0/I-W412-01/02 chưa có receipt/quyết định mới thay checkpoint22/11.
  Chỉ cập nhật tiếp nhận bằng chứng; không đổi contract hoặc tự chọn frozen head.
  PR73 vẫn Draft, G0 BLOCKED, G1/G2 NOT RUN; không apply shared DB/bật export.

## Integration checkpoint — lịch sử 22/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109 (docs baseline `7b7387f`).
  Đồng bộ `origin/dev@ad7c313` vào TASK12 từ `bf04c31`, merge không conflict.
  PR103/104 đã merge: glyph Liberation2 và `w4-export-v2` là code trên dev,
  không còn là dependency chờ merge. Dev cũng có Stage2 PR108 và statistics
  migration027; PR105 Stage3 UI còn là review riêng, chưa nằm trong candidate này.
- Giữ nguyên phạm vi TASK12: negative/security, Golden renderer/bundle oracle và
  snapshot regression; không đổi production contract hoặc áp migration lên DB nhóm.
  Các số ngày20/11 bên dưới chỉ là bằng chứng lịch sử, không tự chuyển sang head mới.
- Sửa fixture auth để giữ dependency graph thật của `get_user_db`: endpoint
  statistics mới xác thực qua dependency lồng này. Override DB bằng Mock cũ làm
  mất bước auth và gây422 giả trong6 ca. Nay guard client factories để kiểm
 401 thật và chứng minh chưa mở DB transport, không đổi code production.
- Docker local candidate22/11: Ruff PASS, mypy128 files PASS;
  security/API/services/exporter **1349 passed, 2 skipped**,6 cảnh báo.
  Hai skip là modules asyncpg thiếu dependency trong image, không là PG PASS.
  Có Typst/XeLaTeX thật. Frontend Node22 **592 passed**, lint/build PASS
  (build còn cảnh báo chunk size). Không cộng các suite chồng lặp.
- PostgreSQL15 disposable internal network: exporter/snapshot/private export/Q01
  **370 passed, 21 subtests passed**, không skip, full migration chain đến027;
  kiểm SQL/RLS/transaction thật, thay JWT/PostgREST bằng SQL transport và Storage
  bằng double. Đây không phải applied receipts DB nhóm hoặc live acceptance.
- Reviewer độc lập **GPT-6.1 Sol High** đã kiểm lại fixture sửa và Golden full/empty
  với compiler thật cùng statistics API: **213 passed**; lượt security/statistics
  rộng hơn **273 passed** (không cộng gộp). Kết luận cuối ghi tại gói review PR73.
- OPS báo ngày21/11 tại [PR74](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-7055801711):
  runtime local `6131352`, ledger và bucket private ZIP50MiB có mặt,
  `PRIVATE_EXPORT_ENABLED=false`, thiếu helper026. Đây là receipt có ngày,
  không phải quan sát DB mới ngày22/11 hoặc nghiệm thu runtime `ad7c313`.
- I-W412-01/02/03 vẫn chưa Accepted cho live run: cần runtime/frozen SHA cùng
  applied receipts, backup/restore và GO; controlled A/B principals, fixtures,
  fault/budget scope và producer SSE. Dùng [DB0 handoff chuẩn](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/101#issuecomment-7027700960)
  để bổ sung phần còn thiếu. G0 BLOCKED; G1/G2 NOT RUN; giữ PR73 Draft.

## Integration checkpoint — lịch sử per-version v2, 20/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109. Tích hợp local candidate
  packaging `8dde84e`, phụ thuộc glyph PR103@3f58c23, vào baseline12 `b4d3d4e`.
  `dev` vẫn `e7e0088`. Đây là candidate chưa merge dev, không phải deployed head.
- Theo yêu cầu mới của Hùng, `w4-export-v2` có mỗi mã một PDF/TeX/MD:
  đề → ma trận đáp án riêng mã → lời giải; PDF/TeX ngắt trang trước ma trận.
  Golden oracle cập nhật chính xác N PDF và tổng3N+3 entries, giữ cả hai fixture
  full/empty, hash/size, revision/session, không duplicate và thêm format v2.
- v2 tạo packaging identity mới; giữ nguyên ledger/object v1, không overwrite.
  Exporter331 PASS (có XeLaTeX thật); PostgreSQL full chain026 **368 passed,
  1 skipped, 21 subtests** trên branch packaging. FE Docker Node22 **560 passed**,
  lint/build PASS. Không cộng các suite chồng lặp.
- GPT-6.2 Sol High đã review layout/identity/FE và recheck F01 cache URL cũ,
  F02 footer trang; không còn actionable finding. Reviewer độc lập chạy PG v1/v2
  **1 PASS**,331 exporter và11 controller; đã kiểm trang/ma trận trên20 tài liệu
  Typst/XeLaTeX. Đây không phải GitHub Approve hoặc live acceptance.
- Combined TASK12 security/API/services/exporter với actual Typst/XeLaTeX:
  **1332 passed, 2 skipped**,6 cảnh báo; Ruff PASS, mypy128 PASS. Hai skip là
  modules asyncpg không có dependency trong image, không phải PASS live DB.
  Reviewer GPT-6.2 Sol High rerun độc lập Golden v2 **2/2 PASS**, xác nhận fixture
  gốc không đổi và oracle đủ3N+3 entries; không có actionable finding.
  I-W412-01/02/03 và G0/G1/G2 vẫn chưa đủ input; giữ Draft, không deploy/activate.

## Integration checkpoint — lịch sử v1, 20/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Tích hợp local `origin/dev@e7e0088` vào head12 `1436bcf`, merge sạch,
  chưa commit/push. PR82/83/91/101 đã merge; candidate có migration026.
- RENDER12-01 đã hết tái hiện trên combined tree: giữ nguyên hai fixture Golden
  (solution đầy đủ/rỗng), bỏ strict XFAIL và bắt buộc compile thành công. Kiểm thêm
  đủ `2N+1` PDF, magic bytes, revision/session của manifest, tập entry và SHA256/
  kích thước từng entry ZIP. **2/2 PASS** với Typst0.11.1. Đây là renderer/bundle
  regression; không phải toàn luồng Golden hay nghiệm thu G0/G1/G2.
- Docker local: Ruff PASS; mypy **128 files PASS**; security/API/services/exporter
  **1325 passed, 3 skipped**, không còn XFAIL, 8 cảnh báo. Skip: hai module asyncpg
  không có dependency trong image kiểm và XeLaTeX. Image kiểm cũ chưa có font fix92;
  kết quả compile thành công không chứng minh glyph được vẽ đúng.
- PostgreSQL15 isolated, full migration chain đến026: exporter/snapshot/private
  export/Q01 **362 passed, 1 skipped** (XeLaTeX), **21 subtests**, 2 cảnh báo.
  SQL/RLS/transaction thật qua test transport; Storage/JWT/PostgREST vẫn là double.
- OPS ngày20/11 đã báo runtime candidate `e7e0088` và private bucket/ledger có mặt.
  Đây là báo cáo có ngày, chưa phải TASK12 live acceptance. Read-back báo thiếu
  `_generation_question_policy` (026); cần applied manifest cùng candidate, backup/
  forward-only GO trước thay đổi DB. Không tự apply DB, bật export hoặc sửa cloud.
- I-W412-01/02/03 còn cần controlled A/B principals, fixtures/fault/budget scope,
  config/applied manifest đầy đủ và producer SSE trên cùng runtime. Giữ PR73 Draft;
  không đánh dấu TASK12 Done. Review độc lập sau thay đổi được ghi bổ sung bên dưới.
- Prospective integration với image fix glyph92 (nhánh riêng, chưa merge/push):
  cùng security/API/services/exporter **1325 passed, 3 skipped**, 6 cảnh báo.
  Golden full/empty đều compile và đủ file; sau review tăng guard kiểm chính xác
  cả TeX/MD/README/manifest, count và duplicate entries, rerun **2 passed**.
  Đã xem PDF exam/solutions/matrix với font mới; không coi compile/PDF magic bytes
  là bằng chứng glyph. Kết quả chi tiết fix92 nằm ở plan của nhánh tương ứng.
- M4/M5 độc lập **GPT-6.2 Sol High**, 20/11: security **256 passed** ở vòng đầu;
  finding F12-01 (thiếu oracle độc lập cho TeX/MD trong Golden) đã sửa bằng exact
  entry/count ở trên và reviewer rerun **2/2 PASS**. Reviewer xác nhận không còn
  finding cần sửa trong phạm vi; đã xem thêm PDF Golden và bộ20 câu với font mới.
  Reviewer không chạy lại PG/live; kết quả author và review không cộng gộp.
  Đây là xác minh local, không phải GitHub Approve hoặc chấp nhận G0/G1/G2.

## Integration checkpoint — lịch sử 18/11/2026

- Author, workflow v0.1 proposed + INPUT-20261109. Đồng bộ `dev@43e1e26`
  (07/#58, 08/#63, Resume/#66 và UI/#84 đã merge; có migration025).
  Merge local sạch, không còn tái hiện conflict GitHub từng báo. PR73 hiện base
  `dev`; giữ Draft cho tới khi compiler và các gate tích hợp được kiểm đủ.
- [Re-review #82](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/82#pullrequestreview-5953968554)
  tại `af0cb4f`: APPROVED cho converter scope. Exporter/security **320 passed,
  1 skipped** (XeLaTeX), Ruff PASS; sáu probe lồng nhau compile thật. Overlay
  converter lên fixture Golden gốc của12 vẫn cho **2 XPASS(strict)**. Đây là
  bằng chứng prospective; #82 chưa merge vào dev khi chụp checkpoint, nên giữ
  strict markers trên nhánh hiện tại. Gỡ sau khi tích hợp và rerun thành công.
- [Review #83](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/83#pullrequestreview-5953968992)
  tại `05d8289`: APPROVED cho preparation/handoff. **24/24 checksum Git blob**
  khớp inventory rehearsal `ad87643`; query chỉ đọc được kiểm tĩnh. Không chạy
  catalog/shared runtime trong lượt này. Inventory final phải tính từ candidate
  chung, gồm025; không coi inventory rehearsal là applied manifest.
- Duy/Đạt đã COMMENT không có finding bắt buộc mới trong baseline12 `5890c05`;
  chưa GitHub Approve hay live acceptance. OPS báo ngày17/11 còn thiếu020 và
  bucket export; đây là quan sát có ngày, không thay read-back hiện tại.
- I-W412-01/02/03 tiếp tục cần common runtime/applied manifest, private bucket/
  ACL/limits, controlled A/B principals và safe fault/budget scope, producer SSE.
  Runtime vẫn disabled. Không apply DB/cloud, không tự merge dependency hoặc
  đổi PR/issue descriptions. G0/G1/G2 chưa được nghiệm thu.
- Kiểm combined tree trên Docker local/Python3.11/Typst0.11.1: Ruff PASS,
  mypy **128 files PASS**; security/API/services/exporter **1289 passed,
  3 skipped, 2 xfailed**, 8 cảnh báo hiện có. Skip: hai module asyncpg chưa
  có dependency trong image, XeLaTeX. Không tính strict XFAIL là Golden PASS.
- PostgreSQL15 isolated + exporter/snapshot/private export: **328 passed,
  1 skipped** (XeLaTeX), **21 subtests**, 2 cảnh báo. Fixture áp full chain
  đến025, gồm SEC12-08, ba Preview parity cases, concurrency/replay/recovery/
  rollback. SQL/RLS thật qua test transport; private PDF/Storage là double.
  Không có thay đổi product/test logic trong lượt sync này.

## Integration checkpoint — lịch sử 16/11/2026

- Author, workflow v0.1 proposed + INPUT-20261109 (`7b7387f`). Đã đồng bộ
  dependency08 `ad87643`, gồm `dev@26af798`: PR49 Preview và PR81/migration024
  đã merge. PR58/PR63 chưa merge; PR73 tiếp tục Draft/stacked trên08.
- Policy hiện hành là [Issue80](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/80):
  nguồn tái sử dụng thiếu lời giải dùng `Không có lời giải cho câu hỏi này.`;
  AI vẫn phải có lời giải validated, mọi câu vẫn cần teacher approval. Ngoại lệ
  empty có provenance của07/08 chỉ còn cần cho dữ liệu lịch sử.
- [Incident75 đã có báo nghiệm thu](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/75#issuecomment-6907435471).
  Không giữ NO-GO cũ làm blocker chung; vẫn chưa có bằng chứng applied020/024,
  private bucket và export runtime của cùng candidate để thay I-W412-01/02/03.
- **RENDER12-01:** overlay riêng converter PR82 `7965b29` lên TASK12 giữ nguyên
  fixture và strict marker: **2 XPASS(strict)** với Typst0.11.1. Cả hai bundle
  đã tạo thành công; đây là prospective compiler proof, không phải PASS của
  nhánh hiện tại hoặc Golden E2E. Không thay fixture, không sửa nhánh Tâm.
- [Review PR82](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/82#pullrequestreview-5920320208)
  yêu cầu sửa F82-01: `alignedat` đưa tham số số cột vào công thức. Giữ nguyên
  hai strict XFAIL ở12 đến khi bản compiler được chấp nhận/tích hợp; sau đó rerun
  và gỡ marker. Runtime vẫn disabled; chưa nghiệm thu toàn luồng hay retarget `dev`.
- Checkpoint phía dưới là lịch sử trước tích hợp; trạng thái producer/incident
  hiện hành theo mục này. Không suy GitHub approval trên head cũ thành xác minh
  head mới; không sửa PR/issue descriptions hoặc apply shared DB/cloud.
- Kiểm lại combined tree: Ruff PASS, mypy **128 files PASS**;
  `pytest backend/tests/security backend/tests/api backend/tests/services backend/tests/exporter`
  với Typst thật: **1286 passed, 3 skipped, 2 xfailed**, 8 cảnh báo hiện có.
  Skip: hai module asyncpg không có dependency trong image, XeLaTeX. Hai XFAIL
  vẫn đúng lỗi compiler hiện tại; không phải Golden PASS. SEC12-08 trên PostgreSQL15
  áp chain đến024: **1 passed, 10 deselected**, 2 cảnh báo; cả ba route trước
  approval không claim/build/upload/sign. Không có thay đổi testcase/product code
  trong lượt đồng bộ này.

## Q01 và checkpoint tích hợp — lịch sử trước dev integration, 16/11/2026

- Author mode, workflow v0.1 proposed + INPUT-20261109 (docs `7b7387f`).
  Baseline hiện tại: merge `2329eaf`, dependency08 `1d61406`, dependency07 `1c01ad3`,
  đồng bộ `dev@a379ec1`. PR73 vẫn Draft/stacked trên nhánh08; không sửa description.
- Q01 của Duy đã chốt; matrix SEC12-17 theo ngoại lệ provenance của07/08, không
  yêu cầu solution cho mọi câu nữa. AI/regenerated vẫn phải có solution; fallback/
  Original Clone chỉ rỗng khi được xác minh. Human approval vẫn bắt buộc.
- Q20 đã chốt local `.artifacts/<run-id>/` ignored; Docker local được dùng cho
  Golden. Không đợi shared evidence store hoặc HTTPS. I-W412-01/02/03 đã Requested;
  runtime/config, actual ledger, controlled principals, private bucket/fault scope
  và producer SSE còn thiếu cho tích hợp thật, không hỏi lại quyết định Q01/Q20.
- **RENDER12-01 / TASK-306 — BLOCKED Golden:** fixture gốc có `\int` hiện gây
  Typst `unknown variable: nt`, cả khi solution đầy đủ và khi rỗng. Đây là lỗi
  đã tái hiện, khác với thiếu input. Converter thuộc Tâm; không sửa nguồn ngoài
  ownership. Test `security/test_golden_renderer_regression.py` giữ nguyên math,
  dùng compiler thật và strict expected failure chỉ cho lỗi này. Lỗi khác FAIL;
  compiler được sửa sẽ XPASS(strict) để yêu cầu kiểm lại và gỡ marker.
- Probe độc lập chỉ trong bộ nhớ: đổi control-word integral thì tiếp tục lỗi
  `dx`, rồi `Oxyz`; sau chuyển cả hai nhóm chữ theo cú pháp Typst thì compile được.
  Đây là chẩn đoán, không đề xuất hard-code thay nội dung đề. Owner cần giải pháp
  xử lý cú pháp có nguyên tắc và regression cho cả hai biến thể Golden.
- Chỉ các fixtures HTTP nhỏ ở08 đã kiểm Typst thành công; test private PG dùng
  PDF/Storage double và source ZIP/manifest thật. Không gọi chúng là Golden PASS.
- Review độc lập gpt-6.1-sol high trên `2329eaf` + delta12: **307 passed,
  2 xfailed**, 3 cảnh báo; không có actionable finding mới trong phần 07/08/12.
  Hai XFAIL đúng RENDER12-01, không phải PASS. PostgreSQL SEC12-08 rerun **1 passed**
  (10 deselected, 2 cảnh báo): unapproved cả ba routes không claim/build/upload/sign.
  Author full security/API/services/exporter: **1.223 passed, 3 skipped, 2 xfailed**,
  8 cảnh báo. Skip: hai module asyncpg không có dependency trong image này và
  XeLaTeX; không suy thành kiểm DB/renderer đã đạt. Ruff pass, mypy128 pass.
  TASK12 chưa Done,
  không apply DB chung (Issue75 NO-GO), không bật runtime hoặc merge PR.

## Phạm vi và kế hoạch (M2)

- Owner: Hùng. Chế độ author; workflow v0.1 proposed + INPUT-20261109.
- Nguồn: [phân công W4](W4_ASSIGNMENT.md), [chi tiết task 12](W4_TASK_DETAIL.md#w4-mvp-12--securitynegative-smoke--frozen-head-regression).
- Baseline lịch sử 15/11: `f74e34c74cfbc2b24f7fb28da02fad02458f896e` + các thay đổi test TASK-12 trong working tree; ngày kiểm 15/11/2026 (UTC+7).
- Nhánh `test/w4-mvp-12-security-baseline` tách từ head task08 trên, **có dependency PR58/PR63 chưa merge**. Draft PR tạm base vào `feat/w4-mvp-08-private-export` để diff chỉ chứa TASK-12; chuyển base về `dev` sau khi dependency merge và kiểm lại phạm vi ảnh hưởng. Không trình bày kết quả này như kiểm `dev` hay deployed head.
- Được làm: thêm test, chạy local/DB tạm, lập bằng chứng và danh sách đầu vào. Không thay product contract, migration, cloud hoặc description PR/issue.
- Thứ tự: đối chiếu coverage → bổ sung khoảng trống HTTP/DB đã có contract → chạy baseline → khi có môi trường, chạy integrated smoke → rerun trên frozen head và giao task13/21.
- Các mốc 12/11 baseline và 14/11 regression trong phân công đã qua; bản này không tự đổi deadline hoặc nhận G0/G1 đã đạt.

## Đầu vào và bàn giao

Bảng này là nơi tổng hợp input TASK-12. Các ID dưới đây đã **Requested** tại [PR73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-6890215490). Requested không đồng nghĩa Delivered/Accepted; ETA và input cụ thể chưa được xác nhận đầy đủ.

| ID | Người cung cấp / nhận | Điều kiện đủ dùng | Hiện có / còn thiếu |
|---|---|---|---|
| I-W412-01 | Duy + Đạt → Hùng | Frozen FE/BE, migration/runtime compatibility | Historical 2190c0e receipt retained. After Q05, Hùng chose FE75afdb3/BE168710f; exact running images verified. Current combined receipts 153/153 unique assertions, bounded main flow, artifact, direct read-ACL, disposable Storage mutation and ledger write/RPC ACL checks completed above; full TASK-12/Golden baseline not accepted. No old MVP writer restart. |
| I-W412-02 | Đạt OPS, Duy auth/RPC → Hùng | Controlled A/B and safe fault fixtures | A/B distinct authentication independently verified; two fresh EXT drafts created and negative matrix passed. Existing scope/budget is not re-requested. Approved bounded preparation (caps 6+3, actual requests unmeasured) and one new generation are completed above; total TASK-12 generation runs 2/10. No migration/direct DB repair. |
| I-W412-03 | Quỳnh SSE, Hùng consumer | SSE/recovery results on one agreed baseline | Historical G0 and UI-08 remain 2190c0e-only. New EXT baseline covers ticket single-use/session/cursor/epoch/expiry (10/10); new generation reconnect is observed in the main-flow checkpoint; partial/retry-generation and producer fallback remain NOT RUN. Quỳnh must align G1 with the selected EXT pair and the eventual full TASK-12 baseline. |
| Q13 / Q20 (ID gốc W4_TASK_DETAIL) | Hùng + Duy + Đạt; người nghiệm thu theo phân công | Chốt nơi lưu, quyền xem, retention/consent và hình thức evidence sanitized | Q20 **Decided/Accepted** theo [Duy 16/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-6904736595): raw ở `.artifacts/<run-id>/` ignored local, commit testcase synthetic và summary sanitized; không cần shared evidence store/HTTPS để chạy Golden local. Không lưu token/link còn hạn; private bucket thật vẫn cần khi kiểm Storage. |

Đầu ra: matrix + kết quả/giới hạn cho Quỳnh (13) và Đạt (21); Duy review auth/RPC. Đạt đã có [review độc lập COMMENT](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-5910075363) trên baseline cũ; đây không phải GitHub Approve hoặc xác minh head mới. Cần rerun/xác minh phạm vi thay đổi trước DoD.

## Ma trận baseline

Local evidence and `BLOCKED live` entries below belong to the historical baseline;
Hùng has not rerun this matrix on the hosted candidate in this documentation refresh.
The received DB0 smoke covers only the exact actions listed in the current
checkpoint above; it does not replace the remaining tests in any whole SEC12 case.

`PASS local` chỉ áp dụng cho lớp được ghi. `BLOCKED live` là thiếu đầu vào để chạy tích hợp, không phải lỗi product đã tái hiện. Mỗi dòng vẫn phải rerun trên frozen head trước nghiệm thu. Test HTTP dùng TestClient/fixture; các ca PostgreSQL dùng SQL thật nhưng thay JWT/PostgREST bằng SQL transport. Không dùng số lượng test để suy ra coverage live.

| Case ID | Action / expected HTTP và invariant | Bằng chứng local | Kết quả local / phần tích hợp |
|---|---|---|---|
| SEC12-01 | Các route session/user thiếu/sai Bearer: 401 + challenge, không gọi DB | `security/test_w4_negative_baseline.py::test_w4_registered_routes_fail_closed_before_database` (30 route-method × 6 input) | PASS local; hosted missing/malformed/invalid signatures previously checked; genuine original JWT now returns 401 + Bearer at exp+91s with fresh same-owner 200 control (06/12 checkpoint); supplemental direct Auth classification inconclusive |
| SEC12-02 | Ticket SSE không tồn tại: 401, không mở stream/lookup owner | Cùng module, `test_w4_unknown_sse_ticket_cannot_reach_owner_lookup` | PASS local; BLOCKED proxy/browser |
| SEC12-03 | User B không đọc session/content của A, không export hoặc xin link tải | `migrations/test_export_snapshot_pg.py::test_real_rls_hides_session_and_every_content_table_from_foreign_owner`; `test_private_export_pg.py::test_http_sql_owner_and_replay_boundary` | PASS SQL/RLS + HTTP/SQL; BLOCKED live identities |
| SEC12-04 | Ownership guard từ chối: 403 khi thấy foreign row; RLS che row: 404; không lộ artifact | `api/test_ownership.py`, `api/test_review_snapshot.py` (403/404); `exporter/test_snapshot_reader.py`; SEC12-03 | PASS local; giữ status theo contract endpoint, không ép mọi endpoint 403 |
| SEC12-05 | Confirm-source revision/key xung đột: 409, không ghi lại hoặc chạy worker trái phép | `api/test_confirm_source.py` (mismatched revision, changed source, idempotent replay) | PASS fixture; BLOCKED deployed RPC/worker |
| SEC12-06 | Generate trùng lúc active: 409, không schedule job mới | `api/test_generation_jobs.py::test_duplicate_state_conflict_does_not_schedule_job` | PASS fixture; BLOCKED producer live |
| SEC12-07 | Sau approval, mutation mới: 423; replay cùng action đã commit trả receipt, không ghi action mới | `api/test_review_rpc_http.py::test_http_action_key_replays_after_lock_but_new_action_is_locked`; PG locked writers / generation fencing | PASS HTTP fixture + SQL locks; BLOCKED toàn chuỗi live |
| SEC12-08 | Trước approval, export/status/download-url: 409; không claim/build/upload/sign, session không đổi | `migrations/test_export_snapshot_pg.py::test_task12_unapproved_http_export_never_claims_uploads_or_signs` | PASS HTTP/SQL; BLOCKED live |
| SEC12-09 | Input sai bị từ chối theo endpoint; không mutation | `api/test_ingest.py` zero-mutation 422; private HTTP body injection 400 | PASS local; không đồng nhất mọi input thành 422 |
| SEC12-10 | Duplicate export/claim race: một build authority, replay ready dùng cùng artifact | `migrations/test_private_export_pg.py` concurrent claims, complete replay, HTTP replay; `exporter/test_private_export.py` parallel request | PASS SQL/service; BLOCKED nhiều worker triển khai thật |
| SEC12-11 | Mất response upload/complete: giữ unknown checkpoint, reconcile; không báo rollback giả hoặc upload mù | `test_private_export_pg.py` response-loss/recovery tests; `exporter/test_private_http.py::test_lost_upload_response_requires_status_reconciliation` | PASS SQL/fake Storage; BLOCKED Storage thật |
| SEC12-12 | Upload lỗi/Storage 404 mơ hồ: không publish ready hay rebuild sai; RPC hoàn tất lỗi rollback ledger | `test_private_export_pg.py` ambiguous404, recovery network, lifecycle rollback; `test_private_export.py` upload failure | PASS SQL/fake Storage; BLOCKED SDK/Storage deployment |
| SEC12-13 | Thiếu config export/service key: fail closed, không mở HTTP client hay tạo privileged client | `security/test_w4_negative_baseline.py::test_w4_incomplete_export_config_never_opens_privileged_transport` (6 cấu hình: disabled, thiếu từng timeout, sai bucket, thiếu URL/key) | PASS local; thiếu service-role trên target chưa kiểm |
| SEC12-14 | Client không gọi privileged RPC/ghi ledger/ghi đè object export được | `test_private_export_pg.py` RPC ACL/forged-role/ledger RLS + restrictive Storage mutation policy; `test_post_cutover_client_ledger_writes_and_mutation_rpcs_denied` extends SQL ACL through 032 | PASS PG policy fixture, including post-cutover real-row DML/mutation-RPC denials and unchanged snapshots; hosted ledger SELECT/read-RPC denial and known-object read isolation verified at 115/115; disposable Storage mutation checks verified at 129/129 (two authenticated DELETEs are proven no-ops, not explicit denials). Direct hosted ledger writes and five privileged mutation RPC actions now verified: 24/24 new assertions, 153/153 cumulative; exact fixture cleanup and 42-table baseline comparison passed (06/12 checkpoint above) |
| SEC12-15 | Mỗi lần cấp link đều kiểm owner; TTL 3600, no-store; bucket private và URL hết hạn bị từ chối | Private service/HTTP tests kiểm reauthorize/TTL/header; SEC12-03 kiểm B không xin link | PARTIAL hosted issuance/known-object read verified; actual signed-URL expiry observed at exp+90s: original/nonce400 InvalidJWT, fresh same-artifact200; not a universal CDN cutoff guarantee (06/12 checkpoint). URL đã cấp là bearer, không kiểm lại user khi mở |
| SEC12-16 | SSE ticket single-use, owner thay đổi 403, stale/future cursor 409/resync, reconnect không leak stream | `api/test_generation_stream.py` | PASS fixture; BLOCKED proxy/browser/Supabase live |
| SEC12-17 | Fallback/revert warning, provenance/flags và thiếu solution phải hiện đúng, không xuất đề sai | `exporter/test_private_q01.py`, `migrations/test_export_q01_pg.py`, `migrations/test_private_export_q01_pg.py`: AI thiếu solution fail closed; fallback/clone rỗng chỉ khi provenance hợp lệ; giữ mục lời giải rỗng | PASS consumer/SQL và Typst fixture; producer code/022 đã tích hợp. **PARTIAL toàn case**: chưa chứng minh toàn chuỗi producer → review → preview → export trên runtime chung |
| SEC12-18 / RENDER12-01 | Fixture Golden gốc phải tạo đủ PDF/TeX/MD/manifest cho cả solution đầy đủ/rỗng | `security/test_golden_renderer_regression.py` (Typst thật, positive assertions và kiểm checksum/entry) | **PASS renderer/bundle local 20/11**; lỗi compiler cũ đã hết sau tích hợp82. Chưa phải Golden E2E hoặc bằng chứng glyph92 |
## Cách chạy lại

Tại root, dùng môi trường backend đã cài dependencies; chỉ dùng test values, không cần API key thật:

```powershell
$env:PYTHONPATH = "$PWD/backend;$PWD/backend/tests/migrations"
$env:SUPABASE_URL = 'https://mock.supabase.co'
$env:SUPABASE_ANON_KEY = 'mock-key'
$env:SUPABASE_SERVICE_ROLE_KEY = 'mock-key'
python -m ruff check backend/tests/security backend/tests/migrations/test_export_snapshot_pg.py
python -m pytest backend/tests/security backend/tests/api backend/tests/services backend/tests/exporter -q -rs
$env:RUN_POSTGRES_MIGRATION_TESTS = '1'
python -m pytest backend/tests/migrations/test_export_snapshot_pg.py backend/tests/migrations/test_private_export_pg.py -q -rs
```

Hai module PostgreSQL yêu cầu Docker CLI (`DOCKER_BIN` nếu ngoài PATH) và image `postgres:15-alpine`; tự tạo container/DB tạm, không nhận URL DB chung. Xem [harness PostgreSQL](../../backend/tests/migrations/README.md). Các suite `services/*real_db*` có opt-in riêng; skip của chúng không phải PASS. Typst/XeLaTeX có thể skip nếu thiếu compiler. Chỉ chạy trên môi trường kiểm soát, không đưa key thật vào command/output.

Trên máy Hùng, baseline dùng Docker image local `export07-backend-check:20261112`, backend mount read-only, network none, fake Supabase settings; PG dùng `postgres:15-alpine` trên mạng Docker internal, SQL transport thay HTTP, không gọi cloud. Harness SQL transport nằm ở scratch local, không phải công cụ bàn giao; lệnh chuẩn ở trên dùng Docker CLI của suite. Image local này không được coi là manifest deployment.

## Kết quả author và việc còn lại (15/11/2026)

- Security suite cuối: **248 passed**, 3 cảnh báo deprecation; gồm **188 checks mới** (180 auth variants + inventory + SSE + 6 missing-config). Log cục bộ ignored `scratch/task12-security-final.log`.
- Security + API + services + exporter trước 6 ca missing-config cuối: **1.173 passed, 3 skipped**, 8 cảnh báo deprecation; log cục bộ ignored `scratch/task12-local-baseline.log`. Sáu ca mới được kiểm trong security run cuối ở trên; không cộng thành một lần run tổng giả định. Các skip không được tính là bằng chứng DB/renderer.
- PostgreSQL + exporter sau khi thêm SEC12-08: **277 passed, 2 skipped, 21 subtests passed**; 2 cảnh báo harness/TestClient, log cục bộ ignored `scratch/w4-08-pg-harness/results.log`. Hai skip là XeLaTeX và preview repository chưa tích hợp; không nhận coverage cho chúng. Ca SEC12-08 mới đạt, không thay RPC/product code.
- Ruff check hai file test đạt. Code sản phẩm không thay đổi nên không chạy lại mypy của app cho thay đổi chỉ test/docs.
- Không commit raw log, signed URL, token, PII hoặc ZIP thật. Chưa có deployment test, Gemini thật, Golden E2E hoặc frozen-head sign-off.
- Baseline này sau đó đã được Đạt kiểm độc lập COMMENT (link ở trên); không suy thành approval/head mới/deployed proof. TASK-12 **chưa Done**, chưa đủ điều kiện xác nhận G0/G1.

Khi nhận đủ input: ghi SHA frontend/backend, manifest migration/config không chứa secret, thời điểm UTC+7 và case-id/request-id sanitized; chạy A positive trước B negative, so state/DB trước-sau. Ghi expected/actual/status cho từng case, lỗi có PR/owner và retest. Request-id dùng giá trị server thực cấp nếu có; không giả định header chưa có trong contract. Evidence có link tải phải xóa toàn bộ URL/query/token còn hiệu lực. Duy/Đạt xác nhận frozen candidate rồi rerun phạm vi liên quan trên đúng head; thay đổi sau đó phải kiểm lại.
