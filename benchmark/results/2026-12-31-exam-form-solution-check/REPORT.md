# Benchmark 2026-12-31: standard-form exam, solutions recomputed

The full exam form with the final generator: 12 multiple-choice, 4 true/false and 6 short-answer questions, 3 variants each. It measures
whether the system can produce the exam and how fast. **Nobody has solved these variants by hand.** The
[hand check](../2026-12-31-hand-check/REPORT.md) covers an exam from the previous version.

## Setup

- **Sources:** `data/seeds_exam.json`, 22 questions in exam order.
- **Code:** commit `f16fb707`; `gemini-3.5-flash-lite`, no OpenAI. Variation rules are the same as on the web.
- **Run:** one source question at a time, on a development laptop, about 8.5 minutes in total.
- **Provider state:** Gemini returned HTTP 503 (overloaded) 19 times. The app retried each time.

## Results

| Metric | Multiple-choice | True/false | Short-answer | **All** |
|---|---|---|---|---|
| Generated | 36/36 (100%) | 10/12 (83.3%) | 18/18 (100%) | **64/66 (97.0%)** |
| 95% Wilson interval | 90.4–100% | 55.2–95.3% | 82.4–100% | 89.6–99.2% |
| Passed on the first attempt | 35/36 | 5/10 | 16/18 | 56/64 (87.5%) |
| Answer recomputed by the app | 21/36 | 2/10 | 0/18 | 23/64 (35.9%) |
| Copy of the source | 0 | 0 | 0 | 0 |
| Same variant twice | 0 | 0 | 0 | 0 |
| Numbers changed | 35/36 | 10/10 | 17/18 | 62/64 |
| Seconds per source question, p50 / p95 | 18.4 / 24.1 | 39.4 / 60.6 | 19.5 / 25.8 | 19.1 / 45.9 |
| Gemini requests | 26 | 21 | 16 | 63 |

One of the three exam versions had all 22 questions; the other two had 21.

## Why 2 variants are missing

| Variant | Cause |
|---|---|
| T01-v3 (cubic function) | It repeated another variant |
| T05-v2 (bacteria growth) | A wrong approximate value in the solution; the validator rejected it |

## A faulty question that passed

A03-v3 asks for the largest open box, but the text calls it closed on top ("hộp kín một mặt trên"). The key 2000 is right only for the
open box. No automatic check covers wording, so the teacher has to read the question.

## Limits

- One run of this version. With 12 true/false variants, a single failed source question moves that rate by 25 points.
- These 22 source questions were also used while the generator was being improved, so the result may be too good.
- The commit after this run adds missing `$` signs to options that are one formula. It is not part of these numbers.
- Each source question is generated alone, so all true/false questions of one version get the same key pattern. On the web the pattern
  also depends on the position in the exam.

## Files

`generation.json` (raw output), `metrics.json` and `items.csv` (from `exam_metrics.py`), `run.log` (progress and provider errors).
