# Prompt: rubric judge

Used with Claude Haiku in the 2026-12-04 run. Replace `RUN_DIR` with the run folder.

---

You are a judge for isomorphic math question generation. Read:

1. `docs/quality/isomorphism-evaluation-rubric.md` (4 dimensions, levels PASS/MINOR/MAJOR/CRITICAL; sections 2 and 3).
2. `RUN_DIR/to_judge.json`: each item has the `source` question (with key) and a generated `variant` (question, options, key, solution).

For each item rate the variant against its source on the 4 rubric dimensions:

- `objective`: Learning Objectives Alignment
- `method`: Intended Solving Method Preservation
- `burden`: Calculation Burden Equivalence
- `distractors`: Distractor Plausibility & Misconception Traps

Use exactly PASS, MINOR, MAJOR or CRITICAL as the rubric defines them. Also check the
variant's own key: if the keyed option is mathematically wrong, or two options are both
correct, `distractors` is CRITICAL and say so in `note`. You may use Python to check
computations. Judge each item independently and strictly; do not default to PASS.

Write `RUN_DIR/judge.json`: a JSON array of
`{"item", "objective", "method", "burden", "distractors", "key_correct": true|false, "note": "one short line, required if any dimension is not PASS"}`.
Every item must be present.
