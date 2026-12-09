import json
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from snapshot_fixtures import OWNER_ID, SESSION_ID, golden_rows
from test_bank_snapshot import Client as BankClient
from test_bank_snapshot import link, payload, q, session_row, snap_row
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
        assert result.can_export
        assert result.pages[0].correct_count is None
        assert result.pages[0].issues[0].model_dump() == {
            "code": "UNRESOLVED_MARK", "question_no": 2,
        }
        assert result.pages[1].correct_count == 0

    second_answer.update(status="SINGLE_MARK", choice="D")
    assert grade().pages[0].correct_count == 3
    assert grade().can_export


def test_same_public_code_uses_only_the_selected_rounds_locked_answers(snapshot):
    first = snapshot.versions[0]
    changed = first.model_copy(update={"questions": tuple(
        question.model_copy(update={"correct_key": key})
        for question, key in zip(first.questions, "BDAC", strict=True)
    )})
    second = snapshot.model_copy(update={
        "session_id": uuid4(), "revision": "second", "versions": (changed, *snapshot.versions[1:]),
    })
    first_batch = GradingBatch.model_validate(ext_batch(snapshot.revision, "101", "ACDB"))
    second_batch = first_batch.model_copy(update={"revision": second.revision})
    assert grade_pages(snapshot, first_batch).pages[0].correct_count == 4
    assert grade_pages(second, second_batch).pages[0].correct_count == 0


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


@pytest.mark.parametrize("good", [100, 98, 0])
def test_omr_v2_batch_keeps_the_valid_subset(snapshot, sample_batch, good):
    sample = sample_batch["pages"][0]
    pages = [
        {
            **sample,
            "page": index,
            "student_id": f"{index:06d}" if index <= good else "12345",
        }
        for index in range(1, 101)
    ]
    batch = GradingBatch.model_validate({
        **sample_batch, "template_version": "ext03-omr-a4-v2", "pages": pages,
    })
    result = grade_pages(snapshot, batch)
    assert result.can_export == (good > 0)
    assert sum(page.correct_count is not None for page in result.pages) == good
    assert all(page.issues[0].code == "INVALID_STUDENT_ID" for page in result.pages[good:])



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


async def test_grading_exposes_no_omr_alias_and_rejects_legacy_or_out_of_range_codes(grading_client):
    client, db, _ = grading_client
    db.data["versions"][0]["version_code"] = "A01"
    db.data["versions"][1]["version_code"] = "007"

    response = await client.get(ENDPOINT)
    assert response.status_code == 200
    metadata = response.json()
    assert all("omr_code" not in version for version in metadata["versions"])

    for code in ("A01", "007"):
        graded = await client.post(ENDPOINT, json=ext_batch(metadata["revision"], code, "ABC"))
        assert graded.status_code == 200
        assert graded.json()["can_export"] is False
        assert graded.json()["pages"][0]["issues"] == [{"code": "UNKNOWN_EXAM_CODE", "question_no": None}]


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


class ExtGradingClient(BankClient):
    def table_rows(self, name):
        return self.tables.get(name, [])


@pytest.fixture
def ext_grading_client(grading_client, monkeypatch):
    client, _, user = grading_client
    db = ExtGradingClient({"exam_sessions": [], "exam_bank_rounds": [], "approved_exam_snapshots": [], "exam_versions": []})
    rounds = []
    for first_code, order, keys in [
        (101, (3, 1, 2), ("CAD", "ADB", "BCB", "DCA")),
        (105, (2, 3, 1), ("BDC", "CAB", "ADC", "BDA")),
    ]:
        session_id = str(uuid4())
        revision = f"sha256:{first_code:064x}"
        codes = tuple(str(code) for code in range(first_code, first_code + 4))
        approved = payload(codes=codes, session_id=session_id)
        for index, (version, answer_key) in enumerate(zip(approved["versions"], keys, strict=True), 1):
            version_id = str(uuid4())
            db.tables["exam_versions"].append({
                "id": version_id, "session_id": session_id, "version_index": index,
                "version_code": str(100 + index),
            })
            questions = []
            for source_number, key in zip(order, answer_key, strict=True):
                question = q(index, source_number, key=key)
                question["version_question_id"] = str(uuid4())
                # The correct option is first in the canonical order, then moved for print.
                options = question["options"]
                printed_index = "ABCD".index(key)
                options[0], options[printed_index] = options[printed_index], options[0]
                questions.append(question)
            version.update(version_id=version_id, questions=questions)
        session = session_row(id=session_id)
        row = snap_row(approved, session_id=session_id, snapshot_revision=revision)
        db.tables["exam_sessions"].append(session)
        db.tables["exam_bank_rounds"].append(link(False, session_id=session_id))
        db.tables["approved_exam_snapshots"].append(row)
        rounds.append((f"/api/sessions/{session_id}/grading", revision, codes))
    monkeypatch.setitem(app.dependency_overrides, get_user_db, lambda: db)
    return client, db, user, rounds


def ext_batch(revision, code, choices):
    return {"revision": revision, "template_version": "ext03-omr-a4-v2", "pages": [{
        "page": 1,
        "student_id": "001001",
        "exam_code": code,
        "answers": [
            {"question_no": position, "status": "SINGLE_MARK", "choice": choice}
            for position, choice in enumerate(choices, 1)
        ],
    }]}


async def test_ext_grading_uses_each_rounds_public_codes_and_printed_answer_key(ext_grading_client):
    client, db, _, rounds = ext_grading_client
    for (endpoint, revision, codes), choices, correct in zip(rounds, ("CAD", "BDA"), (3, 2), strict=True):
        metadata = await client.get(endpoint)
        assert metadata.status_code == 200
        assert metadata.json()["revision"] == revision
        assert metadata.json()["versions"] == [{"code": code, "question_count": 3} for code in codes]
        response = await client.post(endpoint, json=ext_batch(revision, codes[0], choices))
        assert response.status_code == 200
        assert response.headers["Cache-Control"] == "no-store"
        assert response.json() == {"revision": revision, "can_export": True, "pages": [
            {"page": 1, "correct_count": correct, "issues": []},
        ]}

    _, first_revision, first_codes = rounds[0]
    second_endpoint, second_revision, second_codes = rounds[1]
    wrong_round = await client.post(second_endpoint, json=ext_batch(second_revision, first_codes[0], "CAD"))
    assert wrong_round.status_code == 200
    assert wrong_round.json() == {"revision": second_revision, "can_export": False, "pages": [
        {"page": 1, "correct_count": None, "issues": [{"code": "UNKNOWN_EXAM_CODE", "question_no": None}]},
    ]}
    stale = await client.post(second_endpoint, json=ext_batch(first_revision, second_codes[0], "BDC"))
    assert stale.status_code == 409
    assert stale.json()["error_code"] == "ERR_GRADING_REVISION_CHANGED"
    assert set(db.calls) == {"exam_sessions", "exam_bank_rounds", "approved_exam_snapshots"}


async def test_ext_grading_rejects_foreign_unapproved_and_missing_snapshots(ext_grading_client):
    client, db, user, (_, second_round) = ext_grading_client
    endpoint, revision, codes = second_round
    batch = ext_batch(revision, codes[0], "BDC")

    user.id = str(uuid4())
    for response in (await client.get(endpoint), await client.post(endpoint, json=batch)):
        assert response.status_code == 403
        assert response.json()["error_code"] == "ERR_UNAUTHORIZED"
    assert set(db.calls) == {"exam_sessions"}

    db.calls.clear()
    user.id = OWNER_ID
    session = db.tables["exam_sessions"][1]
    session["status"] = "reviewed"
    for response in (await client.get(endpoint), await client.post(endpoint, json=batch)):
        assert response.status_code == 409
        assert response.json()["error_code"] == "ERR_INVALID_SESSION_STATE"
    assert set(db.calls) == {"exam_sessions"}

    db.calls.clear()
    session["status"] = "approved"
    db.tables["approved_exam_snapshots"].pop()
    for response in (await client.get(endpoint), await client.post(endpoint, json=batch)):
        assert response.status_code == 409
        assert response.json()["error_code"] == "ERR_EXPORT_SNAPSHOT_INVALID"
    assert set(db.calls) == {"exam_sessions", "exam_bank_rounds", "approved_exam_snapshots"}
