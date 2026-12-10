# Gemini HTTP 503 failover — plan and handoff

- Source: Hùng requested an independent 503 PR on 10/12/2026; related to [TASK-12 / PR #73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73), without closing its remaining acceptance work.
- Author mode; branch `codex/gemini-503-failover`, base `dev@f060e0a`; workflow v0.1 proposed / INPUT-20261109. Independent reviewer: GPT-6.1 Sol High; human peer review remains required.
- No weekly reassignment or new deadline is inferred from this fix.

## Acceptance and scope

1. Superseded by the recovery policy below: HTTP 503 uses transient cooldown rather than Pacific-day retirement.
2. Every SDK attempt reserves its own quota and caller budget/permit. Deadline, cancellation, authentication and quota errors retain their semantics. Pending reservations remain safe across midnight and repeated release.
3. Blueprint keeps three logical extraction/repair attempts with a bounded `(3 + distinct_key_count) * question_count` dispatch allowance. Other consumers retain their budgets and may stop earlier.
4. Stage 1 shows the agreed Vietnamese message only for failed items all carrying that code. Reload restores the message; retry sending/unresolved takes priority; Continue remains blocked until ready. Preserve dev source editing and S03 Canvas.

No timeout/parser/duplicate-ID change, migration, hosted rollout, real AI call or TASK-12 historical evidence is included. Existing PR #73 and localhost runtime are not changed. `.env` is neither read nor copied.

## Implementation and contract

Gateway → Blueprint budget → existing producer error persistence → controller/card → regression and browser fixture. The canonical policy and limits live in [source-artifacts contract](../api/source-artifacts-contract.md#http-503-failover-policy--10122026), including process-local flags, hard limits and accounting semantics.

No external input is missing for this scoped implementation. Human reviewers must confirm the shared-gateway policy and consumer contract before merge. The independent agent's agreement does not replace GitHub Approve.

## Verification

- Offline Linux Docker, no network/credentials, dotenv disabled before imports: backend AI suites plus generation-job and source-confirm/retry API tests **272 passed, 1 skipped** (opt-in real Gemini), **1 deselected** (unrelated subprocess resource-isolation test).
- Stage 1 controller/component and S03 Canvas tests: **154 passed**, including retry sending/unresolved precedence and Canvas preservation.
- `ruff check app`, `mypy app --ignore-missing-imports` (142 files), frontend `npm run lint`, `npm run build` and `git diff --check`: PASS. Build has existing OpenCV/browser and chunk-size warnings.
- UI-14 approved scope: actual BlueprintStatusCard/S03 Canvas fixture in local Chrome, viewport 1440×900. Six checks PASS: exact message/Continue blocked/no horizontal overflow; reload; keyboard retry; sending/unresolved precedence; generic failure; ready enables Continue. Zero API/outbound requests and browser errors. Controller reload is separately covered by unit regression; browser fixture does not mount the full application.
- Independent GPT-6.1 Sol High review: no code blocker found after checking the complete diff, unexpected behavior, test evidence and UI-14 receipts/screenshots. Historical wording was narrowed to the observed upstream 503 failure; author and independent reviewer agree to publish this scoped Draft PR. Test totals above are author-run results; the independent reviewer inspected source, tests, docs and UI receipts/screenshots. No deployed integration or live Gemini verification claimed.


## Gemini 503 recovery - 10/12/2026

- Author mode; user-authorized implementation on `fix/gemini-503-recovery`,
  base `dev@484facff6cc76c7ba49e9672b2ca32b773ca8fd2`; workflow v0.1 proposed.
- Supersedes daily retirement from PR #160. A 503 extends a separate monotonic
  `unavailable_until` by the existing cooldown (default 30s), preserving longer
  rests and independent 429/quota state. Success cannot clear it.
- Fail fast when all non-disabled credentials cool down; retry after expiry on
  the same running gateway. No automatic cooldown wait or new retry layer.
- Bound 503 dispatches per `generate_content()` by credential count, including
  single-key pools and cooldown expiry during failover. Keep SDK attempts=1,
  budgets, observers, permits, concurrency, deadlines and error codes.
- Safe warnings distinguish provider 503 (model, key number, cooldown), cooling
  pool (cooling/disabled counts) and exhaustion (attempt count/limit).
- Scope: gateway, gateway/service/producer tests, API contract and change log.
  No model, config, producer implementation, database, frontend or Azure change.
- Producer partial retry/reload tests use an in-memory repository and service
  fixture; gateway/service recovery uses mocked SDK and fake clock. Hosted
  PostgreSQL, browser progress, live Gemini and deployment remain unverified.
- Independent peer review, GitHub CI and production acceptance remain pending.


### Recovery validation (author-run, local Windows)

- Python 3.14.8 with `PYTHONUTF8=1`; mocked Gemini SDK/fake monotonic clock,
  no live Gemini calls. This is not the Linux/Python 3.11 CI environment.
- Before gateway changes: the four new recovery/bounded-failover cases failed on
  the baseline. After implementation: `python -m pytest tests/ai -q` reports
  **204 passed, 1 skipped** (opt-in live Gemini smoke).
- `python -m pytest tests/api/test_confirm_source.py tests/generation -q`:
  **502 passed**. Initial generation failures were Windows default encoding;
  rerunning with UTF-8 passed without changing unrelated generation code/tests.
- Final boundary/fixture cleanup: `python -m pytest tests/ai/test_gateway.py
  tests/ai/test_blueprint_producer.py -q`: **69 passed**. Cooldown is checked just
  before expiry and at expiry; partial retry uses the same session/source revisions.
- `python -m ruff check app`: **PASS**. `python -m mypy app
  --ignore-missing-imports`: **PASS**, 144 source files. `git diff --check`: **PASS**.
- Commands above run from `backend` except the Git check. Results were recorded
  before commit/push/PR creation. Merge, release-branch update and Azure/production
  changes are outside this handoff; peer approval and CI remain pending.
