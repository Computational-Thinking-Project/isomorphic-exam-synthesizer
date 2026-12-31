# Evaluation data (Chapter 9 of the final report)

- `make_figures.py` draws the five figures of Chapter 9 from `data/` into `docs/report/final-report/figures/`. Library versions: `requirements-lock.txt`.
- `data/benchmark_runs.csv`, `data/latency_per_seed.csv`: extracted from `benchmark/results/`.
- `data/concurrency_latency.csv`: from `docs/tasks/PERF-P0_VALIDATION.md` (milliseconds, simulated environment).
- `data/survey.csv`: 29 survey responses (24-30 December 2026). Names, times and free-text answers were removed; a blank rating means "cannot judge".
- Lookahead table: `docs/tasks/lazy-generation-lookahead.md`. Answer-sheet table: `docs/tasks/automated-exam-grading.md`. Rubric: `docs/quality/isomorphism-evaluation-rubric.md`.
- `data/hand_check.csv`: hand check of one generated exam (22 questions, 31 December 2026) by two mathematics education students, without names. A blank rating means the criterion does not apply.
