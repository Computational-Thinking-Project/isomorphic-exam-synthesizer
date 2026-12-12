# Review reconciliation and solution-set validation

Source: two bug reports supplied by the owner on 2026-12-12. Workflow v0.1 proposed / INPUT-20261109. Author implementation; reviewer TBD.

## Acceptance
- Recover uncertain Accept/Reject/Revert using the original key and payload; retain confirmed outcomes independently of snapshot errors.
- Preserve account/session guards, optimistic Accept and fresh-snapshot finalize gates.
- Restore unresolved operations after same-tab reload without credentials or exam content in storage.
- Parse finite sets with comma/semicolon separators without changing tuple/interval semantics.
- Verify complete solution sets for supported full-root questions and preserve single-root semantics.
- Keep parser safety, timeout, fallback and quota policies.

## Commit sequence
1. Plan and Draft PR.
2. Review reconciliation with receipt replay and regression tests.
3. Same-tab operation restoration and tests.
4. Finite-set parsing and tests.
5. Complete equation solution verification and tests.
6. Generation integration/diagnostics and actual validation evidence.

## Verification
Run frontend review tests, lint/build; backend validator, generation and review regressions, Ruff and mypy. Record unavailable integration environments explicitly. No production changes or deployment.

## Status
Implementation pending. Product checks not yet run. No independent approval claimed.

## Implementation evidence (2026-12-12)
- Draft PR: https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/176
- Backend: finite set parser, complete solution comparison, one-root semantics and bounded failure diagnostics implemented.
- Verified: Logic Checker 38 passed; solution-set regressions 16 passed; generation pipeline 102 passed; exact comma-set real-validator integration 1 passed; review API/service/snapshot/receipt suites 135 passed; Ruff and mypy passed.
- Integration regression uses real CandidateValidator and fixture persistence callback; actual SQL AI_RESULT persistence not verified.
- Real PostgreSQL review integration: 4 skipped (environment unavailable).
- General SymPy subprocess suite encountered a Windows timeout after 47 passing tests; not claimed PASS. Deterministic worker-context solution tests passed separately.
- Frontend checks and final handoff are recorded below when complete. Independent GitHub approval remains pending.
- Frontend final: Stage3 129 passed; operation store 2 passed; lint and production build passed (OpenCV externalization/chunk-size warnings).
- Native workers handled separate backend/frontend packages; primary inspected diffs and reran targeted backend tests, lint/typecheck and frontend lint/build. Worker model/usage not reported by runtime; no external delegation.
- Browser manual checks and live DB/production evidence remain unverified. Keep Draft pending review and full subprocess-suite/environment follow-up.

## Final findings F176-01 / F176-02 / F176-03
- F176-01: eb3d6892 restores original scalar MCQ fixtures (including cold quadratic) and passes the whole option context to designated-answer/distractor checks. Explicit set requests remain complete-set checks; mixed/unsupported structures return UNSUPPORTED. Legacy helper calls without options retain membership semantics for scalar answers; production MCQ callers supply all options.
- F176-02: 1b7f9ba4 adds reactive persistence failure state, independent mutation/replay/finalize blocking and safe read/validate/merge/write retry. Unreadable recovery records are preserved.
- F176-03: 3c57c960 shares response identity validation across initial/replay/restoration; requires Accept/Revert session_id, preserves replacement/legacy Revert, and validates Reject regenerated_from_id. HTTP/database schema unchanged. Existing slot-scoped snapshot lookup retained.
- PASS: Stage3 133; storage 3; aggregator + solution-set files 59; original condition controls/cold fixture 3; generation pipeline + real-validator integration 126; review API/service/receipt 113; Ruff/mypy; frontend lint/build.
- FAIL (local environment): full validator command reached 178 passes then Windows WinError 6 subprocess handle failure. This is not a full-suite PASS; CI result must be checked separately.
- SKIPPED: real PostgreSQL integration 4 tests (isolated DB unavailable).
- NOT_RUN: browser E2E and actual PostgreSQL persistence. Docker local engine unavailable (dockerDesktopLinuxEngine pipe missing). No production checks claimed.
- Delegation: native workers handled F176-01 and F176-02; primary inspected edits, checked contracts, ran review suites/store/lint/typecheck and integrated separate commits. Runtime model/usage not supplied. No external delegation.
- Independent re-review requested on PR; author evidence is not independent acceptance. No approve, merge or deploy.

## Re-review remediation (2026-12-12, post-`7a46d620`)
- F176-01: `verify_question_math()` now classifies explicit `Giải [phương trình]` stems as `all_solutions` and evaluates explicit full-set/single-root stem semantics before inspecting `options`; only ambiguous stems infer scalar vs complete-set mode from the full option context. Restored `Giải phương trình $x^2-5x+6=0$` (`2` -> `FAILED`) and complete-set fixtures in `test_solution_sets.py` and `test_sympy_evaluator.py` while keeping restored scalar MCQ regressions.
- F176-02: Added `Boolean(persistenceError)` to `disabled` on `[data-review-inline-approve]`, `[data-review-card-regenerate]`, and `[data-review-card-revert]` in `Stage3ReviewPage.jsx`, and expanded `Stage3Review.test.js` assertions for all 4 storage failure modes, successful snapshot GET non-unlocking, post-recovery enablement, and single-replay behavior (`write exception`).
- F176-03: `validateReviewResponse()` in `reviewOperationStore.js` now requires Revert `status` in `['approved', 'pending_review']` (rejecting missing/invalid status) and treats Reject `session_id` as optional while rejecting mismatched/empty values when present, matching `ReviewActionResponse` and `RegeneratedQuestionResponse` without schema changes. Updated `reviewOperationStore.test.js` and `Stage3Review.test.js` mocks and negative tests.
- Local verification:
  - PASS: `test_solution_sets.py` + `test_aggregator.py` + `test_logic_checker.py` (99 passed); targeted `test_sympy_evaluator.py` (5 passed); `test_ai_batch_integration.py` + `test_review_api.py` + `backend/tests/services` (339 passed, 11 skipped); `test_w4_ops.py` (9 passed); `ruff check` (all checks passed); `mypy backend/app --ignore-missing-imports` (0 issues in 145 files); frontend `npm run lint`, `npm run build`, `Stage3Review.test.js` + `reviewOperationStore.test.js` (136 passed), full `npm test -- --test-concurrency=1` (1268 passed), and Windows runtime asset check (1 passed).
  - FAIL (local environment): `sympy.parsing.latex.parse_latex` smoke test and 15 `test_sympy_evaluator.py` LaTeX-parser tests (`antlr4-python3-runtime` missing locally); `test_backend_resources_are_self_contained_without_repo_docs_or_scripts` (`OSError: [WinError 50]` on Windows sandbox subprocess `cwd=tmp_path`). Full `pytest backend/tests scripts/blueprint/tests` reported 3754 passed, 926 skipped, 16 failed (authoritative Linux/ANTLR4 result delegated to GitHub Actions CI).
  - SKIPPED: 11 DB/PostgreSQL-gated backend review/service tests in local environment without isolated DB.
  - NOT_RUN: browser E2E, actual PostgreSQL `AI_RESULT` persistence, and local Docker Compose (`dockerDesktopLinuxEngine` unavailable).
