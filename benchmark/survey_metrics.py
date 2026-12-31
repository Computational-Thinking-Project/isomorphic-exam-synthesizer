"""User survey: means, distributions and counts from the anonymous responses.

    python survey_metrics.py ../docs/evaluation/data/survey.csv RUN_DIR

Writes metrics.json in RUN_DIR. A blank rating means "cannot judge" and is left out of the mean, never counted as 0.
Standard library only.
"""

import csv
import json
import sys
from collections import Counter
from pathlib import Path

RATINGS = {
    "Q6a": "interface", "Q6b": "layout", "Q6c": "ease_of_actions", "Q6d": "guidance_and_messages", "Q6e": "speed",
    "Q8a": "exam_correctness", "Q8b": "exam_question_type", "Q8c": "exam_difficulty", "Q8d": "exam_presentation",
    "Q9": "time_saved", "Q10": "fits_needs", "Q12": "overall", "Q13": "keep_using",
}


def rating(values: list[str]) -> dict:
    given = [int(v) for v in values if v]
    if any(v not in range(1, 6) for v in given):
        raise ValueError("ratings must be 1-5")
    return {"mean": round(sum(given) / len(given), 2) if given else None, "n": len(given),
            "cannot_judge": len(values) - len(given), "counts": {str(v): given.count(v) for v in range(1, 6)}}


def count(rows: list[dict], column: str) -> dict:
    return dict(Counter(v for r in rows for v in r[column].split(";") if v).most_common())


def main(survey_path: str, run_dir: str) -> dict:
    with Path(survey_path).open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    metrics = {
        "respondents": len(rows),
        "background": count(rows, "background"), "experience": count(rows, "experience"),
        "completed_an_exam": count(rows, "completed"),
        "ratings": {name: rating([r[column] for r in rows]) for column, name in RATINGS.items()},
        "difficult_steps": count(rows, "difficulty"), "barriers": count(rows, "barriers"),
    }
    out = Path(run_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return metrics


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    print(json.dumps(main(*sys.argv[1:]), ensure_ascii=False, indent=2))
