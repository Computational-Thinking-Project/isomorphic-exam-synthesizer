# Generation union policy

- Mode: author; workflow v0.1 proposed / INPUT-20261109.
- Base: dev@78eaf47, branch codex/generation-union-policy. Ad hoc user request; no new team assignment.
- Decision: B union {values, context}; all invariants, forbidden changes and other content constraints remain binding. User confirmed on 07/12/2026.
- Scope: scheduling and AI permissions through config, claim, retry, review regeneration and export provenance. Do not alter canonical Blueprint evidence or old frozen jobs.
- Publication: user authorized commit/push, a Draft PR and review requests to Duy and Dat on 07/12/2026. Hosted migrations, live Gemini requests and merge remain outside this publication request.

## Plan

1. Add frozen mapping 1.3 and a forward SQL migration; keep 1.0–1.2 semantics.
2. Propagate profile and full canonical dimensions through worker, targeted regeneration and provenance checks.
3. Keep old prompt/fingerprint for historical resume; new prompt makes dimension permissions subordinate to all content constraints and does not require changing every dimension.
4. Test malformed evidence, union vs historical clone, shuffle, retry, regeneration and migration replay on disposable PostgreSQL; run affected regression/lint/type checks.
5. Independent GPT-6.1 Sol High review, resolve findings, then report actual results and deployment limits.

## Verification / handover

- Independent GPT-6.1 Sol High review: implementation agreed; historical 1.0 regeneration and profile propagation findings resolved. This is not a GitHub Approve.
- `python -m pytest tests/generation tests/services tests/exporter tests/ai -q -p no:cacheprovider`: **1530 passed, 13 skipped**, one existing Starlette deprecation warning. Ran without network from a copy of backend/docs/scripts on the container Linux filesystem; assertions and timeouts unchanged.
- Windows bind-mount run of the same broad selection: **1525 passed, 13 skipped, 5 timeout failures**. A baseline 78eaf47 control of eight relevant cases also timed out (7 passed, 1 failed). Linux-copy result above is the successful final broad run; do not describe the bind-mount run as PASS.
- `RUN_TASK207_REAL_DB_TESTS=1 python -m pytest tests/migrations/test_union_variation_policy.py -q -p no:cacheprovider`: **5 passed** on disposable PostgreSQL 17, applying the current chain through 037 then 038. Includes union persistence/review/targeted regeneration, shuffle-only, migration replay, frozen 1.2 retry, legacy 1.0 regeneration and SQL/Python parity. The isolated cluster was removed afterwards.
- New mock/profile tests: **16 passed**, covering immutable evidence, malformed policies, old fingerprints, batch/single/repair/targeted prompts and union adapter resume (included in broad run).
- Scoped `ruff check --no-cache`: PASS. `mypy app --ignore-missing-imports`: PASS, 141 files. `git diff --check`: PASS.
- Docker Compose watch automatically synced local backend code. **Hosted migration 038 has not been applied**, so new hosted jobs still use the existing database profile until rollout. No live Gemini requests, manual runtime rebuild or cloud migration was performed. Publication is authorized separately above.
- Free-text semantic constraints are not proven by structural validation; normal teacher review remains required.
