# Evaluation data (Chapter 9 of the final report)

- `make_figures.py` draws the five figures of Chapter 9 from `data/` into `docs/report/final-report/figures/`. Library versions: `requirements-lock.txt`.
- `data/latency_per_seed.csv`: from `benchmark/results/2026-12-31-exam-form-solution-check/`. `data/benchmark_runs.csv` covers earlier versions; its figure is no longer used in Chapter 9.
- `data/concurrency_latency.csv`: from `docs/tasks/PERF-P0_VALIDATION.md` (milliseconds, simulated environment).
- `data/survey.csv`: 29 survey responses (24-30 December 2026). Names, times and free-text answers were removed; a blank rating means "cannot judge".
- Lookahead table: `docs/tasks/lazy-generation-lookahead.md`. Answer-sheet table: `docs/tasks/automated-exam-grading.md`. Rubric: `docs/quality/isomorphism-evaluation-rubric.md`.
- Hand check of 31 December 2026 (22 questions, two graders): raw sheets, results and script are in `benchmark/results/2026-12-31-hand-check/`.
