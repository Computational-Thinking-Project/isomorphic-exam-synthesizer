# DB0: refresh after EXT migrations — 01/12/2026

Author: Hùng, #73/#74 coordination with Đạt. Workflow v0.1 proposed + INPUT-20261109.
This is a catalog/evidence handoff, **not a migration or deployment approval**.

## Current disposition — 02/12/2026

**Preflight/repair is complete for the recorded DB0 defects. Do not apply it again.**
The sections below describe historical preparation; they are not an active DDL
runbook or outstanding request to reconstruct/reapply the delta.

- Duy's [GO](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7307638969)
  selected runtime `dev@2190c0e9ec83b2b7d40b5156d8eaf8d85f90e683` and repair
  #125 `379105bc9b26f610026cacb94137ae7a23d0720c`, replacing `34604c5` below.
- [Applied receipt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7315841892):
  01/12 around 21:41 ICT, hosted PostgreSQL 17.11; exact repair SHA256
  `a8e9c42c8bd578785a0a9b531203845a8818d6a2c188de7c07ced0ec08f7560f`.
  Postconditions 8/8, runtime/security smoke PASS within the receipt's scope;
  DB0 acceptance remains conditional on the stated limitations.
- [Catalog follow-up](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7316210582):
  baseline `2026-12-01T03:39:51Z` versus `15:34:44Z`, all 13 groups plus column
  ACLs, zero out-of-scope changes; all 110 functions match the isolated reference.
  This closes the raw historical baseline gap, not the writer-freeze evidence gap.
- Missing 026/029d components and effective ACL defects were repaired. The 031
  legacy Approve/DELETE revocations were reversed for the selected MVP runtime;
  EXT-04 objects/custom functions were retained. Keep EXT-04 disabled and do not
  replay 031 until the separate compatible runtime/caller cutover is accepted.
- Duy [waived mandatory full test-data backup/restore](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7304021018)
  before GO. The initial backup condition below is superseded for this repair;
  it must not be reintroduced as a new blocker. Catalog/ACL and isolated-rehearsal
  evidence are recorded separately. Unknown application history remains unknown.
- Hùng has read these provider reports, not independently queried or modified
  hosted DB in this refresh. No new tests, Gemini call or deployment are claimed.

Current follow-up: Đạt provides the test URL or reproducible local instructions,
runtime/image/config references, permitted A/B access and fixture/fault scope;
Hùng performs TASK-12 negatives and Quỳnh coordinates TASK-13/G0 evidence.
See [TASK-12 current checkpoint and input table](W4-MVP-12.md).
No additional DDL, full-backup request, or repair ETA is outstanding for DB0.

## Historical inputs and boundary — before repair

- Duy selected hosted group Supabase and candidate runtime `dev@34604c5` in [#74](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-7284503747). If integration HEAD changes, record the replacement SHA before G1/freeze.
- Đạt's [read-only report](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7271967333) found no migration ledger, missing `_generation_question_policy(jsonb)`, pre-026 result/clone/committed bodies and separately modified functions/ACLs. This report precedes the latest follow-ups; it is not a fresh catalog capture by Hùng.
- Latest provider sources inspected: #112 `a170111b42c6335b8963f6273668afb93ca1128c` (includes 029d), #114 `905b10547c0b96982ff71ea3b956581eae031af3` (030/031). Neither provider's delivery proves application to hosted DB. Record whether 029c/029d and 030/031 actually exist there.
- This checkout has REST credentials, without a direct PostgreSQL connection or Supabase management session. REST keys do not grant an arbitrary catalog SQL interface. No new cloud SQL or shared DDL has been run for this handoff.

## Read-only comparison reference — not a request to rerun

Use [db0_ext_catalog.sql](../../scripts/sql/db0_ext_catalog.sql) on the authorized hosted target and PostgreSQL 17 isolated reference. It uses a read-only transaction and reads catalogs only, including complete function definitions/defaults/overloads, owner/security/search path/ACL/effective EXECUTE, columns/defaults/nullability, constraints/index validity, RLS/FORCE/policies, effective table/column privileges, role inheritance and noninternal triggers. It never invokes business RPCs or reads user rows. Keep raw output local; share the diff, timestamp, target provenance and reference Git SHA/checksums, without credentials or unnecessary identity data.

The ledger-existence probe deliberately does not read a possibly absent table. If present, Đạt should separately export its migration identifiers/checksums read-only. Unknown history must remain unknown. Definition MD5s are comparison aids for identical PostgreSQL output, not deployment checksums; the final manifest needs Git-blob SHA256 checksums.

Prioritize these comparisons:

1. `_generation_question_policy`, `_generation_is_clone`, `_generation_assert_result_kind`, `_generation_claim_010`, all `save_generation_config` overloads, `persist_generation_result`, `persist_generation_clone`, `_generation_committed`. Keep EXT mapping `1.2`, mode and quota semantics.
2. Latest `reuse_session_source` body/signature versus 029c/029d; review reason signatures; Bank/finalize objects and old-writer cutover from 030/031 when selected for the runtime.
3. Provenance of custom `confirm_exam_source`, `handle_new_user`, `rls_auto_enable`; effective service-role reads of `exam_sessions`; generation config policies; snapshot/review RPC privileges. Do not overwrite unexplained target changes.
4. Storage policies and private-bucket/config evidence from Đạt's runtime handoff. Catalog parity alone does not verify actual JWT/PostgREST cache or bucket behavior; follow with scoped owner/cross-user HTTP tests after compatibility is established.

## Historical forward-repair preparation — superseded by applied receipt

**Do not replay all of 026 after EXT.** Its old definitions would replace mapping `1.2` behavior with `1.0/1.1`, replace claim/result checks, and recreate the older five-argument config overload beside the six-argument EXT variant. Restoring only the missing helper would also leave the reported stale persistence bodies unresolved.

After the fresh diff, choose each required object from the latest compatible provider. Prepare one exact forward delta with preserved EXT behavior/ACLs; include resolved target customizations and rejected obsolete overloads in its manifest. Rehearse against a representative restored copy, including config/claim/persist/clone/replay/rollback and EXT reuse/approval boundaries. A pristine fresh-schema test alone is insufficient.

030/031 are not automatic members of a repair for missing 026. In particular 031 drains/cuts off legacy Approve/DELETE writers and revokes their privileges. Candidate `dev@34604c5` still uses the MVP writer; applying that cutover while keeping this runtime would block legitimate approval/deletion. Select Bank migrations only with the compatible backend/caller cutover, stop/drain plan and postflight accepted together. If already present, report the mismatch before testing writes.

Before shared DDL: exact runtime + migration manifest/checksums, verified backup and isolated restore, representative rehearsal, peer review and explicit GO under Duy's conditions. No blind chain replay, reset or destructive proof on the hosted DB. Publish the applied receipt and postflight separately if GO is granted.

## Historical preflight input — fulfilled/superseded as recorded above

Local verification: the complete query ran successfully on disposable PostgreSQL 17 with no network/ports, Supabase role names and a minimal table/domain fixture. This verifies SQL/catalog compatibility only, not a restored target rehearsal. Independent GPT-6.1 Sol High review accepted the package after schema/domain/index and effective-DML coverage were added.

- **Đạt:** fresh catalog diff/ledger status, reference provenance, 029c/029d application evidence, custom-object provenance and backup/restore artifacts; FE/BE/worker image/config/private-bucket/PostgREST evidence for the selected runtime.
- **Hùng + Đạt:** derive and review the exact delta once the above is available. No deployment ETA is asserted from missing evidence.
- **Quỳnh:** use the verified runtime/DB handoff for G0/G1; existing UI mocks or unit tests are not target-DB acceptance. Duy freezes only after the required integration checks.
