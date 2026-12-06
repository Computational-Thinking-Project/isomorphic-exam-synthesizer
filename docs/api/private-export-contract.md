# W4-MVP-08 — Private export integration proposal

Status: **Q09 architecture accepted with mandatory requirements by Duy** in
[PR63 decision](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/63#issuecomment-6819045971).
RPC/ledger/recovery and forward migration020 are implemented for isolated testing.
Q10 HTTP/UI contract is accepted by [Philip](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/63#issuecomment-6825618302).
Routes are registered; export runtime defaults to disabled. Shared DB application
and the OPS handoff remain gated. No cloud resource is configured by this code.
Input status: [task plan](../tasks/W4-MVP-08.md).
Depends on [snapshot 07](export-snapshot-contract.md) / PR #58.

## EXT-03 — I-EXT-05 Export boundary (G5 integrated on PR #144, pending migration 035 on shared DB)

Status: **implemented on `feat/enable-all-features-g5-omr` (PR #144 integrating PR #143); runtime gated by `EXT03_CONFIGURED_EXPORT_ENABLED` and `EXT03_OMR_EXPORT_ENABLED` until migration 035 is applied on shared DB.**
Đạt proposed the boundary in
[EXT-03 §4 at `624089a`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/624089a/docs/tasks/EXT-03.md#4-i-ext-05--contract-đề-xuất-phía-export).
Bội Anh accepted it for the Export UI
([28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238328814)).
Hùng accepted it for Bank → Export
([29/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7258020391)).
Product rules come from EXT v3.1 §EXT-03.

When `EXT03_CONFIGURED_EXPORT_ENABLED=false`, the runtime keeps the W4 boundary below (rejecting request bodies and non-default keys). When `EXT03_CONFIGURED_EXPORT_ENABLED=true` (after migration `035_ext03_export_identity.sql`), configured Export and EXT-04 `approved_exam_snapshots` routing take effect. `GET /api/sessions/{session_id}/answer-key` (CSV/JSON) is served only while `EXT03_CONFIGURED_EXPORT_ENABLED=true`; the UI keeps it behind `VITE_EXT03_ANSWER_KEY_API_ENABLED` (see below).

### Identifiers

- `bank_item_id` is a collection, `session_id` is one approved round, `version_id`
  is one version
  ([Hùng's proposal](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7222799471)). Export works on one round: every route is under
  `/api/sessions/{session_id}`. Bank and the saved-result screen open Export with
  the exact `session_id` from the Approve receipt
  ([F-018](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7225114873)).
- `public_version_code` (a string, for example `"105"`) is only for display. It is never used as a lookup key.
- Round routing follows
  [I-EXT-02](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7252968145):
  `exam_bank_rounds.is_legacy = true` reads the MVP projection, `false` reads
  `approved_exam_snapshots`. An approved round with no snapshot or no Bank link
  returns `409 ERR_EXPORT_SNAPSHOT_INVALID`. `snapshot_revision` is an opaque token.

### Package identity

Export owns `packaging_key`, `identity_kind` and `effective_config`, scoped to the
owner and the session. The client sends only a config or a key, never owner,
revision or content.

| `identity_kind` | Request | Package |
|---|---|---|
| `legacy_default` | MVP round, no config | Keeps the current W4 projection, revision, packager version and key formula; an existing artifact is returned with its original file and checksum |
| `ext_default` | EXT round, no config | New identity; MVP layout and formats with the round's public codes |
| `configured` | Any approved round with `config`, including an MVP backfill round | Separate identity from the snapshot, code mapping, packager version and normalized config |

- The server normalizes the set and order of `visible_fields` and `formats` before
  it computes the key. Equivalent configs get the same key; different output gets a
  different key. Bank name, tags and download time do not change the identity.
- A route without a key resolves the round's default identity. That identity is
  derived from the round; it is never "the latest package".
- **Explicit config is always `configured`** (decided for G3, F113-02). A request
  with a `config` body never resolves to `legacy_default` or `ext_default`, even
  when the normalized config equals the default layout. The default identities are
  reached only by a request without a body or by their own stored key.
- Key inputs, with a domain tag per kind so two kinds never share a key:
  `ext_default` covers the tag, packager version, `snapshot_revision` and the
  round's public code mapping; `configured` adds the canonical JSON of the
  normalized config (sorted keys, no whitespace). Title and metadata that change
  the file are already inside `snapshot_revision`. G5 pins the exact byte
  serialization; it may not drop any of these inputs.

#### Legacy identity across packager versions (F113-01)

EXT v3.1 §EXT-03: an MVP round keeps the identity it had before migration, even
after the runtime packager version changes.

- `legacy_default` keeps the W4 formula
  `packaging_key = sha256("<packager_version>\n<revision>")` and the W4 projection.
  The `packager_version` in that formula is the one **persisted** for the round,
  not the runtime constant. The [`4c8a0dfc` case](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7331963265)
  showed why: a `w4-export-v1` artifact with a correct checksum read back as `idle`
  because a `w4-export-v2` runtime recomputed the key.
- **Persisted mapping.** The EXT-03 migration (number after Q05) records, for each
  approved MVP round, `(owner, session_id, revision) → (packager_version,
  packaging_key)` from its existing `private_export_ledger` row. A round with no
  ledger row is recorded with the packager version current at migration time. MVP
  rounds that the 031 cutover backfill adds are recorded the same way.
  Backfill (`exam_bank_rounds`) never takes part in the key. The mapping is
  append-only; a later packager change never rewrites it.
- **Several ledger rows for one revision.** Migration 020 keys the ledger by
  `(session_id, packaging_key)`, so one `(session_id, revision)` can have rows from
  several packager versions. The mapping holds exactly one row per
  `(owner, session_id, revision)`, chosen in this order:
  1. the row whose key equals `sha256("<runtime packager_version>\n<revision>")` at
     migration time: this is the package the W4 default request resolved to just
     before the migration;
  2. otherwise, if exactly one row is `ready`, that row;
  3. otherwise no mapping is recorded. The round then fails closed with `409` (see
     Resolve), and the migration lists it in its report for a manual decision.
  The rows not chosen stay in the ledger unchanged. The default request never
  selects them, and no rule picks the newest row or the one with the highest
  version. This is a case the schema allows; it is not a claim that such rows exist
  on the hosted DB.
- **Resolve.** A `legacy_default` request reads the mapping. It never recomputes the
  key from the runtime `PACKAGER_VERSION`. If the mapping is missing for an approved
  MVP round, the request fails closed with `409 ERR_EXPORT_SNAPSHOT_INVALID`; it
  does not mint a new key.
- **Artifact present.** The original file is returned with its original filename,
  `sha256` and size.
- **Recovery.** A missing, expired or failed artifact uses the existing Private
  Export recovery for **that same key** (claim, fencing, receipt). A rebuild that
  cannot reproduce the recorded packager version returns the existing Private
  Export failure code for that key; it never switches the round to a new identity.
- The 02/12 hosted cleanup removed the historical rows used as evidence; it does not
  remove this requirement. G3 implements the mapping and G5 tests v1 → v2 with a
  fixture ledger row.
- **Acceptance (G3/G5).** Fixture cases: one row (v1 only); two rows for one
  revision where rule 1 applies (v1 `ready`, v2 key equal to the runtime key);
  two rows where only rule 2 applies; two `ready` rows that match neither rule
  (no mapping, `409`, listed in the report). Each case also checks that rows not
  chosen are unchanged.

### Routes

All responses use `Cache-Control: no-store`.

| Route | Request | Response |
|---|---|---|
| `POST /export` | No body: default identity. Body: `{"config": {"visible_fields": [...], "answer_sheet": "none" \| "written_boxes" \| "omr_bubbles", "formats": ["pdf", "tex", "md"], "documents": ["exam", "answer_key", "solutions"]}}` | `202 {state: "preparing", packaging_key, identity_kind, effective_config}` or `200 {state: "ready", packaging_key, identity_kind, effective_config, filename, sha256, size_bytes}` |
| `GET /export?packaging_key=…` | No key: default identity | `200 {state: "idle" \| "preparing" \| "ready" \| "failed", packaging_key, identity_kind, effective_config, …}`; `failed` carries a fixed `error_code` |
| `POST /export/download-url` | `{"packaging_key": "…"}`; no body: default identity | `200 {url, expires_at, expires_in, filename}` only when the package is ready |
| `GET /export/files?format=…[&filename=…][&packaging_key=…]` | Omit `packaging_key` for the default package | Lists files in the selected format or downloads one named file from that package |

- `effective_config` is the config after server normalization and defaults, so
  the UI never has to rebuild it. It is `null` for `legacy_default`, which has no
  configurable layout.
- Config values follow EXT v3.1 §EXT-03: `visible_fields` is a subset of `title`,
  the eight metadata fields and `student_name`, `student_id`, `student_class`;
  `answer_sheet` is chosen independently (`omr_bubbles` gated by `EXT03_OMR_EXPORT_ENABLED`);
  `formats` is non-empty; `documents` is a non-empty subset of `["exam", "answer_key", "solutions"]`
  (defaulting to all three) controlling PDF document splitting only (`tex`/`md` keep the
  MVP layout). `omr_sheet.pdf` is controlled via `"answer_sheet": "omr_bubbles"`, never in
  `documents`. Passing non-default `documents` without `"pdf"` in `formats` returns
  `422 ERR_EXPORT_CONFIG_INVALID`. 1–20 questions per exam.
- Configured split-PDF packages use `CONFIGURED_PACKAGER_VERSION = "ext03-configured-v2"`,
  domain tag `"i-ext-05/configured/v2"`, and `manifest.json` `"format": "ext03-configured-v2"`,
  producing `pdf/exam_<code>.pdf` (student exam without answers/solutions),
  `pdf/answer_key.pdf`, `pdf/solutions.pdf`, and `pdf/omr_sheet.pdf` when selected.
  `legacy_default` and `ext_default` keep `PACKAGER_VERSION = "w4-export-v2"` and the W4
  combined layout.
- Errors added: `422 ERR_EXPORT_CONFIG_INVALID` (unknown field or value, or only
  non-PDF formats with a non-default PDF option); `422 ERR_EXPORT_OMR_UNAVAILABLE`
  (OMR gate `EXT03_OMR_EXPORT_ENABLED=false` or code/question-count incompatible with
  `ext03-omr-a4-v2`); `422 ERR_EXPORT_QUESTION_LIMIT` (more than 20
  questions); `404 ERR_EXPORT_PACKAGE_NOT_FOUND` (key not in this session or
  account, indistinguishable from a missing key); `409 ERR_EXPORT_NOT_READY`
  (download before ready). Existing Private Export codes are unchanged.

### Separate answer key

`GET /api/sessions/{session_id}/answer-key?target=version&version_id=…` or
`?target=original` (the default), with `&format=json` (default) or `&format=csv`.
Read-only: no ledger row, no Storage object, `Cache-Control: no-store`. The UI enables
the download with `VITE_EXT03_ANSWER_KEY_API_ENABLED`; `answer_key.pdf` inside configured
ZIP bundles is unchanged.

- Access: the caller's RLS client and the same source as Export (`load_export_source`):
  owner only, locked `approved`/`exported` session, a valid snapshot. Errors from that
  read (`404 ERR_SESSION_NOT_FOUND`, `409 ERR_EXPORT_SNAPSHOT_INVALID`, ...) pass through
  unchanged, so a round without a Bank link fails closed as in Export.
- `target=version`: the display order and keys of one approved version. `version_id`
  comes from the Bank snapshot for EXT rounds and from `exam_versions` for MVP rounds.
- `target=original`: the confirmed source exam (`source_questions`) in its own
  `question_no` order and `correct_key`, with `version_id` and `public_version_code`
  set to `null`. The source must match the approved versions one to one.
- JSON: `{session_id, target, version_id, public_version_code, questions: [{question_no, correct_key}]}`.
- `&format=csv`: UTF-8 attachment with BOM and CRLF, columns `ma_de,cau,dap_an`, named
  `dap-an_<public_version_code>.csv` or `dap-an_de-goc.csv` (`ma_de` is empty for the
  original). The OMR import format is decided separately after I-EXT-04.

| Status | `error_code` | When |
|---|---|---|
| 422 | `ERR_EXPORT_ANSWER_KEY_TARGET_INVALID` | `target` not `original`/`version`, `version` without `version_id`, `original` with one, or `format` not `json`/`csv` |
| 404 | `ERR_EXPORT_VERSION_NOT_FOUND` | `version_id` malformed or not a version of this round (indistinguishable) |
| 409 | `ERR_EXPORT_SNAPSHOT_INVALID` | Source questions do not match the approved versions one to one |
| 409 | `ERR_EXPORT_ANSWER_KEY_UNAVAILABLE` | A source question has no valid key (`has_missing_answer` or not A–D) |
| 503 | `ERR_EXPORT_UNAVAILABLE` | G5 flag off, runtime config incomplete, or an unexpected error (details never returned) |

### Reload and recovery (UI)

- The UI stores `{session_id, packaging_key, identity_kind, effective_config}` per
  account and session. It never stores signed URLs or tokens.
- Reload calls only `GET` with the stored key. On `404` or a lost key the UI asks the
  user to choose again. It never guesses the latest package and never posts automatically.
- Replay keeps the stored identity (F113-02). On a user click:

  | Stored `identity_kind` | Replay request | Result |
  |---|---|---|
  | `legacy_default` | `POST` without a body | Same persisted legacy key (see above) |
  | `ext_default` | `POST` without a body | Key from the current identity inputs |
  | `configured` | `POST` with the stored `effective_config` | Key from the current identity inputs |

  The UI never replays a default identity by posting its effective config: that
  request is `configured` and makes a different key.
- **Recovery and a new request are different operations.** Recovery acts on an
  existing package through its stored `packaging_key`: `GET ?packaging_key=…` reads
  its state, `download-url` with that key signs it, and an interrupted build of
  that key resumes through the ledger's own claim, fencing and receipt. Recovery
  never recomputes the key. A replay
  `POST` is a new export request: for `ext_default` and `configured` the server
  computes the key from the current identity inputs (packager version,
  `snapshot_revision`, code mapping and, for `configured`, the normalized config).
  It returns the stored key only while those inputs are unchanged. After a packager
  version change the same config gives a new key and a new package. The UI shows
  it as a new export, not as recovery of the old one, and the old key stays
  readable through `GET`. Only `legacy_default` keeps one key across packager
  versions, through the persisted mapping.
- A signed URL is requested only on an explicit download action and is not persisted. A late response for
  another account, session or key causes no navigation or download.

## Current source-reuse policy — Issue #80

> **Scope (F113-03).** This section and the verified-empty capability below describe
> the W4 runtime on `dev` today. The EXT-03 G2 change (R09) is in
> [#132](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/132)
> and is not merged; its rules are in [R09 display policy (G2, planned)](#r09-display-policy-g2-planned).

[Issue #80](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/80)
supersedes the earlier blanket source-solution prerequisite. New confirmed-source
fallback/Original Clone/Revert rows without an explanation must carry exactly
`Không có lời giải cho câu hỏi này.`. This is a disclosure, not a validated
mathematical explanation. Existing real solutions remain unchanged, AI candidates
still require their normal validated explanations, and teacher approval remains
mandatory.

The notice is nonempty and uses the existing snapshot/bundle path; preserve it
verbatim, including after question/option shuffle. It needs no new public field,
renderer placeholder or exporter-side AI call. The verified-empty capability below
remains for eligible historical rows; it is not the producer policy for new rows.
Producer implementation/migration024 merged through PR #81 (`dev@26af798`).
The task08 integration tests apply that migration in disposable PostgreSQL;
this does not certify its shared deployment. Full producer-to-export compatibility still needs
verification on a common candidate, including real PDF/private Storage/download.

### R09 display policy (G2, planned)

Takes effect when #132 merges. Rules follow [EXT-03 plan §R09](../tasks/EXT-03.md#r09-điều-kiện-không-được-làm-mất)
and match Finalize (`app/services/finalize/repository.py`).

| | W4 runtime (today) | G2 (planned) |
|---|---|---|
| Placeholder `Không có lời giải cho câu hỏi này.` | Ordinary non-empty solution, printed verbatim | Counts as a missing solution; needs R09 provenance |
| Null/blank solution | Accepted only with verified fallback/clone provenance | Same, with the per-slot frozen policy below |
| Printed text | Placeholder verbatim; blank prints nothing | Label `Chưa có lời giải` under the solution heading in PDF, LaTeX and Markdown |
| No valid provenance | Blank → `409 ERR_EXPORT_SNAPSHOT_INVALID` | Blank or placeholder → `409 ERR_EXPORT_SNAPSHOT_INVALID` |

- **Persisted content is unchanged.** G2 never rewrites the DB string, canonical
  content, fingerprints or hashes. The snapshot keeps the placeholder verbatim, so
  `snapshot_revision` and every `legacy_default` key stay identical to W4. Only
  the renderers swap the placeholder for the label.
- **Provenance (fail closed).** Exactly one frozen job for the session; slot kind
  from `mode_mapper.slot_result_kind` (1.0 legacy rule, 1.1/1.2 per-slot frozen
  policy equal to `question_policy(canonical_blueprint)`, `shuffle_only` always
  `ORIGINAL_CLONE`); frozen source bound by `source_question_id` and
  `canonical_question_no` with a really empty frozen solution; one ledger row of
  the same job, or a verified revert per Q-I01-R. Unknown mapping version,
  regenerated rows and `AI_RESULT` rows carrying the placeholder are rejected.
- **AI-capable slot: AI result versus verified fallback.** The slot's frozen
  policy says what the slot may produce; the ledger row says what it did produce.
  On a slot whose frozen policy is `AI_RESULT`:
  - a ledger row `AI_RESULT` with a missing solution (null, blank or placeholder)
    is rejected with `409`. An AI question must carry its own solution;
  - a ledger row `CONFIRMED_SOURCE_FALLBACK` with a missing solution is accepted
    only when `validation_report` is the fallback report (`fallback_source`,
    `GENERATION_RETRIES_EXHAUSTED`) and its source revision, source fingerprint and
    confirmed source hash match the frozen source of that slot. The question is
    the confirmed source itself, so it is missing a solution only because the
    source was;
  - an `ORIGINAL_CLONE` ledger row is rejected: it contradicts the frozen policy.
  On a frozen clone slot only `ORIGINAL_CLONE` is accepted, and a fallback row is
  rejected.
- The label is display only. It grants no exception to AI-generated or
  regenerated questions without a solution.

The original database synchronization incident #75 has reported production
acceptance evidence. That does not certify migration020 or this export runtime:
their actual ledger, private bucket/access and runtime budget gates remain in the
task08 input registry. Ready for code review does not authorize activation.

## Implemented boundary

`PrivateExportService` is synchronous. Bind `user_snapshot_loader(get_user_db)` to
the verified user's RLS client; never substitute a service-role reader. The HTTP
adapter must derive owner ID from `get_current_user`, never JSON/query parameters.
For revised Q01, bind `user_snapshot_loader(user_db, provenance_db=writer)`.
The worker's RPC-timeout client verifies only session-scoped generation receipts
and clone snapshots, after user ownership/approval checks; all exam content stays
on the user/RLS client. Missing verifier or invalid provenance fails closed for
empty solutions. Nonempty AI solutions remain mandatory. Verified fallback/clone
roots can retain empty solution bodies and their headings in all exported formats.
The private service preserves 07's internal validation capability; client JSON
cannot grant this exception. Public JSON, revision identity and packager version
are unchanged for previously supported nonempty snapshots.
Run the whole service operation with `asyncio.to_thread` from async handlers.
Do not pass the async `load_approved_export_snapshot` function to `to_thread`.

The service authorizes via snapshot 07 before every export/status/download call.
400/403/404/409 domain errors propagate; transport/compiler/storage exceptions are
converted to fixed codes, without raw exception text. RLS-hidden foreign sessions
remain 404, consistent with #58; do not use a privileged read just to distinguish
403/404. A visible foreign row is rejected with 403 by snapshot 07.

Pipeline: authorized snapshot → durable claim → complete bundle with manifest →
durable expected path/hash/size checkpoint → immutable upload → content read-back
SHA256/length verification → transactional complete → ready. No signed URL in
export/status results. Download/reissue authorizes again, verifies the object and
requests a 3600s URL. `expires_at` starts immediately before the signing call, so
it is conservative; it is not proof that deployment uses the intended TTL.

`ExportLedger` is implemented by `SupabaseExportLedger` and RPC020. Only tests
supply a RAM double; there is no production fallback without the durable adapter.
`SupabasePrivateExportStore` uses the installed SDK signatures, immutable
`upsert=false`, `application/zip`, cache-control 0. It does not create buckets,
inspect ACLs or prove the configured bucket is private. Signed URLs must be HTTPS.
Server clients, their timeouts and bucket limits must be supplied/confirmed by OPS.

Current packaging is **`w4-export-v2`**, following Hùng's requested per-version
layout (20/11/2026, Issue92 follow-up). ZIP root remains `exam_bundle_<session_id>/`.
Each version has exactly `pdf/exam_<code>.pdf`, `latex/exam_<code>.tex` and
`markdown/exam_<code>.md`: exam → that version's answer matrix → detailed solutions.
PDF/TeX start the matrix on a new page after the exam; Markdown flows continuously.
There is no separate `solutions_<code>.pdf` or cross-version `answers_matrix.pdf`
in v2. Root README and LaTeX compile README remain. The ZIP has `3N+3` entries
including `<root>/manifest.json` for N versions. Manifest
contains format `w4-export-v2`, session ID, snapshot revision, and each other file's
relative path, SHA256 and byte length. It excludes itself. The ledger stores the
digest/size of the entire ZIP. No timestamps in the manifest. A packaging/rendering
change that changes artifact semantics must bump `PACKAGER_VERSION`; otherwise a
ready artifact is intentionally reused without recompiling. The v2 bump creates a
different packaging key for the same snapshot: v1 objects/ledger rows stay immutable,
and an explicit Export on the v2 runtime builds a new artifact. Before that export,
v2 status can be idle even for a session already marked exported by v1. Ready v2
exports replay normally. No migration/backfill or deletion is required: RPC020
already namespaces the ledger by version-derived packaging key. Old already-issued
URLs keep pointing to their original immutable objects until expiry.
The FE clears its cached grant when applying a ready status snapshot, since the
current artifact can change across packager versions while keeping the filename.
The next download reissues an authorized link; repeated downloads without a
status refresh can still reuse an unexpired grant.

## Q09 — accepted architecture / implemented RPC020

Duy accepted the architecture; implementation still requires independent review
and deployment acceptance. Migration020 has no dependency on019/021 DDL; both
are now merged in dev. Fresh manifests must retain019→020→021. Isolated tests
also verify adding020 to a populated approved database already containing021.
For such environments, Duy/OPS must verify the applied ledger and the deployment
tool's backfill procedure before execution. Do not renumber an existing migration
or infer applied DB state from Git. No shared migration is applied here.

- Separate export ledger, not new values in `session_status`. Unique current
  identity `(session_id, packaging_key)`; key is SHA256 of
  `w4-export-v2 + "\n" + snapshot_revision`. Snapshot revision includes session ID.
- States idle/no row, preparing, ready, failed. Every write locks the session,
  checks authenticated actor/owner, approved_at and approved/exported status.
  Use service-only RPCs with explicit verified actor, matching the existing server
  writer boundary; no unrestricted table writes for users/anon.
- Claim token UUID + server-clock lease (proposed 900s, subject to OPS timeout
  budget). Only one live claim per identity. Retry ready returns existing metadata;
  live claim returns pending. Failed retries require explicit POST, never GET.
- Before upload, persist expected object path/hash/size/filename under the token.
  No privileged unverified object is published solely because its path exists.
- Complete checks current token, expected receipt and locked approved snapshot;
  ready metadata and `approved → exported` commit in one transaction. Preserve an
  already-exported lifecycle on retries. Fail matches token, cannot undo ready or
  change the session lifecycle. API responses omit internal tokens/object paths.
- Each attempt uses `<session_id>/<packaging_key>/<token>.zip`, consistent with the
  existing session-first Storage policy. Stale workers cannot overwrite current
  objects; fencing prevents them publishing/clearing a newer claim.
- Upload/DB response loss: retain claim + object and return an outcome-unknown
  code. Complete timeout first reads back ready metadata; only exact receipt match
  is success. Do not mark failed, delete object or immediately rebuild blindly.
- Recovery after lease expiry must acquire a recovery claim/lock, inspect the
  persisted expected receipt, verify object bytes and finalize with fencing. If no
  object/checkpoint can be proven, fence the old attempt before an explicit retry.
  Never delete a committed artifact. Orphan cleanup is a separate owner-authorized
  operation after references and active leases have been checked.

Recovery runs in the same service operation on explicit export POST; read/status
never takes over or builds. No background scanner was added. Lease900s remains a
provisional budget, not permission to ship without OPS timeout/worker review.

### SQL and Python interface

`private_export_ledger_command(p_session_id uuid, p_actor_id uuid, p_identity jsonb,
p_action text, p_token uuid DEFAULT NULL, p_receipt jsonb DEFAULT NULL,
p_reason text DEFAULT NULL) RETURNS jsonb` is executable only by `service_role`.
The invoker's actual PostgreSQL role is checked inside the SECURITY DEFINER
function; a JWT role/GUC alone cannot grant writer authority. The ledger table
has RLS and no direct grants to anon/authenticated/service_role.

Identity: `{revision, packaging_key, packager_version}`; SQL recomputes packaging
key with UTF-8 SHA256. Backend supplies actor/session/revision from verified auth
and snapshot07, never client JSON. DB also binds rows to the approved timestamp
and title on first claim and rechecks them before every command. SQL trusts the
backend's content digest; it does not reproduce Python's content serialization.

Receipt: exactly `{object_path, filename, sha256, size_bytes}`; checkpoint path is
bound to its build token. Completion must match the immutable persisted receipt.
Recovery keeps the old path while using a new token; path token and active token
are intentionally different after takeover.

| Command / port | Result / effect |
|---|---|
| read / read | idle, pending, ready or failed; no DML or locks |
| claim / claim | claimed/new build authority; pending/live lease; ready/reuse; recovering/expired receipt with new authority |
| checkpoint / record_built | Persist expected receipt before upload; return the persisted receipt and current token in pending/ready acknowledgments; backend requires both to match, otherwise no upload. Exact replay accepted, changed receipt rejected |
| complete / complete | ready metadata and approved→exported in one transaction; exact replay accepted |
| fail / fail | Only build failures before checkpoint; fenced, cannot clear unknown uploads or ready |
| restart / restart | Only recovery with matching receipt and backend-attested missing/checksum_mismatch; clear unusable receipt and grant another new build token/path |

Claim uses DB-clock expiry under root-first locks, including same-key concurrent
requests. Mutation checks token and live lease; ready completion/checkpoint replay
is allowed after expiry only for identical committed receipt/token. Backend receipt
attests successful Storage verification; SQL cannot inspect Storage bytes.

Verification errors `ERR_EXPORT_OBJECT_NOT_FOUND` (structured Storage `NoSuchKey`
with status404) or
`ERR_EXPORT_CHECKSUM_MISMATCH` allow a fenced restart. Permission errors, timeouts,
5xx, generic/legacy404, `NoSuchBucket`, `AccessDenied` and unknown responses
preserve receipt and return unknown outcome. An SDK that cannot expose an
object-specific code cannot authorize a missing-object restart. Objects
are never deleted here. If restart commits but its response is lost, the caller
also returns unknown; a later explicit request waits for/reclaims the lease.

Migration020 narrows the historical owner policy to raw/source buckets and adds
restrictive INSERT/UPDATE/DELETE guards for the export bucket on anon/authenticated,
including protection against extra permissive policies. A separate SELECT policy
preserves existing owner-only export reads, matching Q09's mutation-only scope.
Signed URLs issued by this backend still require owner authorization and TTL3600;
this does not limit what a user can do with their own Storage JWT.
The migration does not change public
flags, MIME/size limits, secrets or unrelated bucket configuration.

## I08-11S — Storage/access handoff (Đạt, Duy coordinates access)

Preferred bucket is existing `exam-export-bundles`, private, with the session-first
path above. Current bundler ceiling is 100 MiB (20 MiB per PDF), **not proof the
Storage project accepts that size**. Đạt must confirm bucket name/private ACL,
actual file-size/MIME limits, SDK upload/read-back timeouts, owner-safe test access
and the secure channel/location for credentials. Do not paste credentials/JWTs or
live signed URLs on GitHub. If the real plan limit is smaller, report the conflict
before choosing to lower the app ceiling or change the Storage plan.

The historical base policy allows owner `FOR ALL` Storage access. Duy explicitly
requires backend-only mutations for exports; migration020 implements that targeted
change. Đạt must review the policy and applied manifest before deployment, and
provide live ACL evidence; isolated PostgreSQL policy tests are not live proof.

An already-issued URL is a bearer credential for up to 3600s. Cross-owner API
issuance must be blocked; direct opening of an existing URL does not re-check
owner JWT. No claim of per-click auth or revocation without actual Storage proof.

## Q10 — accepted HTTP/UI handoff (Philip)

Confirmed implementation: synchronous POST via `asyncio.to_thread`, with200 ready
or202 only for an already-live claim. It can take multiple compiler calls (up to
9 × 30s) plus Storage IO; the production browser/proxy/worker/lease budget still
requires OPS confirmation. No in-memory background job broker is introduced.
Cancellation/disconnect does not stop or roll back a running thread. Clients
reconcile through GET before a manual POST retry.

Implemented routes under `/api/sessions/{session_id}`:

| Endpoint | Preferred behavior |
|---|---|
| `POST /export` | 200 ready with filename/hash/size, 202 pending only if another live claim exists; no client content/keys/owner/revision |
| `GET /export` | 200 state idle/preparing/ready/failed; safe fixed error code on failed; no automatic build, signed URL or state mutation |
| `POST /export/download-url` | 200 `{url, expires_at, expires_in:3600, filename}` only after authorized ready check; no-store |
| `GET /export/files?format=pdf\|tex\|md` (PR #110) | 200 `{files: [{filename, size_bytes}]}` for the default package; with `&filename=` returns that file as an attachment, 404 `ERR_EXPORT_FILE_NOT_FOUND` if absent; no-store |

Service uses `pending` internally, mapped to public `preparing` by the
HTTP adapter. `idle` means no attempt; `failed` requires explicit retry. Default
accepted UI behavior: poll every 2s, stop after 120s and show explicit refresh; stop on ready,
failed, auth/conflict or unmount. Stopping polls does not cancel a backend attempt.
Disable duplicate clicks; use GET before retry after network/503 outcome-unknown.
Never infer download readiness from session status alone or auto-POST on F5.

Existing auth errors 401/403/404 and snapshot 400/409 remain. Accepted mappings:
422 `ERR_EXPORT_BUILD_FAILED`, 503 compiler/storage/transport unavailable or
outcome-unknown, 409 download-not-ready. DB/Storage availability must not become
409 invalid content. Nonempty request bodies are rejected with400
`ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED`; owner/revision/content are derived on the
server, never from client JSON. This holds until EXT-03 G5 adds the `config` and
`packaging_key` bodies described in the I-EXT-05 section above. URL/status/artifact responses use no-store.

### Runtime opt-in and IO lifecycle

`PRIVATE_EXPORT_ENABLED=false` is the safe default. To enable in an authorized
environment, OPS must first verify the ordered migration manifest, private bucket
ACL and size/MIME limits, then explicitly configure:

- `PRIVATE_EXPORT_ENABLED=true`
- `PRIVATE_EXPORT_BUCKET=exam-export-bundles` (fixed by policy020; other values fail closed)
- `PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS` (integer1–120)
- `PRIVATE_EXPORT_STORAGE_TIMEOUT_SECONDS` (integer1–300)

Timeouts have no implicit production value. Missing settings return503
`ERR_EXPORT_UNAVAILABLE` without creating privileged clients. Service credentials
stay backend-only in existing configuration. The authenticated user/RLS reader
is still supplied through `get_user_db`; its installed SDK default PostgREST IO
timeout is120s. Dedicated privileged RPC/Storage HTTP clients use the configured
per-IO timeouts, with no application retry. Their lifecycle is entirely inside the
worker so a disconnected request cannot close its in-flight Storage/RPC client.
These are IO inactivity limits, not a total runtime deadline; they do not prove
lease900s or proxy budgets sufficient. No shared migration is applied by startup.

Download filename is `exam_bundle_<session_id>.zip`. Use a user gesture with the
fresh signed URL; the server asks Storage for Content-Disposition download. Test
actual cross-origin/browser behavior; don't assume an HTML download attribute
overrides cross-origin behavior. On URL expiry request a new URL via authenticated
API. Responses containing a URL must use `Cache-Control: no-store` and not log it.

## Verification limits

Tests include compiler/manifest, fake-port failure injection and real isolated
PostgreSQL020 RPC/locking/recovery/policy probes. Exact results live in the task
plan. SQL test transport replaces PostgREST only; blob storage is still fake.
Local HTTP transport tests do not establish deployed Supabase/JWT/PostgREST,
Storage ACL/URL expiry or full W2→export. These remain unverified and must pass
before08 Done.
