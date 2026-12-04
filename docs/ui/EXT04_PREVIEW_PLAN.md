# EXT-04 Preview / Finalize caller — M2

## Synchronization — 04/12/2026

- Integrated `dev@168710f`, including the merged Export G3 and MVP exam-page-count fix. The only conflict was the changelog; both histories are retained. The automatic App merge preserves Paper Atelier routes and the default-off EXT Preview route.
- Offline Docker Node 22: full frontend suite **833 passed**; lint and build passed (existing bundle-size warning). The build used an isolated copy of the Vite configuration with `loadEnv` removed and `envDir: false`; no environment files were copied or loaded.
- Q05/A09 still require a pinned combined frontend/backend candidate and target PostgREST evidence. This synchronization does not enable flags, apply migrations, change the TASK-12 candidate `2190c0e`, or establish hosted/UI acceptance.

## Synchronization — 01/12/2026

- Merged `dev@62231fe` into this branch at `eac8004`; retained both changelog histories. This imports the merged providers, not a deployment or API integration acceptance.
- Docker Node 22 with network disabled: **692 tests passed**, lint/build passed (existing bundle-size warning). Independent GPT-6.1 Sol High diff review confirmed the prior auth replay fix remains intact.
- No new browser run, hosted Supabase/Gemini check or gate enablement. Provider code on this dev head is distinct from the DB0 hosted candidate `2190c0e`.

- Author: Hùng; independent reviewer: GPT-6.1 Sol High under Hùng's authorization.
- Assignment: [EXT v3.1](../../Ke-hoach-phan-cong-EXT-v3.1-final.md), Hùng's request on 29/11/2026. Workflow v0.1 proposed + INPUT-20261109; code base `dev@b19eb0c`.
- Branch: `codex/ext04-preview-receipt`. Settings remains separate in #119. No backend, migrations, Export UI or shared theme changes.
- Inputs: #114 `d70e6ff`, F-018 revision 1 and its [decision](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7225114873); #113 §4 at `624089a` for Bank → Export.

## Implementation and acceptance

1. Preserve opaque Preview revision, metadata, destination and proposed mapping; show them before confirmation. Preview codes are provisional.
2. EXT caller submits `{preview_revision}` to POST finalize/approve. Read GET finalize/receipt before loading a resumed round and after every write outcome, including timeout. Never automatically replay a POST.
3. Receipt is authoritative for committed bank/round/version mapping. A valid receipt displays “Đã duyệt và lưu”, Bank navigation and Export for the exact `session_id`. Legacy receipt revision may be null and its stored codes are preserved, including codes outside the new EXT domain `101`–`999`. Do not infer lifecycle from approval-time receipt status.
4. Only exact 404 `ERR_FINALIZE_RECEIPT_NOT_FOUND` permits reading current session and resuming. Locked sessions without evidence, generic 404, malformed receipt and unavailable/auth failures block mutation and allow read recovery.
5. Dispose transport and ignore results across account/session/unmount. Concurrent approval is guarded. A stale revision requires loading Preview again and another teacher confirmation.
6. Tests: state-machine loss/recovery, access and corruption, stale reads, double confirmation; existing MVP regressions; lint/build. UI-03 authorized by Hùng: Chrome local 1440×900 with fixtures, no Supabase/Gemini, recovery/receipt/mapping/keyboard/focus.

## Q05 rollout boundary — provider delivered, integration pending

The original caller used #114 `d70e6ff`, whose HTTP route still called the MVP writer. Provider #114 now delivers the HTTP cutover at `905b10547c0b96982ff71ea3b956581eae031af3`: with `EXT04_REHEARSAL_ENABLED`, the route requires `preview_revision` and calls the trusted Bank writer; without it, a JSON approval request fails closed. This is reviewed source delivery, not a deployed integration result.

`VITE_EXT04_FINALIZE_ENABLED` is therefore **false/unset by default**. Set to `true` only on an integration build whose backend HTTP cutover has been delivered and verified. This is a caller implementation gate, not a backend capability claim. Quỳnh owns body validation, the trusted writer/receipt response and error/replay behavior; Duy/Quỳnh coordinate migration/ACL/cache and old-writer cutover under Q05. Never enable this flag merely because Preview has a revision.

Bank navigation carries `bank_item_id` in the Dashboard query; selecting the Bank item remains a dependency on the upcoming Dashboard/Bank consumer. Export navigation already uses the existing session route. No Export package state is created here; Bội Anh/Đạt retain the packaging-key/config/reload implementation.

## Handover status

- Implemented: caller/service adapter, durable receipt recovery and saved-result view, default-off route gate; existing MVP route remains the default. Known capacity/target/input failures retain actionable Vietnamese feedback; recovery errors do not expose raw transport text.
- Verified locally on 29/11: Docker Node 22 `npm test` **651 passed**, `npm run lint` and `npm run build` passed (existing >500 kB bundle warning). New tests cover controller recovery and HTTP/Preview contracts. `git diff --check` passed.
- UI-03 verified through project-local Playwright MCP/Chrome at 1440×900: Preview metadata/destination/provisional mapping, confirmation, saved result, committed response loss, uncommitted response loss, stale revision, saved/legacy reload and unavailable receipt. No horizontal page overflow or external transport in those fixtures; write scenarios issue one POST and read recovery never replays it. Modal Tab/Shift+Tab trapping and Escape return passed; Tab focused the saved-result Bank and Export links. Enter activation and actual Bank destination selection were not tested. Source copies match the reviewed branch; fixture/screenshots/tools remain local.
- Independent GPT-6.1 Sol High review included unexpected behavior and asynchronous lifetime checks. Findings were corrected before handover; final disposition is recorded with the PR SHA, not inferred from tests alone.
- Not integrated: delivered HTTP write route with this caller, target Supabase/JWT/PostgREST, migration rollout, complete Bank navigation, live Gemini or whole EXT flow.
- No deployment ETA is implied by a local caller SHA. Q05 and I-EXT-05 remain in their provider PR conversations; this file is not a replacement input tracker.
- Consumer acceptance: [I-EXT-05](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7258020391). Provider write-boundary request: [Q05](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7258020750).

## M5 — PR #122 F01/F02, 01/12/2026

- F01: EXT approval sets `authReplay: false`; the shared Axios interceptor refuses replay for that request. Receipt GET recovery retains normal auth refresh. A confirmation issues one POST even when a 401 follows a committed write; another POST requires another explicit confirmation after recovery.
- F02: receipt-not-found keeps the full current session and uses the same `sessionDestination` as Dashboard. Blueprint readiness, configured/failed/partial-generated cases are preserved; unknown statuses show a notice without a guessed link.
- Synchronized with `dev@34604c5`; the changelog conflict retains both histories. No provider implementation is imported by this synchronization.
- Verification: Docker Node 22, network disabled, full frontend suite **665 passed**, lint/build passed (existing bundle-size warning). The independent GPT-6.1 Sol High reviewer passed **59 targeted tests**, and removing the F01 guard in a disposable copy reproduced two POSTs in both committed and uncommitted cases. Reviewer found no remaining F01/F02 blocker; this does not replace Quynh's GitHub verification or Approve.
- No new visual, hosted API/DB, Gemini or end-to-end acceptance is claimed. UI-03 evidence above predates this repair.
