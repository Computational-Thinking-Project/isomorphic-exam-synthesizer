# EXT-04 — Bank consumer (M2)

## Combined integration preparation — 04/12/2026

- Proposed local frontend candidate: branch `codex/ext04-integration-dec04`, combining Bank #124 `5e38435`, Settings #119 `bd723bd` and Preview #122 `959464f`. Backend code is identical to `dev@168710f`; no provider edits or new API contract are introduced. This branch is a reproducible integration proposal, not a replacement feature PR or an accepted deployed candidate.
- Merge resolution retains the existing `authReplay: false` guard and both Settings/Preview 401 regression tests. Both changelog histories are preserved. All feature gates retain their default-off behavior.
- Offline Docker Node 22: **884 frontend tests passed**; lint/build passed (existing bundle-size warning). The source archive contains tracked frontend files and synthetic backend fixtures only; the build uses a copy of Vite config with `loadEnv` removed and `envDir: false`. No environment files were read or implicitly loaded.
- Independent GPT-6.1 Sol High: **88 focused tests passed**; a concurrent four-mutation 401 probe issued one write per action with no replay/refresh, and three recovery GETs shared one refresh without replaying a write. Production code matches the respective input PRs; backend matches `168710f`. Reviewer found no scoped blocker. This does not replace peer GitHub approval or target integration evidence.
- Next, request Quỳnh/Duy confirmation of this exact FE/BE pair and the target manifest/ACL/backfill/caller-drain readiness through the existing Q05 conversation. Đạt supplies the corresponding runtime handoff once the pair is agreed. No shared writer, flag, migration, cleanup or cutover is changed by this preparation. Q05 remains unverified on the target.
- The existing Q05/A09 input records remain authoritative; this checkpoint is not another registry. Integration must cover Settings A/B isolation, reload/default application, Dashboard #133 list/rename, Bank Reuse and Preview/receipt F-018. UI evidence, if needed for a new scope, requires separate user approval. Export G5 and paper OMR acceptance remain with their existing owners.
- TASK-12/G1 stays on the separately approved MVP candidate `2190c0e`. This proposal must not replace it or modify its DB/runtime while those gates run. TASK-12 still needs usable controlled A/B access and runtime verification; scope/budget approval is already received.

## M5 — F03 rename lifetime — 03/12/2026

- F03 from [Quỳnh's review](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#discussion_r4785036800)
  is accepted: a searchable card must not own an uncertain write's lifetime.
  The account-scoped Dashboard now owns per-session rename controllers across
  search, tab and page remounts. Pending and uncertain writes keep their submitted
  name and block another PATCH. Account teardown aborts transport and fences late
  completion; StrictMode cleanup/setup preserves those guards.
- Only a successful list read for the same session, begun after the write settled,
  reconciles it. Reads begun during the write, other pages without that session,
  failed reads and local search never clear uncertainty. No automatic PATCH replay.
- Synced with `dev@7d3c674`, including merged provider #133. Change-log conflict
  retains both histories. Provider source is available; hosted compatibility/Q05
  and gate activation remain separate, unverified steps.
- Hùng approved UI-07: Chrome local 1440×900, fixture only. Pending/lost-response
  search hide/show kept one PATCH and no extra GET. Pending page/filter round trips
  remained locked; after the response was lost, explicit GET restored editing
  without a second PATCH. Initial and reconciled views had no horizontal overflow.
  Five recorded result steps/two captures stay local. This does not prove real
  Supabase/JWT/PostgREST, full entry-layout integration or persistence across F5.
- Author full frontend run: **869 passed**. Independent GPT-6.1 Sol High:
  **20 focused cases passed**, including three separate probes for concurrent IDs,
  settlement ordering and old-lifetime completion. The reviewer inspected both
  UI-07 captures and five result steps and found no remaining scoped blocker.
  Lint/build and final-head CI are reported in the delivery comment.

## Q-BANK-01 consumer — 03/12/2026

- Canonical provider handoff received: #133 at `804b171f15e3be6ce35640c654e800c434537ad4`,
  [Dashboard contract](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/804b171f15e3be6ce35640c654e800c434537ad4/docs/api/dashboard-drafts-contract.md).
  Accepted for implementation, not hosted integration. #133 has since merged into
  `dev@7d3c674`; compatible deployment still requires Q05. No provider code is
  copied separately into this PR.
- Integrates `dev@68d9f31`, retaining Paper Atelier layout and session-entry
  transitions. With Bank enabled, Dashboard requests `bucket=drafts` and optional
  status as an AND-filter; total/pagination are server-owned. Cards/search use
  `display_name`; duplicate names remain distinct by session ID. The gate-off MVP
  list/filter/pagination path is preserved. Bank stays available from the new menu.
- F133-01 accepted in the [provider thread](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#issuecomment-7372005262):
  positive-total out-of-range pages reload once at the last valid page; zero total
  displays empty without another fetch. A second shrink stops with explicit retry.
  List/account lifetimes cancel stale results.
- Rename sends only `new_display_name` to the exact session metadata endpoint;
  printed title, metadata and append destination are untouched. Successful writes
  reread the list. Uncertain failures, including 401, do not automatically replay
  the PATCH; editing is blocked until an explicit reread. Cancel discards unsaved
  text, and unmount aborts/ignores late completion.
- Checks so far: author focused suite **57 passed**; independent GPT-6.1 Sol High
  focused suite **60 passed**, including three added editor recovery regressions.
  Product lint/build passed (existing bundle-size warning). Final full frontend
  **865 passed**. The first full run had one Reuse test using a pre-Paper-Atelier
  dialog selector; it now locates the existing body portal, with unchanged save/
  intent assertions. Final independent disposition is recorded in the delivery comment.
- UI-06 approved by Hùng: local Chrome 1440×900, fixture only, seven scenarios
  covering duplicate names, sparse rename, lost response and explicit reread,
  shrinking/empty pagination, error/retry plus reviewed filter, and Bank navigation.
  Observed Tab from name input to Save with visible 2px outline; no page overflow
  in the initial view or external resources on Bank navigation. Local screenshots
  and harness remain ignored. Fixture auth transport bypasses Supabase; Bank list
  is a fixture. This is not full entry-layout integration, hosted JWT/PostgREST,
  real provider PATCH, Gemini, complete keyboard coverage or Q05 acceptance.

## Provider clarification and UI-05 — 02/12/2026

- Tâm's [RPC/readiness proof](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#issuecomment-7335374859) resolves the previously suspected direct-Stage2 case: actual Reuse creates a draft without a source-confirmation record; its snapshot is `NO_CONFIRMATION`, so the real destination is `confirm_source`. The `draft` + ready combination came from a stubbed provider test, not the actual flow. Preserve the Stage2 guard; no provider fix is requested for that hypothetical case.
- Hùng approved UI-05: Chrome local 1440×900, fixture only. Add/remove/filter preserve comma-containing tags as single array elements. Both `shuffle_only` and `ai_generation` survive Bank → fixture source confirmation → actual Stage2 form, including reload before/after confirmation; radio, confirmation text and config-save payload match the requested mode. Captures show no horizontal overflow or external resources. Keyboard supplement verifies Tab to a tag-remove button with visible 2px outline and Enter removing only that array element.
- Limits: Stage1 confirmation/readiness and backend calls are fixtures; config-save is recorded and generation intentionally stops. No actual Stage1 API, DB commit, Gemini or hosted integration is verified. The original one-Tab capture does not prove keyboard/modal-focus coverage; only the named tag control is verified here. Local harness/screenshots stay ignored. Independent GPT-6.1 Sol High inspected all 16 original captures; this documentation update does not change production code.
- Q-BANK-01 was awaiting the canonical handoff at this historical UI-05 checkpoint; the 03/12 consumer update above supersedes that input status.

## M5 — Bank F01/F02, 01/12/2026 (historical)

- Synchronized through Preview `eac8004` with `dev@62231fe` (merged #112/#114/#121). Gates remain off; no migration or hosted writes.
- F01: after a successful Reuse receipt, persist the requested mode by account and **target** session before clearing the receipt key. Same-tab source confirmation/F5 preserves it. Stage 2 uses it only as the unsaved form default; server config and an explicit teacher choice win. Only confirmed config-save clears intent. Storage failure before navigation retains the original receipt key/body for explicit replay.
- Bank-disabled MVP does not read mode storage. With Bank enabled, an unreadable/malformed intent requires explicit mode selection before the form; it does not silently default to paid AI or misreport a successful session GET as failed.
- F02: edit and filter tags as independent array elements, including commas within a tag. Rename-only remains sparse; no delimiter parsing or migration of existing tags.
- Author verification: Docker Node 22, network disabled, **715 tests passed**, lint/build passed (existing bundle-size warning). Independent GPT-6.1 Sol High verification: **102 targeted tests**; no remaining blocker in the implemented scope.
- At this checkpoint the direct-Stage2 readiness question was open. Provider proof above resolves it as an unreachable stub combination; no change to the existing guard is required.
- Q-BANK-01 accepted for implementation: owner-scoped unapproved drafts filter before count/pagination, stable `created_at DESC, id DESC`, optional status AND-filter; management `display_name` uses `new_display_name` then `title`, rename by ID through metadata PATCH. Printed title and append source Bank name retain their existing semantics. Owner contract/implementation handoff is still needed; this patch does not implement the next Dashboard increment.
- UI-05 was pending at this checkpoint; the actual approved run is recorded above. Prior UI-04 evidence below remains historical. No hosted acceptance or GitHub Approve is inferred.

- Author: Hùng, frontend/integration, per [EXT v3.1](../../Ke-hoach-phan-cong-EXT-v3.1-final.md). Workflow v0.1 proposed + INPUT-20261109. Independent reviewer: GPT-6.1 Sol High; human peer requested from Quỳnh.
- Branch `codex/ext04-dashboard-bank`, based on caller fix `7f4bab2` / dev `34604c5`. Depends on #122; Settings remains #119. No backend/migration/Export packaging changes.
- Providers: Bank #114 `905b10547c0b96982ff71ea3b956581eae031af3`, Reuse #112 `a170111b42c6335b8963f6273668afb93ca1128c`. These are source inputs, not hosted integration evidence.

## Scope and contract

1. Default-off `VITE_EXT04_BANK_ENABLED=true` exposes Bank from Dashboard. `/dashboard?bank_item_id=<id>` opens the exact receipt destination even when outside current filters/page. Read list/detail using authenticated shared HTTP; never select by display name.
2. Server-side AND filters, repeated `tags` query keys, stable server pagination, explicit empty/error/retry states. Metadata nulls are displayed, not replaced with Settings defaults. Duplicate names retain IDs/date/metadata. List/detail stale responses are discarded and transports cancelled on lifetime change.
3. Read original and public-code variants, correct answers/solutions, group Export by exact `session_id`. Display legacy public codes unchanged. Edit only Bank name/tags; never mutate title/metadata/questions or existing exports. An uncertain patch requires reread before further editing.
4. Reuse sends source type, exact version ID when needed, generation mode and one idempotency key. Explicit retry preserves key/body/source-session identity after uncertain outcomes in account+Bank-scoped sessionStorage, including rereads/F5 in the same tab; no automatic POST replay. Restored controls match the saved request even when a version disappears. Malformed or inaccessible storage blocks a new write. An explicit read-only reread can refresh auth without replaying the POST. Confirmed transactional business rejections release the pending request so the teacher can change source; uncertainty, auth failures and idempotency conflicts keep it. `confirm_source` and `analysis` open Stage1, `stage2_config` opens Stage2. These destinations follow provider evidence, not inferred mode. No shuffle/config action is triggered from Bank. Another tab after an uncertain result requires checking Dashboard for the created round.
5. Gate remains off until compatible provider/runtime/DB cutover is verified. Gate-off preserves the MVP session listing; the gated Dashboard increment consumes Quỳnh's canonical draft list/read-write contract above. Filtering one mixed page client-side never substitutes for the server-owned bucket/count.

## Verification and remaining acceptance

Planned: service request/response contracts, repeated tags/IDs/legacy codes, source/mode and next-step handling, uncertain writes, duplicate clicks, stale/detail/account lifetimes; frontend suite, lint/build. UI-04 explicitly approved by Hùng: Chrome local 1440×900, fixture only, duplicate names/filter/pagination/receipt-selection/rename-tags/round Export/Reuse. Keep harness/screenshots local. Record actual results below after execution.

Hosted JWT/RLS/PostgREST, provider HTTP integration, whole EXT flow, migrations and live Gemini remain separate acceptance. A local mock or agent review is not GitHub Approve.

## Actual checks — 01/12/2026

- Docker Node22, network disabled: full frontend `npm test` **684 passed**, `npm run lint` and `npm run build` passed (existing bundle-size warning). Tests cover service identity/provenance, both options formats, legacy codes, StrictMode, same-key replay after reread/remount, malformed/blocked storage, restored/missing-source controls, transactional source rejection, cross-bank editor state and account-switch clearing. `git diff --check` must pass before commit.
- UI-04 local Chrome/Playwright MCP, 13 recorded scenarios: duplicate names/null metadata, server-pagination fixture, selected detail outside page/empty filters, name-only sparse PATCH, tag edit, public/legacy codes and exact-round Export links, version/shuffle Reuse to Stage2, lost-response/F5/read-only reread/explicit same-key+body retry to Stage1. Opening a Bank item focuses its detail heading and scrolls it into view; Tab continues to the management-name input. Screenshots/read-only DOM checks found no horizontal page overflow at 1440×900 and no external resources; the fixture does not establish real database commit/replay or cross-user authorization. No mobile/layout-matrix claim.
- UI-04 found a real cross-bank editor initialization bug caused by mounting old detail under the next bank key before effects; corrected with a bank-ID + refresh-generation envelope and regression test. Independent review also drove options-array support, sparse edits preserving untouched comma tags, storage validation and restored-control consistency. Independent final disposition is recorded with the delivered PR head, not inferred from these checks.

## Integration input still needed

Quỳnh's #133 contract/implementation handoff is received at the pinned head above.
Compatible deployed provider/runtime/DB and Q05 evidence remain necessary before
gate activation. This consumer implementation stays behind the gate and does not
claim complete EXT-04 acceptance or substitute fixture tests for deployed evidence.
