# Benchmark 2026-12-22: true/false groups and short answers

20 written seeds (`data/seeds_typed.json`: T01-T10 true/false, A01-A10 short answer), 3 variants each,
`gemini-3.5-flash-lite`, Gemini only. Seed answers were checked with SymPy.
Every generated variant was solved again by hand, statement by statement, by the author of the change (Claude).
There was no blind second solver, unlike the single-choice reports.

| Metric | Run 1 | Run 2 | **Run 3 (this folder)** |
|---|---|---|---|
| True/false: generated | 30/30 | 30/30 | **28/30** |
| True/false: whole key correct | 25/30 | 29/30 | **28/28** |
| Short answer: generated | 25/30 | 28/30 | **28/30** |
| Short answer: key correct | not fully checked | 27/28 | **28/28** |
| First attempt (T / A) | 24 / 16 | 23 / 24 | 12 / 17 |
| Gemini requests (20 seeds) | 63 | 67 | 83 |
| Seconds per seed, p50 (T / A), 3-4 seeds in parallel | 18 / 29 | 30 / 26 | 50 / 32 |

Run 3 meets the targets of the plan (generated >= 90%, key >= 95%). Together: 56/56 correct keys,
95% Wilson interval 93.6-100.

## What changed between runs

1. **Run 1 told the model which statements had to be true.** It bent its own solution to fit in 5 of 30 variants.
   Now the model solves first and writes each statement in a true and a false version; code picks one per statement
   from a pattern the model never sees.
2. **Run 2 shipped two wrong integrals** (T04-v1, A07-v1). The new check `solution_arithmetic` recomputes every closed
   equality in the steps. On 172 recorded solutions (55 + 58 + 59 single-choice) it flagged 6, all really wrong,
   and nothing else.
3. In run 3 that check rejected T04-v1 and T04-v2, where the model kept a wrong distance after four attempts. The
   question is missing instead of wrong, and the teacher sees it as missing.

## Limits

- The app itself confirms few answers: 47 of 56 variants carry the warning "not fully verified", which names the
  statements to check. Teacher review stays necessary, more than for single choice.
- Variants of one seed sometimes reuse the same function (T01, T08) or the same numbers with other wording (A09-v2, v3).
- A02-v2 and A02-v3 were identical except for LaTeX spacing. The duplicate check was fixed after this run.
- 2 variants (A03-v3, A06-v3) failed as DUPLICATE_CANDIDATE. More retries make these types slower than single choice.
- Runs 1 and 2 are summarised here only; their raw files are not kept.
