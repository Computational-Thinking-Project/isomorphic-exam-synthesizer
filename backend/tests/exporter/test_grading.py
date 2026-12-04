import json
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from snapshot_fixtures import OWNER_ID, SESSION_ID, golden_rows
from test_bank_snapshot import Client as BankClient
from test_bank_snapshot import link, session_row, snap_row
from test_snapshot_reader import Client

from app.api.dependencies import get_current_user, get_user_db
from app.core.config import settings
from app.main import app
from app.models.schemas import CurrentUser
from app.services.exporter.bundle_models import (
    ApprovedExportSnapshot,
    DisplayQuestion,
    DisplayVersion,
)
from app.services.grading import GradingBatch, grade_pages

EXAMPLE = Path(__file__).with_name("fixtures") / "grading-batch.json"
ENDPOINT = f"/api/sessions/{SESSION_ID}/grading"


@pytest.fixture
def snapshot():
    return ApprovedExportSnapshot(
        session_id=SESSION_ID,
        revision="revision",
        title="Đề thử chấm",
        status="approved",
        versions=[
            DisplayVersion(
                code=code,
                questions=[
                    DisplayQuestion(
                        id=uuid4(), question_no=number, content=f"Câu nguồn {source}",
                        options=("1", "2", "3", "4"), correct_key=key,
                        solution_md="Lời giải", status="approved",
                    )
                    for number, (source, key) in enumerate(zip(order, keys), 1)
                ],
            )
            for code, order, keys in [
                ("101", [1, 2, 3, 4], "ACDB"),
                ("102", [3, 1, 4, 2], "BDAC"),
            ]
        ],
    )


@pytest.fixture
def sample_batch():
    return {**json.loads(EXAMPLE.read_text(encoding="utf-8")), "revision": "revision"}


def test_scoring_and_correction_match_hand_graded_fixture(snapshot, sample_batch):
    def grade():
        return grade_pages(snapshot, GradingBatch.model_validate(sample_batch))

    result = grade()
    assert result.can_export
    assert [page.correct_count for page in result.pages] == [2, 0]

    second_answer = sample_batch["pages"][0]["answers"][1]
    for status in ("AMBIGUOUS", "INVALID"):
        second_answer.update(status=status)
        result = grade()
        assert not result.can_export
        assert result.pages[0].correct_count is None
        assert result.pages[0].issues[0].model_dump() == {
            "code": "UNRESOLVED_MARK", "question_no": 2,
        }
        assert result.pages[1].correct_count == 0

    second_answer.update(status="SINGLE_MARK", choice="D")
    assert grade().pages[0].correct_count == 3
    assert grade().can_export


def test_duplicate_student_ids_and_invalid_print_positions(snapshot, sample_batch):
    first, second = sample_batch["pages"]
    second["student_id"] = first["student_id"]
    second["answers"][0]["question_no"] = 2
    result = grade_pages(snapshot, GradingBatch.model_validate(sample_batch))
    assert not result.can_export
    assert [[issue.code for issue in page.issues] for page in result.pages] == [
        ["DUPLICATE_STUDENT_ID"],
        ["DUPLICATE_STUDENT_ID", "INVALID_QUESTION_NUMBERS"],
    ]

    second.update(student_id=None, exam_code="999")
    result = grade_pages(snapshot, GradingBatch.model_validate(sample_batch))
    assert [issue.code for issue in result.pages[1].issues] == [
        "INVALID_STUDENT_ID", "UNKNOWN_EXAM_CODE",
    ]


class GradingClient(Client):
    def rows(self, name):
        if name == "exam_bank_rounds":
            return self.data["bank_links"]
        return super().rows(name)


@pytest.fixture
async def grading_client(monkeypatch):
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", True)
    rows = golden_rows()
    rows["bank_links"] = [link(True)]
    db = GradingClient(rows)
    user = CurrentUser(id=OWNER_ID, email="teacher@example.test", access_token="test")
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: user)
    monkeypatch.setitem(app.dependency_overrides, get_user_db, lambda: db)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client, db, user


async def test_route_uses_actual_snapshot_reader_and_checks_revision(grading_client, sample_batch):
    client, _, _ = grading_client
    response = await client.get(ENDPOINT)
    assert response.status_code == 200
    metadata = response.json()
    assert metadata["versions"] == [
        {"code": "101", "question_count": 3}, {"code": "102", "question_count": 3},
    ]
    assert response.headers["Cache-Control"] == "no-store"
    stale = await client.post(ENDPOINT, json=sample_batch)
    assert stale.status_code == 409
    assert stale.json()["error_code"] == "ERR_GRADING_REVISION_CHANGED"

    sample_batch["revision"] = metadata["revision"]
    for page in sample_batch["pages"]:
        page["answers"].pop()
    response = await client.post(ENDPOINT, json=sample_batch)
    assert response.status_code == 200
    assert response.json()["can_export"]
    assert [page["correct_count"] for page in response.json()["pages"]] == [1, 0]
    retry = await client.post(ENDPOINT, json=sample_batch)
    assert response.json() == retry.json()


async def test_route_rejects_unauthorized_unapproved_and_missing_snapshots(grading_client, sample_batch):
    client, db, user = grading_client
    user.id = str(uuid4())
    assert (await client.get(ENDPOINT)).status_code == 403
    assert (await client.post(ENDPOINT, json=sample_batch)).status_code == 403
    assert set(db.calls) == {"exam_sessions"}
    user.id = OWNER_ID
    db.data["session"]["status"] = "reviewed"
    assert (await client.get(ENDPOINT)).json()["error_code"] == "ERR_INVALID_SESSION_STATE"
    db.data["session"]["status"] = "approved"
    db.data["answer_keys"] = []
    assert (await client.get(ENDPOINT)).status_code == 409


async def test_route_rejects_extra_fields_and_large_bodies(grading_client, sample_batch):
    client, db, _ = grading_client
    sample_batch["pages"][0]["correct_count"] = 4
    response = await client.post(ENDPOINT, json=sample_batch)
    assert response.status_code == 422
    assert response.json()["error_code"] == "ERR_GRADING_BATCH_INVALID"
    assert "001001" not in response.text
    assert (await client.post(ENDPOINT, content=b"x" * (256 * 1024 + 1))).status_code == 413
    assert db.calls == []


async def test_grading_rejects_missing_bank_link(grading_client, sample_batch):
    client, db, _ = grading_client
    db.data["bank_links"] = []
    for response in (await client.get(ENDPOINT), await client.post(ENDPOINT, json=sample_batch)):
        assert response.status_code == 409
        assert response.json()["error_code"] == "ERR_EXPORT_SNAPSHOT_INVALID"
    assert set(db.calls) == {"exam_sessions", "exam_bank_rounds"}


async def test_grading_uses_ext_approve_snapshot(grading_client, monkeypatch):
    client, _, _ = grading_client
    row = snap_row()
    db = BankClient({
        "exam_sessions": [session_row()],
        "exam_bank_rounds": [link(False)],
        "approved_exam_snapshots": [row],
    })
    monkeypatch.setitem(app.dependency_overrides, get_user_db, lambda: db)
    response = await client.get(ENDPOINT)
    assert response.status_code == 200
    assert response.json()["revision"] == row["snapshot_revision"]
    assert [version["code"] for version in response.json()["versions"]] == ["101", "102"]
    assert set(db.calls) == {"exam_sessions", "exam_bank_rounds", "approved_exam_snapshots"}
