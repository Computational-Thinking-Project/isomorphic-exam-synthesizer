# Finalize RPC boundary — TASK-305

05/11/2026. Owner: Duy/TASK-305. Migration **009** is the forward authority after
006/007/008. This remediation responds to PR #33 review F01–F03; it is implemented
and locally tested, pending independent owner/reviewer acceptance. The shared
Review RPC authority in migration006 is unchanged.

## HTTP and trusted shuffle writer

`POST /api/sessions/{session_id}/finalize/shuffle` retains its metadata response.
The route verifies the user's JWT and ownership. All session/progress/canonical
reads use `get_user_db` with that user's RLS context. The server computes output
with TASK-303's existing `prepare_shuffle`/Fisher–Yates implementation; it accepts
neither permutations nor actor identity from the HTTP body.

Only the separate `get_service_db` client may execute
`public.finalize_persist_shuffle(p_session_id uuid,p_payload jsonb) RETURNS jsonb`.
Payload: `{actor_id, snapshot, versions}`. `actor_id` is the verified CurrentUser
ID, supplied by the trusted backend, not a browser parameter. SQL requires the
actual selected PostgreSQL principal `service_role`, locks the session, binds
stored ownership to `actor_id`, rechecks status/readiness/exact snapshot and
validates all display/key/canonical/permutation/solution invariants before atomic
persistence. JWT role claim GUCs alone do not authorize execution.

`PUBLIC`, `anon` and `authenticated` cannot execute the writer, even if their
payload is internally consistent. This closes submission of a different valid
bijection with the same seed: the backend is the trusted computation boundary.
SQL does **not** reimplement Python's random generator. A compromised service key
is outside the end-user threat boundary and must never reach a browser. The
service client must not be re-authenticated with the user's access token.

No trusted writer configuration means failure, never owner-client fallback.
Strict receipt parsing, canonical snapshot revalidation, no-op retry, rollback,
and parent locking remain required. A lost response after commit is uncertain
outcome: report failure and retry the same snapshot safely; do not assume rollback.

## Approval and direct DML

`finalize_approve_session(uuid,uuid,timestamptz)` keeps its signature and existing
owner/worker authorization, readiness and idempotency. Under the root lock it now
requires exactly one current question and one key for **each version/display
slot**, matching `correct_option == display_correct_key == q.correct_key` and
`canonical_question_no == q.canonical_question_no`. Coverage/aliases alone are
insufficient. Failure precedes approval timestamp and APPROVE_ALL audit writes.

Migration009 revokes client table **and column** mutation privileges for versions,
version questions, answer keys and review logs, and changes their owner policies
to SELECT-only. It revokes client TRUNCATE/TRIGGER/REFERENCES privileges on the
content graph and client DELETE of profiles (which could otherwise cascade as
the FK trigger owner). Owner read isolation is preserved.

Invoker triggers protect sessions, sources, blueprints, config, versions,
questions and keys against direct `authenticated`/`anon`/`service_role` writes
after approved/exported or non-null approved_at. Direct client session creation
must be draft; clients may edit only title/subject/grade/updated_at before locking.
Lifecycle/counter/ownership fields cannot be forged through table DML. Legitimate
Review/Finalize SECURITY DEFINER RPCs enforce their own owner/worker checks and
root locks; those routines are the trusted transition authority. DB administrators
remain a privileged maintenance boundary.

Finalized config cannot be changed/deleted/reinserted through direct DML behind
an existing shuffle receipt. A future reconfiguration RPC must invalidate keys,
seed/permutations and finalized flags together under the root lock; no implicit
reset or post-approval unlock is introduced. Export's legal approved→exported
transition likewise needs an authorized locked RPC, not a direct service update.
Session metadata/delete HTTP routes translate DB ERR_SESSION_LOCKED into HTTP423.

Direct child DML guards acquire the parent lock before checking locked state;
ordinary transactional writers should use root-first RPC ordering. PostgreSQL may
abort a conflicting direct child write with a deadlock error if it already holds
a child tuple; such errors must remain failures, never fallback writes.

## Migration / rollout

Apply existing006→007→008, then **009 last**. Do not edit/replay an older function
definition after009 without reapplying009. The forward migration replaces Finalize
definitions, refreshes the solution helper, updates ACL/policies/triggers in one
transaction and preserves existing rows. It is tested on populated fresh/legacy
chains, failure before COMMIT and replay; this is not evidence of a cloud ledger.

Deploy the backend reader/writer split and009 as one coordinated, feature-gated
rollout: mixed old/new versions may reject shuffle and must fail closed. Existing
service-role configuration is required. No deployment/production secrets, merge,
or migration ledger was changed in this local remediation.

## EXT-04 Approve and F-018

With `EXT04_REHEARSAL_ENABLED` on the isolated database, `POST /api/sessions/{session_id}/finalize/approve`
requires `{ "preview_revision": "…" }` from Preview and returns the saved
receipt. A missing or malformed body returns 422. A stale revision returns
`409 ERR_FINALIZE_PREVIEW_STALE`. In the pre-cutover MVP configuration (flag
off), a bodyless request takes the MVP path. A request with an EXT revision
returns `503 ERR_EXT04_UNAVAILABLE` without invoking MVP Approve.

The server resolves ownership with the user's DB client and verifies Preview
and R09. Only the trusted backend client can call
`public.ext04_approve_session(uuid, uuid, text)`, with actor ID from the verified
user. The writer locks the session and target Bank item, recomputes the verified
revision and uses the existing Finalize readiness/key checks. One transaction
stores the status transition, Bank link, public codes, snapshot and receipt.
An exact revision replay returns the committed receipt, including if the first
request commits during the second request's Preview check (F114-01). A different
revision requires a fresh Preview. After an uncertain write, read the receipt
before attempting another approval.

`GET /api/sessions/{session_id}/finalize/receipt` is owner-scoped and opt-in
for rehearsal. It returns the committed receipt for an EXT round or a verified
backfilled MVP result with `preview_revision: null` and the original public codes.
Receipt `status` is `approved` for both kinds, even after the session transitions
to `exported` (F114-02). An unapproved round returns
`404 ERR_FINALIZE_RECEIPT_NOT_FOUND`. A locked round without the required evidence
returns `409 ERR_FINALIZE_RECEIPT_UNAVAILABLE`.

The EXT snapshot read by G3 uses `approved_exam_snapshots(session_id,
snapshot_revision, snapshot_payload)` with owner RLS. Rehearsal uses a
`sha256:` digest of the locked export payload. The export revision and
the preview revision serve different purposes. The MVP artifact identity
continues to use its existing serialization and key.

### Q05 and Q07 write cutover

[Migration 030](../../backend/migrations/030_ext04_bank_finalize_schema.sql)
follows the EXT-02 chain through
[migration 029d](../../backend/migrations/029d_ext02_reuse_legacy_guard.sql)
in the integration manifest. `029d` requires legacy Bank evidence to reuse an
original without a job snapshot. `030` installs the schema, read paths and
initial backfill that supplies that evidence. Existing Approve and DELETE callers
retain their permissions at this stage.
[Migration 031](../../backend/migrations/031_ext04_write_cutover.sql)
runs after draining those callers and checks
that the new Approve writer and the legacy readiness RPC share an effective
owner, and that `delete_draft_session(uuid)` and the private Review recovery
helper share an owner. It disables direct execution of the old approval
signature and direct `DELETE` on `exam_sessions`, reruns the legacy backfill and
grants the new writers under their respective roles. The legacy approval
function remains an internal call from the trusted writer. Re-enabling legacy
grants after EXT approval would bypass creation of the Bank link and snapshot.

On the EXT path, session DELETE uses the owner's JWT. It locks the session,
checks owner and state, recovers expired Review under the same lock and rechecks
before deletion. It returns HTTP 204, 404 for missing or unowned sessions,
409 for active generation/Review and 423 for locked sessions. EXT clone uses
the atomic draft RPC and rolls back on failure.

After the initial backfill, reconcile legacy rounds, version codes and artifact
identity before scheduling 031. After 031, reload the PostgREST schema cache,
verify effective grants and smoke test the new write paths before enabling the
UI on the shared environment. [Q05 manifest](../tasks/EXT-04.md#q05-manifest-rehearsal)
