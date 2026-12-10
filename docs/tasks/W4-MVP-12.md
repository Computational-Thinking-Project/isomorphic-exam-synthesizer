# W4-MVP-12 — Security/negative baseline và regression tích hợp

## Continuation on current dev — 10/12/2026

- Author mode; workflow v0.1 proposed / INPUT-20261109. Hùng requested completion of TASK-12 after #73 was closed without merge; #160 is merged. Base: `dev@d5f9951`. Branch: `codex/task12-completion-20261210`.
- Keep [historical evidence](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/1809509ef079725f1a5d53b5d8fd3fa3fc912153/docs/tasks/W4-MVP-12.md) at its recorded baseline. No historical PASS is transferred to the new candidate, and closing #73 is not TASK-12 acceptance.
- Preserve integrated source editing (039), name allocation (040), Blueprint reliability (#158), 503 policy (#160) and the new Canvas. Carry only the missing security/Golden tests and previously reviewed worker isolation, cold-parser and validation-timeout fixes; do not copy the old tree or obsolete ingestion contracts.
- Plan: (1) audit remaining delta and add current-route negative coverage; (2) run offline backend/frontend and disposable real-PostgreSQL regression, including concurrency/replay/recovery/rollback; (3) check live environment compatibility, then perform only separately approved browser/API tasks; (4) independent GPT-6.1 Sol High review and reconcile findings before publishing evidence.
- Executed on this branch's working tree over `d5f9951` (commit to be pinned after independent review):
  - Backend: local isolated wrapper invoking `pytest tests/security tests/api tests/services tests/generation tests/exporter tests/ai tests/validation tests/test_worker_imports.py -q -p no:cacheprovider` — **2942 passed, 13 skipped**, 186.52s. Copied Linux source, synthetic credentials, environment-file loading disabled; container network disabled, only process-local loopback permitted by the harness.
  - After the final conservative leading-zero parser guard: `pytest tests/validation tests/generation tests/test_worker_imports.py -q -p no:cacheprovider` — **721 passed**, 56.52s. The broader backend result above predates only this guard and its tests; it is not relabelled as a fresh full run.
  - Frontend: `npm test -- --test-concurrency=1` — **1205 passed, 0 failed/skipped**; `npm run lint` and `npm run build` passed. No frontend product change in this continuation.
  - `ruff check backend/app` passed; `mypy backend/app --ignore-missing-imports` passed (144 files).
  - Disposable PostgreSQL 17: `test_lazy_generation_window.py` + `test_task12_current_chain.py` — **10 passed, 7 skipped**. The seven optional real-timing benchmarks were disabled, not accepted as PASS. After strengthening owner controls, stale SQLSTATE, parent rollback and direct ledger grants, the full current-chain file passed again (**2 passed**).
  - Read-only hosted catalog preflight: 40 selected function names/bodies declared in 032–040 matched source (last definition per name). This is not an overload/signature, complete schema/RLS or deployed-runtime compatibility proof.
  - Preserve failed harness observations: the first backend run had six blocked loopback cases and one PDF inspection timeout (2935 passed / 7 failed). Correcting the harness's local-HTTP guard removed the six transport failures; unchanged PDF boundary tests passed alone (9 cases), and the full rerun above passed. The initial PDF timeout is intermittent; its root cause is not established. The first frontend run omitted a synthetic backend fixture from the container (1200 passed / 5 failed); copying the existing fixture fixed the runner, with no assertion or product change.
- New SQL tests cover migration 039 source-edit concurrency and rollback on the integrated chain through 040, including observed lock contention, stale revision rejection, owner/other read controls, denied direct source/ledger DML and service-only ledger mutations. Additional `test_private_export_pg.py` + `test_export_snapshot_pg.py` run: **36 passed, 45 subtests passed**, 140.80s, using a PostgreSQL 17 service on an isolated internal network and a test-only SQL wire transport. This includes approved-content upgrade through 040 (owner six-slot snapshot preserved, foreign owner denied), unapproved HTTP export guards, ledger concurrency/replay/recovery/rollback and post-cutover ACL. Storage is simulated in that cohort; it does not prove hosted object recovery. SQL role settings are not live JWT/PostgREST evidence.
- Scope exclusions: the old #73 duplicate-ID prompt/private-diagnostic changes are not ported wholesale into this security continuation; #158 and #160 stay intact. No claim that the previous live Blueprint failure has been reproduced or fixed by these offline checks.
- UI-15 and the separate local runtime switch to `9b7058b` were explicitly approved and executed. No new AI task, hosted data mutation or migration/reset was authorized. `.env` remains unread; Docker loaded the existing configuration. New scope/budget is required before dependent live write/AI actions.
- Remaining acceptance gates: a common pinned runtime/DB configuration and corresponding matrix; live partial/retry/fallback, ambiguous Storage recovery and multi-worker evidence as applicable; independent peer baseline confirmation. Golden/G1/G2 belongs to the coordinated acceptance flow and is not inferred from isolated tests.


## Scope and handover

[W4 assignment](W4_ASSIGNMENT.md) · [TASK-12 definition](W4_TASK_DETAIL.md#w4-mvp-12--securitynegative-smoke--frozen-head-regression) · [workflow](../review/WORKFLOW.md) · [generation timeout contract](../api/generation-job-endpoints.md#validation-worker-timeout-versus-job-deadline).

Owner: Hùng. Independent agent review is a local check, not GitHub approval.
Duy reviews auth/RPC and baseline acceptance; Đạt reviews deployment/operations;
Quỳnh coordinates the shared Golden/SSE acceptance evidence.

| Cohort | New evidence | Limit |
|---|---|---|
| HTTP authentication and negative paths | Current session/users/Bank routes, explicit source PATCH/reconcile inventory, fail-closed export config | TestClient and mocked identity/provider; no hosted JWT |
| Source revision and authority | Full-chain 040 SQL, owner/foreign controls, real blocked concurrent writer, stale SQLSTATE 55000, source + parent rollback, denied source/ledger DML | Isolated SQL role settings; no hosted migration applied |
| Export | Real SQL snapshot, approved historical content upgraded through 040, owner/foreign boundary, replay/recovery/rollback | BlobStore simulated; no live Storage proof |
| PDF / validators | Lightweight cold import targets, true worker-budget versus job-deadline classification, strict fallback for unsupported/leading-zero math syntax | Not a universal math-correctness guarantee |
| Renderer / frontend | Real Typst Golden fixture ZIP checks; full frontend regression/lint/build; UI-15 read/navigation below | No layout or new hosted generation acceptance |

The historical live assertions and expiry observations linked above retain their
original FE/BE/DB scope. The historical receipt reported 153 unique hosted assertions; the genuine-expiry checkpoint had 11 passing observations plus one inconclusive direct-Auth classification (overall false). Neither their counts nor the old #73 status are inherited
by this new branch. #150 is not merged into this candidate. No cloud migration,
reset, destructive test, live Gemini dispatch or environment-file read was made. Historical backup/restore rehearsal does not authorize or guarantee restoration of the current hosted state; reassess before any new destructive run.

## Open gates and proposed order

1. **Hùng / user:** UI-15 read-only refresh is complete within the scope recorded below. Next propose a bounded new-fixture/live-AI increment for explicit approval; UI-15 does not authorize it.
2. **Duy + Đạt:** select/confirm a common pinned FE/BE candidate and compatible DB/
   non-secret configuration manifest for acceptance. Function-body matching alone
   is insufficient. Record actual selected RPC/Storage timeout values and any local override in
   the pinned manifest; do not infer current settings from historical runs.
3. **Hùng with producer/OPS owners:** specify the remaining live partial/retry/
   fallback, ambiguous Storage recovery and multi-worker cases and required AI/
   mutation budgets before execution. Do not reuse old budgets across new tasks.
4. **Quỳnh + Hùng, baseline confirmed by Duy/Đạt:** align Golden/SSE and final
   frozen-head regression. Rerun affected cohorts if the candidate changes.

Until those gates have evidence, this continuation can be shared as a Draft;
TASK-12 is not Done and no G0/G1/G2 acceptance or production security assurance is
claimed. Publish only sanitized results; raw logs, tokens, signed URLs, user data
and generated private artifacts stay out of Git.

## Executed UI-15 — 10/12/2026

- Both the read-only A/B scope and the separate Docker runtime switch were approved by Hùng. Runtime FE/BE source: `9b7058b512e01560b986c579cbb5374c4701a476`, clean `scratch/frontend-latest` checkout. No migration was applied.
- Backend image: `sha256:ee805b9da3fb94887f30273fca2cafaeb24486aa2a4c6117358e2df03d837611`; frontend image: `sha256:3c1e6c491a7830d91d78d25715a0631bfbd16520077a226cf9dbc163b2b63ef3`. Both healthy. Runtime allowlisted values: RPC timeout15s, Storage timeout60s; private export, lazy generation, EXT04, configured export and OMR enabled. Docker loaded the existing env files; their content was not read or changed.
- Supplemental read-only catalog: exact signatures of the three migration039 source-write RPCs and the private-ledger RPC present, SECURITY DEFINER with explicit search_path; only service_role has EXECUTE among tested roles. Legacy two-argument source writer revoked from authenticated/service_role. RLS enabled for exam_sessions/source_questions/private_export_ledger; anon/authenticated lack column INSERT/UPDATE and table DELETE on source/ledger. UUID source revision column exists. This remains a selected compatibility check, not complete schema/constraint/policy proof.
- Chrome local, separate persistent A/B profiles, viewport1440×900, existing exported synthetic TASK-12 fixture only. Browser guards blocked non-GET/HEAD/OPTIONS `/api/**` requests. **18/18 read assertions passed:** authenticated distinct users, draft/completed/Bank list reads, stable exported fixture, owner detail/receipt/export200, owner Review snapshot423 (locked exported state), other-account detail/review/receipt/export404.
- Four navigation observations: Bank, Review, Finalize/Preview and Export each retained the requested route with a main element and no login redirect. Finalize displayed the saved receipt. No blocked `/api` write request was observed; the guard does not cover Auth refresh or all network traffic and does not establish that the whole DB was unchanged. These are route/shell observations, not assertions about full rendered content, layout, editable Review, new export generation or signed downloads.
- No live Gemini call, new fixture write, file upload, download-link issuance, migration/reset or fault injection in this round. Historical expiry evidence is not retested here. CI on code head9b7058b: six reported checks passed (backend, frontend, Windows assets, Docker, CodeQL/actions analysis).

## Fresh synthetic increment — 10/12/2026, incomplete

- Hùng separately approved one new A-owned fixture with two known-answer synthetic sources, exactly two Blueprint tasks and one generation task with two questions × two versions, followed by normal Review/Finalize/Export/download and B isolation. Existing deadlines/retry/quota policies remain unchanged. No new AI task or manual retry is inferred from this scope.
- Sources: equation `2x+3=11` (B, x=4) and derivative of `x^2+4x+4` at0 (C, value4), independently checked. Both Blueprint outputs reached ready. Task counts describe approved/started logical tasks, not measured provider-request counts.
- The initial create attempt was blocked by the retained read-only browser guard (no response). Exact-name owner workspace reconciliation returned total0 before another create was attempted. This failed harness attempt is preserved separately, not counted as a passing product assertion.
- One real generation task produced four persisted `AI_RESULT` rows: question2/version1–2 succeeded; question1/version1–2 failed with **VALIDATION_TIMEOUT**, one attempt each. No clone/fallback success is inferred from completed slots. Source hash/revision/owner matched when rechecked after start; a fresh pre-generation hash check was missing from the initial runner and was added for future invocations, not retroactively claimed.
- Snapshot remained `generating`, completed2/4, with failed statuses for question1 and no active lease. Polling client was stopped; no restart/retry, manual result substitution, approval, export or download was performed. Earlier export/receipt observations concern the old fixture from UI-15, not this new run.
- Both failed rows store candidate=null and validation=null, so the original generated input cannot be replayed exactly. Independent source-shaped cold tests passed (roughly2–4s, including two concurrent spawned validators); fraction-form synthetic distractors exercised the remaining logic-checker→LaTeX path but still passed. These observations do not establish the live root cause or justify a math patch/timeout increase.
- Browser write guards were tightened to an exact operation/journal allowlist with one dispatch per operation; source-artifact retry, regeneration and whole-job restart remain denied. No data outside this new fixture was edited.
- Proposed next diagnostic step requires separate approval: one focused question1 retry for its two version targets, zero new Blueprint tasks, fixture-only private candidate/Blueprint capture before validation plus stage/timing instrumentation, then offline cached replay. Temporary diagnostics are prepared/tested in ignored scratch only, not deployed or committed. They cannot recover the two lost historical candidates. No timeout, migration or product contract change is made on current evidence.
