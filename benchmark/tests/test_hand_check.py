"""Offline tests for hand_check.py, and a guard that the published results match the raw sheets."""

import json
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import hand_check  # noqa: E402

RUN = ROOT / "results" / "2026-12-31-hand-check"
INPUTS = ("generation.json", "answers.csv", "ratings.csv")


@pytest.fixture
def run(tmp_path):
    for name in INPUTS:
        shutil.copy(RUN / name, tmp_path / name)
    return tmp_path


def edit(path, old, new):
    text = path.read_text(encoding="utf-8")
    assert old in text
    path.write_text(text.replace(old, new, 1), encoding="utf-8")


def test_published_metrics_match_the_raw_sheets(run):
    assert hand_check.main(str(run)) == json.loads((RUN / "metrics.json").read_text(encoding="utf-8"))


def test_one_wrong_statement_fails_the_whole_question(run):
    edit(run / "answers.csv", "II.1b,T01,F,F", "II.1b,T01,T,F")
    metrics = hand_check.main(str(run))
    assert metrics["key_accuracy"]["true_false"]["grader_1"]["correct"] == 3
    assert metrics["key_accuracy"]["true_false"]["grader_2"]["correct"] == 4
    assert metrics["graders_same_answer"] == 21


def test_blank_answer_is_an_error(run):
    edit(run / "answers.csv", "I.1,S24,A,A", "I.1,S24,,A")
    with pytest.raises(ValueError, match="blank"):
        hand_check.main(str(run))


def test_unknown_level_is_an_error(run):
    edit(run / "ratings.csv", "I.1,1,PASS", "I.1,1,OK")
    with pytest.raises(ValueError, match="rating"):
        hand_check.main(str(run))


def test_kappa():
    assert hand_check.kappa(["a", "a", "b", "b"], ["a", "b", "b", "b"]) == 0.5
    assert hand_check.kappa(["a", "a"], ["a", "a"]) is None
    assert hand_check.kappa([], []) is None
