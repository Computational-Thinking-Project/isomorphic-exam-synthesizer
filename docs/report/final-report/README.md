# CSC10014 Final Project Report – LaTeX template (fit@hcmus)

## Upload to Overleaf
1. Overleaf > New Project > Upload Project > choose this .zip.
2. Menu > Compiler: **pdfLaTeX** (Overleaf default) or **XeLaTeX** — both work. Main document: `main.tex`.
3. Recompile. The first build shows blue guidance boxes and red [placeholders].

## Fill in, in this order
1. `info.tex` – product name, tagline, team, class, members table, lecturers, links.
2. `chapters/01_…` to `chapters/12_…` – replace every red [placeholder]; follow the blue guidance boxes.
3. `figures/` – add your diagrams and screenshots; replace each `\figbox{…}` with `\includegraphics`.
4. `references.bib` – add your sources; cite with `\cite{key}`.
5. Write the abstract (`chapters/00_abstract.tex`) last.

## Before submitting
- In `main.tex` set `\showguidefalse` to hide all guidance boxes.
- Search the PDF for "[" – no red placeholder text should remain.
- Go through the Submission Checklist (Appendix E).
- Submit `CSC10014_Team[NN]_Report.pdf`.

## Chapters
| # | File | Content |
|---|------|---------|
| – | 00_cover, 00_abstract | cover page (from info.tex), abstract, acknowledgements |
| 1 | 01_introduction | background, target users, pain points, problem statement, goals, scope |
| 2 | 02_theory | theoretical background and related work |
| 3 | 03_computational_thinking | decomposition, pattern recognition, abstraction and the Blueprint, algorithms, worked example |
| 4 | 04_requirements | personas, journey, actors, use-case diagram & specs, FR/NFR, acceptance criteria |
| 5 | 05_design | architecture, pipeline, class diagram, sequence diagram, AI component, stack |
| 6 | 06_data | data inventory, data model, storage choices, lifecycle |
| 7 | 07_security | threats, security level & evidence, auth, OWASP LLM risks, privacy |
| 8 | 08_uiux | principles, user flow, sketch vs final, final screens, iterations |
| 9 | 09_implementation | features, sprints, how to run, limitations, contributions |
| 10 | in main.tex | testing: strategy, scenarios, test cases, automation & CI, defects |
| 11 | in main.tex | evaluation: survey, latency, security, AI quality, summary of results |
| 12 | 12_conclusion | summary, goals achieved, lessons, limitations, future work |
| A–E | 13_appendices | survey, test sheet, prompts, AI-use declaration, submission checklist |
