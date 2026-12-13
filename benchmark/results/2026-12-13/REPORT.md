# Benchmark 2026-12-13: PR #187 (answer-key checks)

Same setup as [2026-12-12](../2026-12-12/REPORT.md): 20 MVP-scope seeds (algebra and calculus, VNHSGE 2022–2023),
3 variants each, model `gemini-3.5-flash-lite`, Gemini only (no OpenAI key configured).
Code: branch `fix/validator-solution-key-consistency` at `af6b146d` (first version of the key checks).
Answers checked by two blind LLM solvers (Haiku and Sonnet) that never saw the keys; they agreed on all 80 items.

| Metric | 2026-12-12 (dev) | 2026-12-13 (PR) |
|---|---|---|
| Generation success | 98.3% (59/60) | **100%** (60/60) |
| First attempt | 83.1% | 95.0% |
| Structural validity | 100% | 100% |
| Answer exact match | 88.1% (52/59), CI 77.5–94.1 | **93.3%** (56/60), CI 84.1–97.4 |
| Control (source questions) | 100% | 100% |
| Copy of source | 0% | 1.7% (1/60) |
| Numbers changed | 96.6% | 93.3% |
| Latency per seed p50 / p95 | 20.2 s / 60.0 s | 13.1 s / 16.3 s |
| Gemini requests | 55 | 43 |

Latency is not comparable: the 12/12 run hit 51 Gemini 503 retries, this run hit none.

## Wrong keys left in this run (4/60)

| Item | Problem |
|---|---|
| S15-v3 | "Which function is increasing on R?": both B ($x^3-3x^2+3x$) and D are increasing. |
| S26-v2 | $\log_{a^3}(ab^3)$ with $\log_a b = 4$ is 13/3 (A); keyed B. |
| S27-v1 | Intersection $x_1 + x_2$ is 2 (A); keyed B. |
| S27-v2 | Intersection $x_1 + x_2$ is 5 (B); keyed A. |

The first version of the checks (`answer_consistency` and a narrow recompute) did not catch these: the
solution steps reach the same wrong value as the key, and the narrow recompute did not know these families.

## General solver (`answer_solver.py`, added after this run)

The narrow recompute was replaced by a general solver that recomputes the answer for 11 question families
(equation roots, explicit and linear integrals, derivative, extremum on an interval, asymptotes, modulus,
log value under a condition, sequences, symmetric root expressions, monotonic on R) and runs in the
validation worker. Replayed offline on every variant of three runs:

| Run | Variants | Decided | Wrong keys caught | False flags on correct keys |
|---|---|---|---|---|
| 2026-12-04 | 53 | 28 (53%) | 0 of 0 | 0 |
| 2026-12-12 | 59 | 40 (68%) | 7 of 7 | 0 |
| 2026-12-13 | 60 | 42 (70%) | 4 of 4 | 0 |

Caveat: the families were chosen from the question types in this benchmark, and the 12/12 and 12/13 wrong
keys were seen while writing them. Coverage on other question types is lower; undecided questions are
never blocked. A fresh generation run with the general solver has not been done yet.
