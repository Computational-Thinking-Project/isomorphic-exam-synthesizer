# Generation blueprint-driven policy

- Mode: author; workflow v0.1 proposed / INPUT-20261109.
- Base: `dev`, branch `codex/generation-union-policy`.
- Decision: `D = B \ {option_order}` (AI only transforms content dimensions allowed by the confirmed Blueprint; `option_order` is excluded from AI and handled by `shuffle_options`; `option_order`-only yields `ORIGINAL_CLONE` with zero AI/quota calls). All invariants, forbidden changes and other content constraints remain binding.
- Scope: scheduling and AI permissions through config, claim, retry, review regeneration and export provenance. Keeps mapping `1.3` and migration `038_union_variation_policy.sql`. Do not alter canonical Blueprint evidence or old frozen jobs (1.0–1.2).
- Publication: PR #150 (`feat(generation): derive variation policy from confirmed blueprint`). Hosted migrations, live Gemini requests and merge remain outside this task.

## Plan

1. Add frozen mapping 1.3 and a forward SQL migration; keep 1.0–1.2 semantics.
2. Propagate profile and full canonical dimensions through worker, targeted regeneration and provenance checks.
3. Keep old prompt/fingerprint for historical resume; new prompt makes dimension permissions subordinate to all content constraints and does not require changing every dimension.
4. Test malformed evidence, union vs historical clone, shuffle, retry, regeneration and migration replay on disposable PostgreSQL; run affected regression/lint/type checks.
5. Independent GPT-6.1 Sol High review, resolve findings, then report actual results and deployment limits.

## Verification / handover

- `python -m pytest tests/generation/test_union_policy.py -q`: **18 passed**, covering `D = B \ {option_order}`, `option_order`-only `ORIGINAL_CLONE`, mixed `wording` + `option_order` without clone quota, all-clone `ai_generation` keeping `generation_mode=ai_generation`, malformed policies, old fingerprints, batch/single/repair/targeted prompts and resume.
- `RUN_TASK207_REAL_DB_TESTS=1 python -m pytest tests/migrations/test_union_variation_policy.py -q`: **5 passed** on ephemeral PostgreSQL 16, applying the current chain through 037 then 038. Includes policy freeze/review/targeted regeneration (`["wording"]`), shuffle-only, migration replay, frozen 1.2 retry, legacy 1.0 regeneration and SQL/Python parity.
- `python -m ruff check app`: **PASS**. `python -m mypy app --ignore-missing-imports`: **PASS** (144 source files). `git diff --check`: **PASS**.
- **Hosted migration 038 has not been executed by this task**, and no live Gemini API calls were run for this final verification pass.
- Free-text semantic constraints are not proven by structural validation; normal teacher review remains required.
