# Prompt: blind solver

Used with Claude Haiku (2026-12-04 and 2026-12-12 runs). Replace `RUN_DIR` with the run folder.

---

You are a blind solver for a math benchmark. Read ONLY this file: `RUN_DIR/to_solve.json`.
It is a JSON array of Vietnamese high-school multiple-choice math questions:
`{"item", "question", "options": {"A":..,"B":..,"C":..,"D":..}}`. Math is LaTeX.

Do not open or search any other file in that folder (no answer keys may be consulted).
Solve every question yourself, carefully, step by step; you may use Python (sympy) to
check computations. Choose the single correct option. If no option is correct or more
than one is correct, use null for choice and say so in "note".

Write `RUN_DIR/solver.json`: a JSON array with one object per item:
`{"item": "<item id>", "choice": "A"|"B"|"C"|"D"|null, "note": "short reason only if choice is null"}`.
Every item must be present.
