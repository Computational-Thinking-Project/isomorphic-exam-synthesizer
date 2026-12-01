# EXT-04 — Bank consumer (M2)

## M5 — Bank F01/F02, 01/12/2026

- Synchronized through Preview `eac8004` with `dev@62231fe` (merged #112/#114/#121). Gates remain off; no migration or hosted writes.
- F01: after a successful Reuse receipt, persist the requested mode by account and **target** session before clearing the receipt key. Same-tab source confirmation/F5 preserves it. Stage 2 uses it only as the unsaved form default; server config and an explicit teacher choice win. Only confirmed config-save clears intent. Storage failure before navigation retains the original receipt key/body for explicit replay.
- Bank-disabled MVP does not read mode storage. With Bank enabled, an unreadable/malformed intent requires explicit mode selection before the form; it does not silently default to paid AI or misreport a successful session GET as failed.
- F02: edit and filter tags as independent array elements, including commas within a tag. Rename-only remains sparse; no delimiter parsing or migration of existing tags.
- Author verification: Docker Node 22, network disabled, **715 tests passed**, lint/build passed (existing bundle-size warning). Independent GPT-6.1 Sol High verification: **102 targeted tests**; no remaining blocker in the implemented scope.
- Open integration input for Tam/Quynh: Reuse may return `next_step=stage2_config` while the target remains `draft`. The existing Stage 2 draft/readiness guard is deliberately preserved; do not claim direct routing is integrated. Proposed resolution: return `confirm_source` until the normal source-confirmation contract establishes readiness, unless the owners define another authoritative ready-state handoff.
- Q-BANK-01 accepted for implementation: owner-scoped unapproved drafts filter before count/pagination, stable `created_at DESC, id DESC`, optional status AND-filter; management `display_name` uses `new_display_name` then `title`, rename by ID through metadata PATCH. Printed title and append source Bank name retain their existing semantics. Owner contract/implementation handoff is still needed; this patch does not implement the next Dashboard increment.
- UI-05 requested from Hùng, not executed until approved. Prior UI-04 findings/screenshots below are historical; they do not verify these changes. No hosted acceptance or GitHub Approve is inferred.

- Author: Hùng, frontend/integration, per [EXT v3.1](../../Ke-hoach-phan-cong-EXT-v3.1-final.md). Workflow v0.1 proposed + INPUT-20261109. Independent reviewer: GPT-6.1 Sol High; human peer requested from Quỳnh.
- Branch `codex/ext04-dashboard-bank`, based on caller fix `7f4bab2` / dev `34604c5`. Depends on #122; Settings remains #119. No backend/migration/Export packaging changes.
- Providers: Bank #114 `905b10547c0b96982ff71ea3b956581eae031af3`, Reuse #112 `a170111b42c6335b8963f6273668afb93ca1128c`. These are source inputs, not hosted integration evidence.

## Scope and contract

1. Default-off `VITE_EXT04_BANK_ENABLED=true` exposes Bank from Dashboard. `/dashboard?bank_item_id=<id>` opens the exact receipt destination even when outside current filters/page. Read list/detail using authenticated shared HTTP; never select by display name.
2. Server-side AND filters, repeated `tags` query keys, stable server pagination, explicit empty/error/retry states. Metadata nulls are displayed, not replaced with Settings defaults. Duplicate names retain IDs/date/metadata. List/detail stale responses are discarded and transports cancelled on lifetime change.
3. Read original and public-code variants, correct answers/solutions, group Export by exact `session_id`. Display legacy public codes unchanged. Edit only Bank name/tags; never mutate title/metadata/questions or existing exports. An uncertain patch requires reread before further editing.
4. Reuse sends source type, exact version ID when needed, generation mode and one idempotency key. Explicit retry preserves key/body/source-session identity after uncertain outcomes in account+Bank-scoped sessionStorage, including rereads/F5 in the same tab; no automatic POST replay. Restored controls match the saved request even when a version disappears. Malformed or inaccessible storage blocks a new write. An explicit read-only reread can refresh auth without replaying the POST. Confirmed transactional business rejections release the pending request so the teacher can change source; uncertainty, auth failures and idempotency conflicts keep it. `confirm_source` and `analysis` open Stage1, `stage2_config` opens Stage2. These destinations follow provider evidence, not inferred mode. No shuffle/config action is triggered from Bank. Another tab after an uncertain result requires checking Dashboard for the created round.
5. Gate remains off until compatible provider/runtime/DB cutover is verified. This phase does not replace the existing MVP session listing. Draft-only global pagination and independent draft management-name editing need Quỳnh's list/read-write contract; do not pretend that filtering one mixed page client-side implements those requirements.

## Verification and remaining acceptance

Planned: service request/response contracts, repeated tags/IDs/legacy codes, source/mode and next-step handling, uncertain writes, duplicate clicks, stale/detail/account lifetimes; frontend suite, lint/build. UI-04 explicitly approved by Hùng: Chrome local 1440×900, fixture only, duplicate names/filter/pagination/receipt-selection/rename-tags/round Export/Reuse. Keep harness/screenshots local. Record actual results below after execution.

Hosted JWT/RLS/PostgREST, provider HTTP integration, whole EXT flow, migrations and live Gemini remain separate acceptance. A local mock or agent review is not GitHub Approve.

## Actual checks — 01/12/2026

- Docker Node22, network disabled: full frontend `npm test` **684 passed**, `npm run lint` and `npm run build` passed (existing bundle-size warning). Tests cover service identity/provenance, both options formats, legacy codes, StrictMode, same-key replay after reread/remount, malformed/blocked storage, restored/missing-source controls, transactional source rejection, cross-bank editor state and account-switch clearing. `git diff --check` must pass before commit.
- UI-04 local Chrome/Playwright MCP, 13 recorded scenarios: duplicate names/null metadata, server-pagination fixture, selected detail outside page/empty filters, name-only sparse PATCH, tag edit, public/legacy codes and exact-round Export links, version/shuffle Reuse to Stage2, lost-response/F5/read-only reread/explicit same-key+body retry to Stage1. Opening a Bank item focuses its detail heading and scrolls it into view; Tab continues to the management-name input. Screenshots/read-only DOM checks found no horizontal page overflow at 1440×900 and no external resources; the fixture does not establish real database commit/replay or cross-user authorization. No mobile/layout-matrix claim.
- UI-04 found a real cross-bank editor initialization bug caused by mounting old detail under the next bank key before effects; corrected with a bank-ID + refresh-generation envelope and regression test. Independent review also drove options-array support, sparse edits preserving untouched comma tags, storage validation and restored-control consistency. Independent final disposition is recorded with the delivered PR head, not inferred from these checks.

## Input still needed for the next Dashboard increment

Quỳnh owns the backend contract. Q-BANK-01 is accepted for consumer implementation as recorded in M5 above; the owner still needs to pin the canonical contract/response example and hand off the implementation. The current list API supports only one exact status, and its SessionItem does not project the draft management name. Filtering one page or showing a mixed total would be incorrect. The current Bank increment stays behind its gate and does not claim complete EXT-04 acceptance.
