# Benchmark 2026-12-31: standard-form exam

The first run on the full exam form: 12 multiple-choice, 4 true/false and 6 short-answer questions, 3 variants each.
It measures whether the system can produce the exam and how fast. **It does not score whether the keys are right**; the
[hand check](../2026-12-31-hand-check/REPORT.md) does that, on another set of variants from the same 22 source questions.

## Setup

- **Sources:** `data/seeds_exam.json`, the same 22 questions as the hand check, in exam order.
- **Code:** same backend code as the deployed version `6b15ccd9`; `gemini-3.5-flash-lite`, no OpenAI.
- **Run:** one source question at a time, on a development laptop, about 9 minutes in total. This is the first and only run; no
  question was repeated.
- **Provider state:** Gemini returned HTTP 503 (overloaded) 50 times during the run. The app retried each time.

## Results

| Metric | Multiple-choice | True/false | Short-answer | **All** |
|---|---|---|---|---|
| Generated | 33/36 (91.7%) | 9/12 (75.0%) | 17/18 (94.4%) | **59/66 (89.4%)** |
| 95% Wilson interval | 78.2–97.1% | 46.8–91.1% | 74.2–99.0% | 79.7–94.8% |
| Passed on the first attempt | 33/33 | 6/9 | 12/17 | 51/59 (86.4%) |
| Answer recomputed by the app | 20/33 | 3/9 | 0/17 | 23/59 (39.0%) |
| Copy of the source | 1 | 0 | 0 | 1 |
| Same variant twice | 0 | 0 | 0 | 0 |
| Numbers changed | 29/33 | 9/9 | 17/17 | 55/59 |
| Seconds per source question, p50 / p95 | 19.0 / 37.6 | 34.9 / 62.9 | 16.5 / 34.4 | 19.0 / 39.0 |
| Gemini requests | 24 | 21 | 24 | 69 |

**None of the three exam versions was complete.** Versions 2 and 3 had 20 of 22 questions, version 1 had 19. A teacher would have to
generate the missing questions again.

## Why 7 variants are missing

| Source | Lost | Cause |
|---|---|---|
| S23 (derivative of a logarithm) | 3 | Gemini was unavailable while the Blueprint was being made |
| T04 (distance travelled) | 3 | The model got the integral of the absolute value wrong four times; the check `solution_arithmetic` rejected it |
| A03 (largest box) | 1 | A formula in the solution lacked math delimiters, four times |

Without the provider outage the rate would be 59/63 (93.7%). T04 is a real weakness: the system refused to give a wrong
question, but it could not produce a right one.

## A broken question that passed

A10-v3 passed every check on the first attempt, although its text contains the model's own notes:
`x^3 - 3tuấn_biến_đổi_khác_nhưng_giữ_hàm_mới`, then `-> thay bằng y = x^3 - 48x + m`. No current check looks for this.
The teacher sees it during review, but the validator should have stopped it.

## Compared with 13 December

The [run of 13 December](../2026-12-13-solvefirst/REPORT.md) generated 98.3% with p95 18.5 s. The two runs should not be read
as a regression: that one had multiple-choice questions only, 20 other source questions, and a different provider state.

## Limits

- One run. With 12 true/false variants, a single failed source question moves the rate by 25 points.
- Each source question is generated alone, so all true/false questions of one version get the same key pattern (version 1: TFTT). In
  the app the pattern also depends on the position in the exam, so this does not happen there.
- The source questions were also used while the system was being improved.

## Files

`generation.json` (raw output), `metrics.json` and `items.csv` (from `exam_metrics.py`), `run.log` (progress and provider
errors).
