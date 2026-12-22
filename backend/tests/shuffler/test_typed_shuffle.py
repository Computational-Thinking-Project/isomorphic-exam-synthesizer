"""Questions stay in their part and only single-choice options move."""

from uuid import NAMESPACE_OID, uuid4, uuid5

import pytest

from app.services.finalize.shuffle_input import prepare_shuffle
from app.services.shuffler.service import shuffle_exam_version


def uid(name):
    return str(uuid5(NAMESPACE_OID, name))


KEYS = ["A", "B", "C", "TTFF", "FTTF", "-1,5", "20"]


def questions():
    return [
        {
            "canonical_question_no": number, "content": f"Câu {number}",
            "canonical_options": [] if key[-1].isdigit() else [f"{number}{c}" for c in "abcd"],
            "canonical_correct_key": key, "canonical_solution_md": f"Đáp án: {key}",
        }
        for number, key in enumerate(KEYS, 1)
    ]


def test_parts_keep_their_place_and_statements_keep_their_order():
    orders = set()
    for version in range(1, 9):
        result = shuffle_exam_version("session", version, questions(), {"shuffle_questions": True, "shuffle_options": True})
        order = [q.canonical_question_no for q in result.questions]
        orders.add(tuple(order))
        assert [set(order[:3]), set(order[3:5]), set(order[5:])] == [{1, 2, 3}, {4, 5}, {6, 7}]
        for q in result.questions[3:]:
            assert q.options == q.canonical_options
            assert q.display_correct_key == KEYS[q.canonical_question_no - 1]
            assert q.permutation_map == ({c: c for c in "ABCD"} if q.options else {})
            assert q.solution_md == q.canonical_solution_md
    assert len(orders) > 1


@pytest.mark.parametrize("shuffled", [True, False])
def test_shuffle_input_accepts_all_three_types(shuffled):
    versions = [{"id": uid(code), "version_code": code} for code in ("101", "102")]
    sources = [{"id": uid(f"s{q['canonical_question_no']}"), "question_no": q["canonical_question_no"]} for q in questions()]
    rows = [
        {**q, "id": str(uuid4()), "version_id": v["id"], "is_current": True,
         "status": "approved", "source_question_id": uid(f"s{q['canonical_question_no']}")}
        for v in versions for q in questions()
    ]
    config = {"n_versions": 2, "ordering_preferences": {"shuffle_questions": shuffled, "shuffle_options": shuffled}}
    results = prepare_shuffle(uid("session"), config, versions, sources, rows)
    assert [len(r.questions) for r in results] == [7, 7]


@pytest.mark.parametrize("key", ["TTF", "1/3", "12345", "X"])
def test_bad_keys_are_rejected(key):
    bad = questions()[:1]
    bad[0]["canonical_correct_key"] = key
    with pytest.raises(ValueError, match="canonical_correct_key"):
        shuffle_exam_version("session", 1, bad)
