# Benchmark 2026-12-13: solve before choosing the key

Same setup as [2026-12-12](../2026-12-12/REPORT.md) and [2026-12-13](../2026-12-13/REPORT.md): 20 MVP-scope seeds,
3 variants each, `gemini-3.5-flash-lite`, Gemini only (no OpenAI key configured).
Code: branch `feat/generation-solve-before-key` (on top of PR #187).

Change under test: the JSON schema now asks Gemini for
`question_text → options → solution (steps → final_answer → correct_key) → correct_key`.
Before, the key was written twice before any solution step (`correct_key`, then `solution.correct_key`).
Gemini writes keys in schema order, so the key used to be chosen before the problem was solved.

| Metric | 2026-12-12 (dev) | 2026-12-13 (#187, first checks) | **solve-first + #187** |
|---|---|---|---|
| Generation success | 98.3% (59/60) | 100% (60/60) | 98.3% (59/60) |
| First attempt | 83.1% | 95.0% | 94.9% |
| Answer exact match | 88.1% (52/59) | 93.3% (56/60) | **100% (59/59)**, CI 93.9–100 |
| Control (source questions) | 100% | 100% | 100% |
| Copy of source | 0% | 1.7% | 0% |
| Numbers changed | 96.6% | 93.3% | 98.3% |
| Latency per seed p50 / p95 | 20.2 s / 60.0 s | 13.1 s / 16.3 s | 13.6 s / 18.5 s |
| Gemini requests | 55 | 43 | 46 |

Two blind solvers (Haiku, Sonnet) agreed on all 79 items. The one missing variant (S13-v1) failed as
DUPLICATE_CANDIDATE after 4 attempts. Three variants needed one retry (S09-v1, S26-v1, S27-v3); the run log
does not record which check caused them. The general solver of #187, replayed on the final variants,
decided 38 of 59 and flagged none.

One run of 59 variants: 0 wrong keys is strong but not proof (95% CI lower bound 93.9%). The request
count did not grow: the schema change costs no extra calls.
