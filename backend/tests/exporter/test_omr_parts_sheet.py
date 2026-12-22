"""Geometry of the three-part answer sheet (template v3) and its scoring."""

import itertools
import json
import math
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError
from test_question_types_export import snapshot

from app.api.dependencies import get_current_user, get_user_db
from app.api.routes import grading as grading_route
from app.main import app
from app.models.schemas import CurrentUser
from app.services.exporter.omr_parts_sheet import (
    BUBBLE_RADIUS_MM,
    OMR_PARTS_TEMPLATE_VERSION,
    PART_CAPACITY,
    answer_bubbles,
    fits_sheet,
    omr_parts_template,
    render_omr_parts_document,
)
from app.services.exporter.private_service import _validate_omr_snapshot
from app.services.grading import (
    MAX_POINTS,
    GradingBatch,
    RecognizedAnswer,
    grade_pages,
    multi_part_counts,
)

STANDARD = {"single_choice": 12, "true_false": 4, "short_answer": 6}
FRONTEND = Path(__file__).parents[3] / "frontend/src/features/grading/omrTemplate.v3.json"


def centers(template):
    digits = [b["center_mm"] for f in ("student_id", "exam_code") for c in template[f]["columns"] for b in c]
    return digits + [list(center) for a in template["answers"] for _, center in answer_bubbles(a)]


@pytest.mark.skipif(not FRONTEND.parent.is_dir(), reason="frontend sources are not in this image")
def test_web_reader_uses_the_generated_template():
    assert json.loads(FRONTEND.read_text(encoding="utf-8")) == omr_parts_template(PART_CAPACITY)


def test_bubbles_leave_room_for_the_reader():
    points = centers(omr_parts_template(PART_CAPACITY))
    # The reader checks for white paper out to 1.45 radii around each bubble.
    assert min(math.dist(a, b) for a, b in itertools.combinations(points, 2)) >= 2.45 * BUBBLE_RADIUS_MM
    for x, y in points:
        assert 24 < x < 186 and 40 < y < 279 - BUBBLE_RADIUS_MM


def test_standard_exam_has_the_official_character_columns():
    template = omr_parts_template(STANDARD)
    assert [a["question_no"] for a in template["answers"]] == list(range(1, 23))
    columns = template["answers"][-1]["columns"]
    assert ["".join(b["value"] for b in column) for column in columns] == [
        "-0123456789", ",0123456789", ",0123456789", "0123456789"]


@pytest.mark.parametrize("counts,ok", [
    (STANDARD, True), ({**STANDARD, "single_choice": 0}, True), ({**STANDARD, "true_false": 9}, False),
    ({**STANDARD, "short_answer": 7}, False), (dict.fromkeys(STANDARD, 0), False),
])
def test_capacity(counts, ok):
    assert fits_sheet(counts) is ok


def test_document_is_one_sheet():
    source = render_omr_parts_document(title="Đề #1", counts=STANDARD, fills={"answers": {13: "TF-T", 17: "-1,5"}})
    assert source.count("#page(") == 1 and OMR_PARTS_TEMPLATE_VERSION in source and "12 / 4 / 6" in source
    assert "Đề \\#1" in source


def test_export_accepts_three_parts_within_capacity():
    _validate_omr_snapshot(snapshot())


def read(number, **answer):
    return {"question_no": number, "status": "SINGLE_MARK" if answer else "BLANK", **answer}


def grade(*answers, version=OMR_PARTS_TEMPLATE_VERSION, student_id="000123"):
    batch = GradingBatch.model_validate({
        "revision": "r", "template_version": version,
        "pages": [{"page": 1, "student_id": student_id, "exam_code": "101", "answers": list(answers)}],
    })
    return grade_pages(snapshot(), batch).pages[0]


# Keys: B, D | TTFT | -1,5 and 8
FULL = [read(1, choice="B"), read(2, choice="D"), read(3, statements="TTFT"),
        read(4, value="-1,5"), read(5, value="8")]


def test_full_marks_and_response_shape():
    result = grade(*FULL)
    assert result.model_dump() == {
        "page": 1, "correct_count": 5, "issues": [], "part_scores": [0.5, 1.0, 1.0],
        "score": 2.5, "max_score": 2.5,
    }


@pytest.mark.parametrize("statements,earned", [
    ("TTFT", 1), ("TTFF", 0.5), ("TTT-", 0.25), ("T*T-", 0.1), ("FFTF", 0), ("TTF-", 0.5),
])
def test_true_false_points_follow_the_number_of_correct_statements(statements, earned):
    result = grade(*FULL[:2], read(3, statements=statements), *FULL[3:])
    assert result.part_scores == [0.5, earned, 1.0]
    assert result.correct_count == (5 if earned == 1 else 4)


@pytest.mark.parametrize("value,earned", [("8", 1), ("8,0", 1), ("08", 1), ("-8", 0.5), ("80", 0.5)])
def test_short_answers_compare_as_numbers(value, earned):
    assert grade(*FULL[:4], read(5, value=value)).part_scores[2] == earned


def test_blank_and_double_marks_score_zero_but_unclear_marks_need_the_teacher():
    assert grade(*FULL[:4], read(5)).score == 2.0
    assert grade(*FULL[:4], {"question_no": 5, "status": "MULTIPLE_MARKS"}).score == 2.0
    unclear = grade(*FULL[:4], {"question_no": 5, "status": "INVALID"})
    assert unclear.score is None and [i.question_no for i in unclear.issues] == [5]
    assert "score" not in unclear.model_dump()


def test_an_answer_from_another_sheet_is_not_scored():
    result = grade(*FULL[:2], read(3, choice="A"), *FULL[3:])
    assert [i.code for i in result.issues] == ["INVALID_QUESTION_NUMBERS"]
    assert [i.code for i in grade(*FULL, student_id="123").issues] == ["INVALID_STUDENT_ID"]


@pytest.mark.parametrize("answer", [
    {"status": "SINGLE_MARK"}, {"status": "BLANK", "value": "1"}, {"status": "SINGLE_MARK", "value": "1,"},
    {"status": "SINGLE_MARK", "value": ",5"}, {"status": "SINGLE_MARK", "statements": "TTX-"},
    {"status": "SINGLE_MARK", "statements": "TTFT", "choice": "A"},
])
def test_malformed_answers_are_rejected(answer):
    with pytest.raises(ValidationError):
        RecognizedAnswer.model_validate({"question_no": 1, **answer})


def test_standard_exam_is_worth_ten_points():
    assert sum(MAX_POINTS[kind] * count for kind, count in STANDARD.items()) == 10
    counts = multi_part_counts(snapshot().versions[0])
    assert counts and counts.model_dump() == {"single_choice": 2, "true_false": 1, "short_answer": 2}


@pytest.mark.asyncio
async def test_api_returns_the_parts_the_reader_needs(monkeypatch):
    monkeypatch.setattr(grading_route, "load_grading_snapshot", lambda *_: snapshot())
    monkeypatch.setitem(app.dependency_overrides, get_user_db, lambda: None)
    monkeypatch.setitem(
        app.dependency_overrides, get_current_user,
        lambda: CurrentUser(id="00000000-0000-0000-0000-000000000001", email="gv@example.com", access_token="t"),
    )
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as client:
        response = await client.get("/api/sessions/s/grading")
    assert response.json()["versions"][0] == {
        "code": "101", "question_count": 5,
        "parts": {"single_choice": 2, "true_false": 1, "short_answer": 2},
    }
