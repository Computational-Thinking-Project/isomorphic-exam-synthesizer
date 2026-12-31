# Benchmark 2026-12-31: one exam checked by hand

Two people solved one generated exam and compared each question with its source. All numbers below come from
`metrics.json`, which `hand_check.py` computes from the files in this folder.

## Setup

- **Exam:** 22 questions with the structure of the national graduation exam: 12 multiple-choice, 4 true/false,
  6 short-answer. One variant per source question (`exam.pdf`).
- **Sources:** 12 VNHSGE questions from `data/seeds.json` (S) and 10 written by the team from `data/seeds_typed.json`
  (T, A). They were fixed before generation.
- **Generation:** deployed version `6b15ccd9`, `gemini-3.5-flash-lite`, no OpenAI.
- **Graders:** two mathematics education students, third and fourth year. They worked separately, without the system's
  keys, with a pocket calculator allowed. Solving took 69 minutes (grader 1) and 74 minutes (grader 2).

## Answer keys

A key is correct when it equals the grader's answer. A true/false question counts only when all four statements match.

| Type | Grader 1 | Grader 2 | 95% Wilson interval |
|---|---|---|---|
| Multiple-choice | 12/12 | 12/12 | 75.7–100% |
| True/false | 4/4 | 4/4 | 51.0–100% |
| Short-answer | 6/6 | 6/6 | 61.0–100% |
| **All** | **22/22** | **22/22** | **85.1–100%** |

The graders gave the same answer to all 22 questions. The app had recomputed the answer by itself for only 9 of the 22;
the other 13 rely on the model's own solution, so the hand check adds the most there.

## Comparison with the source question

Counts are grader 1 / grader 2. The levels are defined in the [benchmark README](../../README.md#rubric-so-với-câu-gốc).

| Criterion | PASS | MINOR | MAJOR | CRITICAL | Same rating | Cohen's kappa |
|---|---|---|---|---|---|---|
| Learning goal | 21 / 22 | 1 / 0 | 0 / 0 | 0 / 0 | 21/22 | 0.00 |
| Solving method | 18 / 18 | 3 / 3 | 1 / 1 | 0 / 0 | 22/22 | 1.00 |
| Workload | 21 / 21 | 1 / 1 | 0 / 0 | 0 / 0 | 22/22 | 1.00 |
| Distractors (multiple-choice only) | 9 / 11 | 2 / 0 | 1 / 1 | 0 / 0 | 10/12 | 0.45 |
| **All ratings** | | | | | **75/78** | **0.78** |

Kappa for the learning goal is 0 although the graders differ on one question only: almost every rating is PASS, so kappa
says nothing there. Taking the worse rating of each question, 15 passed every criterion, 5 had a minor difference, and
2 had a major one.

| Question | Worst level | What differs from the source |
|---|---|---|
| I.3 (S13) | MAJOR | The wrong options 5, 8 and -22 do not come from typical student mistakes |
| II.2 (T04) | MAJOR | The velocity 3(t - 2)^2 never changes sign, so the integral no longer has to be split |
| I.2 (S23) | MINOR | The inner function 2x + 1 adds one derivative step |
| I.6 (S11), I.8 (S26) | MINOR | One wrong option matches no typical mistake (grader 1 only) |
| II.3 (T05) | MINOR | Statement d) needs a logarithm and a calculator |
| III.1 (A08) | MINOR | -0.25 must be rounded, while the source answer is exact |

The full reasons, in Vietnamese, are in `ratings.csv`.

## Other findings

- **Key positions:** all four true/false keys are TFTT, because the benchmark generates each question alone. In the app the
  pattern also depends on the position in the exam. The multiple-choice keys, before any shuffling, are A 7, B 3, C 1, D 1.
- **Generation:** the first run produced 20 of 22 questions with 54 requests. S26 failed validation after four attempts
  and T04 stopped when the provider was unavailable. Both were run again (7 more requests) and succeeded.
  In the final set, 16 of 22 passed on the first attempt.

## Limits

- One exam, one variant per source question. The interval still allows a true key accuracy of 85%.
- The graders are students, not practising teachers.
- The source questions were also used while the system was being improved.
- All questions are algebra and calculus; none needs a figure, a graph or a table.

## Files

| File | Content |
|---|---|
| `exam.pdf` | The exam as the graders received it, with the source questions in the appendix |
| `answers.csv` | Both graders' answers and notes; T/F are true and false |
| `ratings.csv` | Both graders' ratings with their reasons |
| `generation.json` | Final output of the 22 questions, including keys, solutions and validator checks |
| `generation_first_run.json` | Raw first run, before S26 and T04 were repeated |
| `metrics.json`, `items.csv` | Computed results, in total and per question |

Graders are numbered 1 and 2; their names are not stored in the repository.
