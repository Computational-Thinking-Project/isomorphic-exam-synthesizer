"""Offline tests for exam_metrics.py and survey_metrics.py, with guards on the published results."""

import json
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import exam_metrics  # noqa: E402
import survey_metrics  # noqa: E402

SEEDS = ROOT / "data" / "seeds_exam.json"
EXAMS = [ROOT / "results" / name for name in ("2026-12-31-exam-form", "2026-12-31-exam-form-solution-check")]
SURVEY = ROOT / "results" / "2026-12-30-survey"
RESPONSES = ROOT.parent / "docs" / "evaluation" / "data" / "survey.csv"


def published(folder):
    return json.loads((folder / "metrics.json").read_text(encoding="utf-8"))


def test_seed_file_has_the_standard_form():
    kinds = [exam_metrics.question_type(s) for s in json.loads(SEEDS.read_text(encoding="utf-8"))]
    assert kinds == ["single_choice"] * 12 + ["true_false"] * 4 + ["short_answer"] * 6


@pytest.mark.parametrize("exam", EXAMS, ids=lambda folder: folder.name)
def test_exam_metrics_match_the_raw_run(tmp_path, exam):
    shutil.copy(exam / "generation.json", tmp_path)
    assert exam_metrics.main(str(SEEDS), str(tmp_path)) == published(exam)


def test_missing_copied_and_repeated_variants_are_counted(tmp_path):
    seed = {"id": "A1", "content": "Tính $1+1$.", "options": [], "correct_key": "2"}

    def variant(version, text):
        candidate = {"question_text": text, "options": [], "correct_key": "2"} if text else None
        return {"version": version, "error_code": None if text else "VALIDATION_FAILED", "attempts": 1,
                "candidate": candidate, "checks": []}

    run = {"seed_id": "A1", "status": "partial_generated", "total_seconds": 5.0, "requests": 3,
           "variants": [variant(1, "Tính $1 + 1$."), variant(2, "Tính $1+1$."), variant(3, None)]}
    (tmp_path / "seeds.json").write_text(json.dumps([seed]), encoding="utf-8")
    (tmp_path / "generation.json").write_text(json.dumps({"model": "m", "versions": 3, "runs": [run]}), encoding="utf-8")
    metrics = exam_metrics.main(str(tmp_path / "seeds.json"), str(tmp_path))
    result = metrics["short_answer"]
    assert (result["requested"], result["generated"]) == (3, 2)
    assert (result["copy_of_source"], result["duplicate_in_source"], result["numbers_changed"]) == (2, 1, 0)
    assert metrics["failures"] == [{"item": "A1-v3", "type": "short_answer", "error": "VALIDATION_FAILED"}]
    assert metrics["complete_exams"] == 2


def test_survey_metrics_match_the_responses(tmp_path):
    assert survey_metrics.main(str(RESPONSES), str(tmp_path)) == published(SURVEY)


def test_blank_rating_is_not_zero():
    assert survey_metrics.rating(["4", "", "5"])["mean"] == 4.5
    with pytest.raises(ValueError):
        survey_metrics.rating(["6"])
