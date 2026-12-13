"""Offline tests for metrics.py; no Gemini or LLM calls.

    python -m pytest benchmark/tests -q
"""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import metrics  # noqa: E402


def candidate(question: str, key: str = "A") -> dict:
    return {
        "question_text": question,
        "options": ["$1$", "$2$", "$3$", "$4$"],
        "correct_key": key,
    }


def variant(version: int, question: str, key: str = "A") -> dict:
    checks = [{"name": name, "passed": True} for name in metrics.STRUCTURAL]
    return {"version": version, "candidate": candidate(question, key), "checks": checks, "attempts": 1}


@pytest.fixture
def run(tmp_path):
    seeds = [
        {"id": "S1", "content": "Tính $1+1$.", "options": ["$1$", "$2$", "$3$", "$4$"], "correct_key": "B"},
        {"id": "S2", "content": "Tính $2+2$.", "options": ["$2$", "$3$", "$4$", "$5$"], "correct_key": "C"},
    ]
    generation = {
        "model": "test-model",
        "versions": 3,
        "runs": [
            {
                "seed_id": "S1", "topic": "số", "status": "generated", "total_seconds": 10.0, "requests": 4,
                "variants": [
                    variant(1, "Tính $3+1$."),
                    variant(2, "Tính $5+1$."),
                    variant(3, "Tính $7+1$."),
                ],
            },
            # A seed that produced nothing still made the user wait.
            {"seed_id": "S2", "topic": "số", "status": "failed", "total_seconds": 70.0, "requests": 8, "variants": []},
        ],
    }
    solver = [
        {"item": "S1-v1", "choice": "A"},
        {"item": "S1-v2", "choice": None},
        {"item": "S1-v3", "choice": "AB"},
        {"item": "S1", "choice": "B"},
        {"item": "S2", "choice": None},
    ]
    paths = {}
    for name, data in {"seeds": seeds, "gen": generation, "solver": solver}.items():
        paths[name] = tmp_path / f"{name}.json"
        paths[name].write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    out = tmp_path / "out"
    metrics.main(paths["seeds"], paths["gen"], paths["solver"], out)
    return json.loads((out / "metrics.json").read_text(encoding="utf-8")), out


@pytest.mark.parametrize(
    ("value", "expected"),
    [("A", "A"), ("D", "D"), (None, None), ("AB", None), ("", None), ("a", None), (1, None)],
)
def test_choice_accepts_exactly_one_letter(value, expected):
    assert metrics.choice(value) == expected


def test_null_or_invalid_solver_answer_counts_as_unanswered(run):
    result, out = run
    assert result["solver_exact_match_%"] == pytest.approx(33.3)
    assert result["solver_coverage_%"] == pytest.approx(33.3)
    assert result["control_seed_solved"] == 1
    assert result["control_seed_exact_match_%"] == 50.0
    rows = (out / "items.csv").read_text(encoding="utf-8").splitlines()
    assert rows[2].split(",")[3:5] == ["", "0"]
    assert rows[3].split(",")[3:5] == ["", "0"]


def test_latency_reports_all_seeds_and_successful_seeds_separately(run):
    result, _ = run
    assert result["latency_per_seed_all_n"] == 2
    assert result["latency_per_seed_all_p95_s"] == 67.0
    assert result["latency_per_seed_success_n"] == 1
    assert result["latency_per_seed_success_p95_s"] == 10.0


def test_generation_and_topic_rates(run):
    result, _ = run
    assert result["variants_requested"] == 6
    assert result["generation_success_rate_%"] == 50.0
    assert result["first_attempt_rate_%"] == 100.0
    assert result["structural_validity_%"] == 100.0
    assert result["numbers_changed_%"] == 100.0
    assert result["copy_of_seed_%"] == 0.0
    assert result["by_topic"]["số"]["generation_success_rate_%"] == 50.0


def test_unclear_metrics_are_not_reported(run):
    result, _ = run
    for name in result:
        assert "judge" not in name and "bleu" not in name.lower() and "distinct" not in name
