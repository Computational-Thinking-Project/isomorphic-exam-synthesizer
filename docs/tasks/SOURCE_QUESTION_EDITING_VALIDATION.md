# SQE — Validation and handoff

## Status and environment

- Phase: C01 documentation only; V3 proposed, production implementation not started.
- Base: `735150886ca018984deeb0870947b44b99873eb7` (`dev`).
- Branch: `feat/sqe-source-question-editing`, PR target `dev`.
- Environment: Windows PowerShell; static repository inspection and GitHub reads.
- [Implementation plan V3 and C01 inventory](SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md).
- Exact review head is in Draft PR metadata; this report does not embed its own SHA.
- Status vocabulary: PASS / FAIL / SKIP / NOT_RUN / BLOCKED. SKIP is not PASS.

## C01 checks

| Check | Status | Evidence / limit |
|---|---|---|
| Base/clean checkout | PASS | `git status --short`, `git rev-parse HEAD`, `git ls-remote origin refs/heads/dev`; initial tree clean; base matches supplied V3 |
| Workflow and M2/M3 | PASS | Read AGENTS, CONTRIBUTING, WORKFLOW and TEMPLATES; workflow/template docs commit `7b7387f4` |
| V3 preservation | PASS | Python text-prefix comparison and SHA-256 match; original V3 unchanged, C01 evidence appended separately |
| Caller/ACL inventory | PASS | Static source-write/RPC searches and inspected definitions; see C01 inventory in plan; not deployed effective ACL proof |
| PR #150 allocation | PASS | GitHub head `c247273c`; patch contains migration 038; dev through 037; propose 039 |
| Document links/Markdown/diff | PASS | Python verified 21 local links, balanced code fences and existing named test paths; `git diff --check` passed; no production tests implied |
| Documentation-only file boundary | PASS | Working changes restricted to the plan, validation report and change log; repeat staged check before commit |
| Commit/push/Draft PR | NOT_RUN at report preparation | Final Git/GitHub metadata and PR handoff are authoritative for subsequent publication |

## Required feature validation — not executed at C01

Detailed cases and acceptance requirements remain in plan section 18. Each row
requires executed evidence at the implementation head; an empty result is not a
passing feature test.

| ID | Coverage | Status | Required environment / evidence |
|---|---|---|---|
| DB01 | Owner, foreign owner, pairing, missing resource, draft/frozen states | NOT_RUN | Real PostgreSQL roles and persisted state |
| DB02 | Stem/options/key edits; identity/count/order; other rows; forbidden fields | NOT_RUN | Row snapshots before/after |
| DB03 | Exact NULL/empty/Markdown/LaTeX solution preservation, no-op/warning/fence/failure | NOT_RUN | Exact persisted-value comparisons |
| DB04 | CAS, stale no-op, revision/timestamp, array no-op, artifacts/history | NOT_RUN | Real trigger chain |
| DB05 | Edit/edit, legacy/PDF/confirm, fence/late writer, both lock orders | NOT_RUN | Controlled concurrent PostgreSQL transactions |
| DB06 | Write-first/fence-first/never-arrives/repeat/advanced/frozen/foreign recovery | NOT_RUN | RPC snapshots and unchanged source content |
| DB07 | SELECT retained; DML/column grants/revision/RPC bypass rejected; nested PDF works | NOT_RUN | Effective ACL and function-owner assertions |
| DB08 | Both clone paths, empty/history, reuse, identity, cleanup/cascade | NOT_RUN | Trusted RPC + backend flows |
| API01 | Strict payload/UUID/text/options/key; reject solution/flags; Unicode/LaTeX | NOT_RUN | FastAPI API tests |
| API02 | Warning OR, missing-answer flag, errors/uncertainty/malformed success/logging | NOT_RUN | API/service tests |
| API03 | Revision required, stale rejection, atomic real-ID response, no fallback | NOT_RUN | Legacy ingestion API/service tests |
| API04 | No invalid/stale upload; verified commit before upload; archival failure | NOT_RUN | Storage-call ordering assertions |
| API05 | No AI/Blueprint on save/fence; P0 offload | NOT_RUN | Dependency spies and existing offload suites |
| FE01 | Prefill, no solution control/payload, preview/cancel/errors/focus/array | NOT_RUN | Editor component/service tests |
| FE02 | Double save, guards, stale revision, account/session/unmount/auth | NOT_RUN | Controller + component tests |
| FE03 | Persist-before-dispatch, lost/never-arriving writes, F5/corrupt/storage/retry | NOT_RUN | Intent store + fence integration |
| FE04 | Dirty input, baseline binding, solution state, superseded response, replace-required | NOT_RUN | Controller regression tests |
| FE05 | Closed/open editor, existing layout/assets/input/transition, desktop/narrow | NOT_RUN | Browser comparison at implementation head |
| E2E01 | Ingest → edit → save → reload → confirm → canonical/Blueprint input | NOT_RUN | API/DB/runtime evidence; fixture/live boundaries explicit |
| E2E02 | Existing no-edit confirmation/generation flow | NOT_RUN | Browser + backend flow |
| E2E03 | Text/MD/TeX/DOCX/PDF/clone/reuse origins | NOT_RUN | Representative parameterized fixtures/runtime flows |
| E2E04 | Historical solution preserved in source and canonical mapping | NOT_RUN | End-to-end exact-value evidence; no mathematical-correctness claim |

## Commands and additional gates

All commands below are **NOT_RUN** at C01. Run in the repository's configured
environment after implementation, record head/command/environment/result/limits,
and distinguish broad regression from scoped tests.

- `ruff check backend/app scripts/blueprint`
- `mypy backend/app --ignore-missing-imports`
- `python -m pytest backend/tests/api/test_ingest.py backend/tests/api/test_sessions.py -q`
- `python -m pytest backend/tests/api/test_p0_ingestion_offload.py backend/tests/api/test_p0_sessions_offload.py -q`
- New scoped SQE API, service and migration suites (created in C02/C03).
- Disposable DB with `RUN_POSTGRES_MIGRATION_TESTS=1`: source confirmation,
  artifacts, PDF receipts, generation clone, source/Bank reuse and EXT04 deletion.
  Exact existing paths are checked during C01 docs validation; follow each suite's
  documented runner/env rather than assuming one shared command covers all.
- `python -m pytest backend/tests scripts/blueprint/tests -q`
- In `frontend`: `npm ci`, `npm run lint`,
  `npm test -- --test-concurrency=1`, `npm run build`.
- Applicable `scripts/dev.ps1` setup/doctor/up/smoke/test; no app start at C01.
- CI: backend, frontend, Windows assets and Docker — NOT_RUN at report creation.
- Isolated combination with PR #150 — NOT_RUN; static file-scope inspection only.
- Independent implementation review — NOT_RUN, planned C07; no GitHub approval.
- Hosted ACL/migrations, live AI and deployment smoke — NOT_RUN and not authorized
  by this C01 delivery. Never run destructive tests against production.

## Handoff and gate

- C01 creates the Draft PR and stops; it does not authorize C02–C07.
- Pending input **I-SQE-PLAN-01** is recorded once in the plan's C01 handoff.
- No production file, historical migration, shared solution model or runtime
  setting is changed by this documentation delivery.
- Remaining validation rows must be updated from actual evidence after approval.
