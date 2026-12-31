# User survey, 24–30 December 2026

29 people used the deployed product on their own and then answered a Google Forms survey in Vietnamese. All numbers come
from `metrics.json`, which `survey_metrics.py` computes from
[`docs/evaluation/data/survey.csv`](../../../docs/evaluation/data/survey.csv). The survey measures opinions. It does not
show that the answer keys are right; the [hand check](../2026-12-31-hand-check/REPORT.md) does that.

## Respondents

- **Recruitment:** friends of the team who study or studied education, invited with the form link.
- **Background:** 8 in mathematics education, 18 in other education subjects, 3 outside education.
- **Experience with mathematics exams:** none 1, under one year 22, 1–3 years 3, over 5 years 3.
- **Made a complete exam:** 24 of 29 (17 alone, 7 with help); 5 finished part of it. This is self-reported.

## Ratings (1–5)

| Question | Mean | Rated | Cannot judge | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|---|---|
| Interface | 4.28 | 29 | 0 | 0 | 0 | 1 | 19 | 9 |
| Layout | 3.97 | 29 | 0 | 0 | 0 | 7 | 16 | 6 |
| Ease of actions | 4.07 | 29 | 0 | 0 | 0 | 4 | 19 | 6 |
| Guidance and messages | 3.86 | 29 | 0 | 0 | 1 | 7 | 16 | 5 |
| Speed | 3.72 | 29 | 0 | 0 | 2 | 7 | 17 | 3 |
| Exam: mathematical correctness | 4.35 | **17** | **12** | 0 | 0 | 0 | 11 | 6 |
| Exam: right question type | 4.18 | 28 | 1 | 0 | 0 | 1 | 21 | 6 |
| Exam: same difficulty | 3.85 | **20** | **9** | 0 | 0 | 7 | 9 | 4 |
| Exam: presentation | 4.38 | 29 | 0 | 0 | 0 | 2 | 14 | 13 |
| Time saved | 3.83 | 29 | 0 | 0 | 2 | 8 | 12 | 7 |
| Fits my needs | 3.72 | 29 | 0 | 0 | 1 | 10 | 14 | 4 |
| **Overall satisfaction** | **4.00** | 29 | 0 | 0 | 0 | 4 | 21 | 4 |
| Want to keep using it | 3.86 | 29 | 0 | 0 | 2 | 10 | 7 | 10 |

"Cannot judge" is left out of the mean. Ten of the 12 people who could not judge correctness are in education subjects
other than mathematics.

## Difficulties and barriers (several answers allowed)

| Difficult step | People | | Barrier to real use | People |
|---|---|---|---|---|
| None | 14 | | Doubts about accuracy | 10 |
| Reviewing questions | 7 | | Missing topics | 7 |
| Configuring | 3 | | Needs a lot of editing | 5 |
| Waiting | 3 | | Privacy | 5 |
| Exporting | 3 | | Account required | 5 |
| Uploading | 1 | | Slow | 4 |
| | | | Export format | 2 |
| | | | None | 5 |

## Limits

- The respondents are friends of the team and gave their names, which may have made the ratings kinder.
- Only 8 of 29 come from mathematics education.
- 26 of 29 answered before the release of 30 December, which added true/false and short-answer questions and changed the
  interface. The survey says little about those changes.
- Names, times and free-text answers are not published.
