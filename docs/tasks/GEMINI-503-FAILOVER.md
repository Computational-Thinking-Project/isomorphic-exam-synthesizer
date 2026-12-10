# Gemini HTTP 503 failover — plan and handoff

- Source: Hùng requested an independent 503 PR on 10/12/2026; related to [TASK-12 / PR #73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73), without closing its remaining acceptance work.
- Author mode; branch `codex/gemini-503-failover`, base `dev@f060e0a`; workflow v0.1 proposed / INPUT-20261109. Independent reviewer: GPT-6.1 Sol High; human peer review remains required.
- No weekly reassignment or new deadline is inferred from this fix.

## Acceptance and scope

1. HTTP 503 retires that key until the next Pacific day; later calls skip it, including after an in-flight success. Exhausting eligible keys returns nonretryable `API_SERVICE_UNAVAILABLE`.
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
