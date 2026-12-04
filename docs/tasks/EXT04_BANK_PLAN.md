# EXT-04 — Bank consumer (M2)

## UI-10 — completed controlled integration, 04/12/2026

- Hùng explicitly approved one synthetic source question, one confirmation and a
  maximum three-request Blueprint job, then keys disabled; shuffle-only limited
  to two versions per round and three fresh rounds. No migration/reset or direct
  database writes. Agents did not read environment-file contents.
- Product pair remains FE `75afdb3` / BE `168710f`. Requests traversed local
  FastAPI to hosted Supabase/PostgREST with controlled A/B accounts; Chrome
  explicitly used 1440x900. This does not validate another target runtime.
- **29/29 recorded API assertions passed**, including polling records; browser
  assertions below also passed. This is not a count of distinct acceptance cases.
- One source-confirmation POST returned 200 and canonical readiness completed.
  The worker budget was at most three Blueprint requests; actual provider request
  count was not independently measured. The same pinned backend image was then
  recreated with all four Gemini key variables empty and verified by booleans.
- One shuffle-only configuration created two source-copy versions and reached
  reviewed with zero question-generation/retry counters. These counters do not
  measure Blueprint calls. No additional source confirmation/retry was performed.
- Real Preview displayed eight null metadata fields as missing information,
  without replacing them with operational subject/grade. The opaque revision and
  proposed mapping matched the successful approval's durable receipt. Exactly one
  approval POST was forwarded, returned 200 upstream, then its response was
  deliberately dropped. The UI recovered via receipt without another POST;
  reload retained the exact Bank/round/version mapping and Bank/Export links.
  Account B could not read the approved receipt or Bank detail.
- Original and version Reuse each created one fresh draft. Both retained eight
  null metadata values despite a different current Settings value, including
  after reload. Both correctly opened Stage1 with `confirm_source`; neither was
  confirmed or generated further. Version Reuse's first 201 response was dropped;
  F5 did not replay automatically, and explicit retry kept the same key/body,
  returned 200/replayed and the same session. Total fresh rounds: three.
- Temporary Settings were restored and verified. One synthetic Bank name/tag UI
  PATCH returned 200; metadata, original source, versions, answer matrix and
  receipt remained unchanged. A comma-containing tag stayed one tag. Matching
  name+tag filters, mismatching-tag empty state, clear filters and single-page
  pagination controls passed; waits observed the corresponding list responses.
- GPT-6.1 Sol High independently reviewed each mutation runner before execution,
  sanitized evidence and the cropped null Preview image afterwards. Final review
  found no blocking product finding or unexpected behavior in the named scope.
- Remaining system-level coverage: generation/approval of reused drafts, append
  concurrency/capacity, multi-page populated Bank, complete F-018 error matrix,
  actual Export G5 and independent target-runtime handoff. These results are not
  full EXT rollout acceptance, TASK-12 completion or GitHub approval.
- UI-09 and earlier sections below remain historical. UI-10 supersedes their
  NOT RUN labels only for the specific positive paths verified above.


## UI-09 continuation — Settings import and Dashboard API

- Same approved FE `75afdb3` / BE `168710f`, local runtime through hosted
  Supabase/PostgREST, controlled A/B. No product-code change, direct DB write,
  migration/reset, source confirmation or retry, or AI endpoint call.
- A one-shot continuation passed **25/25 assertions**: seven confirmed writes
  (three Settings PATCHes, two synthetic draft creates, two Markdown ingests).
  These are assertion counts, not 25 distinct acceptance criteria.
- Settings: required an all-eight-null baseline before mutation; set/read all
  eight synthetic defaults, verified B unchanged, then created and actually
  imported a one-question Markdown exam. Its printable metadata remained separate
  from operational subject/grade (synthetic Physics/grade 10 vs Mathematics/12).
  A sparse `subject: null` PATCH preserved the other seven defaults and the
  existing imported draft. Restoration of all eight original nulls was verified
  by GET; a second draft/import copied nulls, while the first retained its copy.
  B remained unchanged after restoration. Its original Settings baseline stayed
  in memory; raw account identities and credentials were not persisted in evidence.
- A subsequent read-only Chrome reload explicitly used 1440×900 and verified
  all eight Settings inputs empty. It did not inspect printed Preview output.
- Dashboard **API** checks passed for distinct pages with `page_size=1`,
  out-of-range empty items with accurate total/page, a populated `status=draft`
  intersection, a reviewed-filter read, and invalid-bucket rejection. The
  reviewed-filter response was empty; it is not evidence for populated reviewed
  filtering. These checks do not establish browser pagination-control behavior.
- Settings restoration used read/check/PATCH rather than atomic compare-and-swap;
  the test accounts were kept idle. Persisted attempt guards prevent rerunning
  writes after uncertainty. The runner was executed once, with no harness stop.
- Independent GPT-6.1 Sol High inspected the runner before execution and the
  sanitized results afterwards; no blocking product finding in this continuation.
  Separately, 26 pure Settings/session-entry tests passed on Windows Node 26;
  a destination test could not load without `react-router-dom` in that checkout
  and is not counted as passed. Existing final-head CI remains separate evidence.
- **Still unverified:** Reuse null-metadata inheritance, successful Bank/Preview
  and F-018 recovery, printed labels, full A09/Q05 and target-runtime handoff.
  User approval for a separately bounded source-preparation/positive-flow pass
  has been requested in chat and is pending; do not hand this input to another
  owner or call AI by assumption.
  This narrows the remaining checks; it does not redefine A09 as complete.

## Controlled integration execution — 04/12/2026 (UI-09)

- Hùng prioritizes EXT-04. Author mode; workflow v0.1 proposed + INPUT-20261109.
  The code candidate remains frontend `75afdb3bb6505f1dce735818f5fe4cffa6c53098`
  and backend `168710f15654c05f96c77d8284cfd2aab4fa4f22`.
- [Duy's final owner decision](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7403167584)
  reports controlled test-data reset, Storage cleanup and migration 031 complete;
  effective ACL 36/36 and RLS 8/8. Legacy backfill is **WAIVED**, not verified.
  Candidate and cutover approval are decided; do not request them again or replay
  migrations/backfill. These are provider-reported results, not Hùng's independent
  hosted verification. [Quỳnh confirms the pair](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7403438644).
- Stop using the old MVP runtime. Hùng stopped the two local TASK-12 containers
  without deleting containers, volumes or evidence. Prior TASK-12/G0 evidence is
  historical to its original runtime/DB; this EXT pass does not complete G1/G2.
- UI-09 approved explicitly by Hùng in chat: Chrome local 1440×900, real A/B,
  Settings save/reload/isolation, Dashboard rename, Bank/Reuse and Preview/receipt;
  fresh synthetic data only, **no Gemini, DDL, migrations or reset**. Docker may
  load `.env`; agents must not open/read/print its contents. Do not serialize JWTs,
  account identities, original Settings or signed URLs into public evidence.
- Execution order: (1) verify pinned source/backend parity and build configuration;
  (2) prepare a separate local controlled runtime, with both Vite gates compiled
  on and backend EXT enabled, all Gemini keys blanked by local override;
  (3) verify auth A/B and Settings/draft scenarios, restoring only our own temporary
  Settings edits after rereading; (4) run positive Bank/Reuse/Preview only if a
  permitted already-ready fixture is available, otherwise mark those cases NOT RUN;
  (5) independent GPT-6.1 Sol High review of actual evidence and unexpected behavior,
  then publish scoped results in the existing Q05 conversation.
- Guard: confirming/retrying an unready source may call Blueprint AI even for
  shuffle-only. Do not call confirm-source, source-artifacts/retry, regenerate or
  paid generation in UI-09. Do not fabricate ready fixtures by writing the DB.
- The local build is reproducibility evidence only. Đạt's matching build/image
  refs, runtime/target identity and access handoff remain the execution input
  requested in the existing Q05 thread. No target-runtime acceptance, full A09,
  full F-018 or common-use rollout is implied by preparation or empty Bank checks.

### UI-09 observed results — local API through hosted PostgREST

- Separate Compose project `ext04-ui09` built and started healthy on
  `localhost:3000` / `localhost:8000`. Local image IDs: backend
  `sha256:f3f950eb2c41a6c42ac95bcdeb17f416d8c446162d42060fcf0a7000fa8847d0`,
  frontend `sha256:932bfa0d96b21a85de693032ed533109e7af7ac4270b1aef26a622c713c33014`.
  Runtime hashes matched six selected backend source files; the checkout's
  complete backend tree matches `168710f`. Both frontend gates were compiled on
  using a local build configuration; runtime EXT flag was verified true and all
  four supported Gemini key variables were verified empty (boolean evidence only).
  No product-code changes, migration, reset or provider-contract change.
- A/B identity checks passed against the new backend with distinct accounts.
  Both accounts read Settings, owner-scoped draft lists and Bank with no-store.
  Test requests traversed local FastAPI to hosted Supabase/PostgREST; this is a
  local runtime receipt, not acceptance of Đạt's still-pending runtime handoff.
- Settings: a real UI Save sent only `school`; a read confirmed all omitted
  fields unchanged, B's Settings unchanged, and reload retained the value.
  Original school was null; every intentional setup was restored to null and
  verified by GET. A final real Settings reload at 1440×900 also showed the empty
  school input. Original Settings values and identities were not persisted.
  This restoration is a read followed by sparse PATCH, not atomic compare-and-swap;
  test accounts were not edited concurrently by this test.
- API defaults-copy scenario: A1 copied the synthetic school at creation; clearing
  Settings did not change A1. A2 created afterwards received null. B1 is a separate
  fresh B-owned draft. Creation attempts were persisted before POST with no blind
  retry. No source confirmation, retry, generation or regeneration was called.
- Dashboard: A1's UI rename returned 200 with only `new_display_name` in its body.
  A2's single UI PATCH was forwarded once to the server (`maxRetries: 0`,
  `maxRedirects: 0`), returned 200, and its response was deliberately dropped before
  reaching the UI. Uncertainty survived search hide/show; explicit list GET then
  reconciled it without another PATCH. Both names may be identical while IDs stay
  distinct. A2's title/source/config/metadata/counters remained unchanged; A1's
  same projection was unchanged during A2 recovery (not a retained full baseline
  from before A1's first rename). Cross-owner rename/read were denied; B's list
  excluded both A drafts and A's list excluded B1. Repeated foreign negative PATCH
  checks were known rejections, separate from the two successful browser writes.
- Bank: real list API returned zero approved Bank items for A and B. The real
  empty UI rendered successfully. Own unapproved receipt read returned exactly
  `404 ERR_FINALIZE_RECEIPT_NOT_FOUND`; B's receipt read was denied. These are not
  positive Reuse, Preview or durable approved-receipt recovery tests.
- Browser evidence limits: initial Settings save/reload observations used a
  smaller inherited viewport. Later focus, defaults UI setup, Dashboard recovery
  and Bank UI explicitly set/verified 1440×900. Focus recheck showed the expected
  active input, `:focus-visible` and a visible solid outline. An earlier computed
  width >=2px assertion failed under device-pixel rounding; it remains a harness
  diagnostic, not an erased pass or a proven product defect. Capture timeout and
  dynamic-editor locator stops were reconciled without replaying committed writes.
  Read-only capture recovered after bringing Chrome forward. Cropped synthetic
  captures are local. The earlier `settings-restored-school.png` still shows the
  synthetic marker in the mounted form; it does not prove UI restoration.
  `settings-final-null.png` belongs to the later verified reload. No full-page
  visual/zoom/accessibility acceptance is claimed. The sanitized receipt retains
  46 assertions: 45 PASS and the original focus-harness diagnostic; these are not
  46 distinct acceptance requirements.
- **Still NOT RUN:** positive Bank Reuse, approved Preview/F-018 receipt recovery,
  Reuse inheritance including null metadata, full A09 and complete Q05 acceptance.
  A permitted already-ready synthetic Bank fixture is needed for those paths under
  UI-09's no-Gemini boundary. If unavailable, source preparation requires a
  separately agreed scope; do not silently call Blueprint AI or seed the shared DB.
  Đạt's build/target handoff remains requested in the canonical Q05 thread.

## Combined integration preparation — 04/12/2026 (historical proposal)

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
