# End-to-end run, 2 January 2027 (TC-14 and TC-15)

Evidence for Section "End-to-end run" of the final report.

- Code: `dev` at `01854002`. Backend in the project's Linux image, frontend from the Vite dev server, a private local
  Supabase stack, real Gemini calls (`gemini-3.5-flash-lite`). Not run on the production site.
- Claude operated the browser and recomputed the 44 printed answers.

| File | Content |
|---|---|
| `source-exam.md` | Exam uploaded in step 1: 12 multiple choice, 4 true/false, 6 short answer |
| `exam_101.pdf`, `exam_102.pdf`, `answer_key.pdf` | Files exported in step 5 |
| `filled-sheets.pdf` | Six sheets filled by a script, three per code (not paper scans) |
| `scores.csv` | Scores exported by the web app |

Scores worked out from `answer_key.pdf` and the marked bubbles: 9.75, 8.25, 5.85 (code 101) and 10, 7.75, 3.5
(code 102). They equal `scores.csv`.

TC-15 used the same source exam in shuffle-only mode: two codes were approved and exported.

The PDFs here were exported before PR 235. They print a decimal comma inside a formula as `{,}` (Part II, question 1 of
code 101 and question 4 of code 102); PR 235 fixes this.
