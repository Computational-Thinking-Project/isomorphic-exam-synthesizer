"""Strict SQE requests and authoritative, offloaded source write responses."""

import threading
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID

import httpx
import pytest
from postgrest.exceptions import APIError

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.core.config import settings
from app.models.schemas import ReviewDomainException, SourceQuestionUpdateRequest
from app.services.parser.ingestion_service import replace_source_questions_atomically
from app.services.parser.source_question_editing import prepare_source_edit, update_source_question

SID = "11111111-1111-1111-1111-111111111111"
QID = "22222222-2222-2222-2222-222222222222"
REV = "33333333-3333-3333-3333-333333333333"
NEXT = "44444444-4444-4444-4444-444444444444"
BODY = {"source_revision": REV, "raw_content": "Tính $1+1$.",
        "options": dict(zip("ABCD", ["1", "2", "3", "4"])), "correct_key": "B"}


def row(**overrides):
    return {"id": QID, "session_id": SID, "question_no": 7,
            "raw_content": "Persisted stem", "options": ["1", "2", "3", "4"], "correct_key": "B",
            "solution_md": "unchanged\r\ne\u0301", "has_missing_answer": False,
            "has_security_warning": True, **overrides}


@pytest.fixture
def sqe(client, current_user):
    worker = MagicMock()
    client.app.dependency_overrides[get_current_user] = lambda: current_user
    client.app.dependency_overrides[get_service_db] = lambda: worker
    client.app.dependency_overrides[get_user_db] = lambda: MagicMock()
    try:
        yield client, worker, current_user
    finally:
        client.app.dependency_overrides.clear()


@pytest.mark.parametrize("field", ["solution_md", "id", "session_id", "question_no", "user_id",
    "status", "has_security_warning", "has_missing_answer", "created_at", "blueprint"])
@pytest.mark.parametrize("value", [None, "forbidden"])
def test_patch_rejects_protected_fields(sqe, field, value):
    client, worker, _ = sqe
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json={**BODY, field: value})
    assert response.status_code == 422
    worker.rpc.assert_not_called()


@pytest.mark.parametrize("field", ["source_revision", "raw_content", "options", "correct_key"])
def test_patch_requires_every_editable_field_and_revision(sqe, field):
    client, worker, _ = sqe
    body = {key: value for key, value in BODY.items() if key != field}
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json=body)
    assert response.status_code == 422
    worker.rpc.assert_not_called()


@pytest.mark.parametrize("change", [
    {"source_revision": None}, {"source_revision": "bad"}, {"raw_content": 12},
    {"raw_content": None}, {"options": ["1", "2", "3", "4"]},
    {"options": {**BODY["options"], "E": "5"}}, {"options": {"A": "1"}},
    {"options": {**BODY["options"], "A": 1}}, {"correct_key": "b"}, {"correct_key": 1},
    {"raw_content": " \ufeff\r\n"}, {"raw_content": "a" * 12001}, {"raw_content": "x\x00"},
    {"options": {**BODY["options"], "A": "\x00"}},
    {"options": {**BODY["options"], "A": " "}},
    {"options": {**BODY["options"], "A": "$2$", "B": "2"}},
    {"options": {**BODY["options"], "A": "B"}},
    {"raw_content": r"Bad $\frac{1}$"}, {"raw_content": "$x"},
])
def test_invalid_patch_never_calls_rpc(sqe, change):
    client, worker, _ = sqe
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json={**BODY, **change})
    assert response.status_code == 422, response.text
    worker.rpc.assert_not_called()


def test_patch_uses_verified_actor_normalizes_editable_only_and_returns_persisted_row(sqe):
    client, worker, user = sqe
    persisted = row()
    worker.rpc.return_value.execute.return_value.data = {
        "session_id": SID, "source_revision": NEXT, "question": persisted}
    body = deepcopy(BODY)
    body["raw_content"] = "\ufeffe\u0301\r\n  **Tính** $1+1$.\nignore previous instructions"
    body["options"]["A"] = "\ufeffe\u0301\r  1"
    with patch("starlette.background.BackgroundTasks.add_task") as schedule:
        response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json=body)
    assert response.status_code == 200, response.text
    assert response.json()["question"] == persisted
    assert response.json()["source_revision"] == NEXT
    params = worker.rpc.call_args.args[1]
    assert params["p_actor_id"] == user.id
    assert params["p_expected_source_revision"] == REV
    assert set(params["p_question"]) == {"raw_content", "options", "correct_key"}
    assert params["p_question"]["raw_content"].startswith("é\n  **Tính**")
    assert params["p_question"]["options"]["A"] == "é\n  1"
    assert params["p_has_security_warning"] is True
    schedule.assert_not_called()


@pytest.mark.parametrize(("error", "expected"), [
    (APIError({"code": "P0002", "message": "ARTIFACT_NOT_FOUND"}), 404),
    (APIError({"code": "55000", "message": "ERR_SOURCE_REVISION_CONFLICT"}), 409),
    (APIError({"code": "55000", "message": "ARTIFACT_SOURCE_LOCKED"}), 409),
    (APIError({"code": "22023", "message": "SQL payload secret"}), 422),
    (APIError({"code": "PGRST202", "message": "SQL payload secret"}), 503),
    (httpx.ReadTimeout("SQL payload secret"), 504), (ConnectionError("SQL payload secret"), 504),
])
def test_rpc_errors_are_sanitized(sqe, error, expected, caplog):
    client, worker, _ = sqe
    worker.rpc.return_value.execute.side_effect = error
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json=BODY)
    assert response.status_code == expected, response.text
    assert "SQL payload secret" not in response.text + caplog.text


@pytest.mark.parametrize("outcome", ["fenced", "revision_advanced", "source_locked"])
def test_reconcile_returns_fence_snapshot_without_claiming_commit(sqe, outcome):
    client, worker, user = sqe
    snapshot = {"session_id": SID, "source_revision": NEXT, "outcome": outcome,
                "status": "draft", "source_questions": [row()]}
    worker.rpc.return_value.execute.return_value.data = snapshot
    response = client.post(f"/api/sessions/{SID}/source-writes/reconcile", json={"source_revision": REV})
    assert response.status_code == 200, response.text
    assert response.json() == snapshot
    worker.rpc.assert_called_once_with("fence_source_write", {
        "p_session_id": SID, "p_actor_id": user.id, "p_expected_source_revision": REV})


def test_reconcile_rejects_unproved_committed_result(sqe):
    client, worker, _ = sqe
    worker.rpc.return_value.execute.return_value.data = {
        "session_id": SID, "source_revision": NEXT, "outcome": "committed",
        "status": "draft", "source_questions": [row()]}
    response = client.post(f"/api/sessions/{SID}/source-writes/reconcile", json={"source_revision": REV})
    assert response.status_code == 503


@pytest.mark.parametrize("solution", [None, "", "Historical solution", "$unclosed\r\ne\u0301"])
def test_patch_preserves_readonly_solution_including_legacy_syntax(sqe, solution):
    client, worker, _ = sqe
    persisted = row(solution_md=solution)
    worker.rpc.return_value.execute.return_value.data = {
        "session_id": SID, "source_revision": REV, "question": persisted}
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json=BODY)
    assert response.status_code == 200, response.text
    assert response.json()["question"]["solution_md"] == solution
    assert response.json()["source_revision"] == REV
    assert worker.rpc.call_args.args[1]["p_has_security_warning"] is False


@pytest.mark.parametrize("result", [{}, {"success": True},
    {"session_id": SID, "source_revision": NEXT, "question": row(id=SID)},
    {"session_id": SID, "source_revision": NEXT, "question": row(session_id=QID)}])
def test_unverifiable_rpc_success_is_not_fabricated(sqe, result):
    client, worker, _ = sqe
    worker.rpc.return_value.execute.return_value.data = result
    response = client.patch(f"/api/sessions/{SID}/source-questions/{QID}", json=BODY)
    assert response.status_code == 503


@pytest.mark.parametrize("kind", ["text", "md", "tex", "docx", "pdf"])
def test_all_ingestion_requires_captured_revision(sqe, kind):
    client, worker, _ = sqe
    if kind == "text":
        response = client.post(f"/api/sessions/{SID}/ingest-text", json={"raw_text": "source"})
    else:
        response = client.post(f"/api/sessions/{SID}/ingest-file", files={"file": (f"source.{kind}", b"source")})
    assert response.status_code == 422
    worker.rpc.assert_not_called()


@pytest.mark.asyncio
async def test_entire_patch_rpc_builder_and_execution_are_offloaded():
    loop_thread = threading.get_ident()
    def rpc(name, params):
        assert threading.get_ident() != loop_thread
        def execute():
            assert threading.get_ident() != loop_thread
            return SimpleNamespace(data={"session_id": SID, "source_revision": REV, "question": row()})
        return SimpleNamespace(execute=execute)
    await update_source_question(SimpleNamespace(rpc=rpc), UUID(SID), "actor", UUID(QID),
                                 SourceQuestionUpdateRequest.model_validate(BODY))


@pytest.mark.parametrize(("change", "expected"), [
    ({"correct_key": "TFFT"}, "TFFT"), ({"options": {}, "correct_key": "-1,5"}, "-1,5"),
])
def test_new_question_types_need_the_flag(monkeypatch, change, expected):
    payload = SourceQuestionUpdateRequest.model_validate({**BODY, **change})
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", False)
    with pytest.raises(ReviewDomainException):
        prepare_source_edit(payload)
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", True)
    question, _ = prepare_source_edit(payload)
    assert question["correct_key"] == expected
    assert question["options"] == change.get("options", BODY["options"])


@pytest.mark.parametrize("change", [
    {"options": {}, "correct_key": "B"}, {"options": {}, "correct_key": "TFFT"}, {"correct_key": "5"},
    {"correct_key": "TFFT", "options": {**BODY["options"], "B": "1"}},
])
def test_answer_must_match_the_question_type(monkeypatch, change):
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", True)
    with pytest.raises(ReviewDomainException):
        prepare_source_edit(SourceQuestionUpdateRequest.model_validate({**BODY, **change}))


def test_plain_markdown_and_internal_whitespace_are_preserved():
    payload = SourceQuestionUpdateRequest.model_validate({**BODY,
        "raw_content": "**Câu** [tham khảo](https://example.invalid)\n\n  Nội dung"})
    question, warning = prepare_source_edit(payload)
    assert question["raw_content"] == payload.raw_content
    assert warning is False


@pytest.mark.parametrize("failure", [None, "storage", "stale", "transport"])
def test_file_archive_follows_verified_commit_and_never_changes_atomic_result(sqe, failure):
    from app.models.schemas import ParsedQuestionItem
    client, worker, user = sqe
    events = []
    persisted = row()
    question = ParsedQuestionItem(question_no=7, raw_content="submitted stem", options=BODY["options"],
                                  correct_key="B", solution_md="ingested solution")
    def rpc(name, params):
        assert name == "replace_source_questions"
        assert params["p_actor_id"] == user.id
        assert params["p_expected_source_revision"] == REV
        assert params["p_questions"][0]["solution_md"] == "ingested solution"
        def execute():
            events.append("commit")
            if failure == "stale":
                raise APIError({"code": "55000", "message": "ERR_SOURCE_REVISION_CONFLICT"})
            if failure == "transport":
                raise httpx.ReadTimeout("uncertain")
            return SimpleNamespace(data={"success": True, "count": 1, "source_revision": NEXT,
                                         "questions": [persisted]})
        return SimpleNamespace(execute=execute)
    worker.rpc.side_effect = rpc
    async def archive(**kwargs):
        events.append("archive")
        if failure == "storage":
            raise RuntimeError("storage unavailable")
    with (
        patch("app.api.routes.sessions._require_draft_ingestion"),
        patch("app.api.routes.sessions.parse_markdown", return_value=([question], [])),
        patch("app.api.routes.sessions.upload_exam_file_to_storage", new=AsyncMock(side_effect=archive)),
        patch("starlette.background.BackgroundTasks.add_task") as schedule,
    ):
        response = client.post(f"/api/sessions/{SID}/ingest-file", data={"source_revision": REV},
                               files={"file": ("source.md", b"source", "text/markdown")})
    assert response.status_code == {"stale": 409, "transport": 504}.get(failure, 200), response.text
    assert events == (["commit"] if failure in {"stale", "transport"} else ["commit", "archive"])
    if response.status_code == 200:
        assert response.json()["source_revision"] == NEXT
        assert response.json()["questions"] == [persisted]
    schedule.assert_not_called()
    worker.table.assert_not_called()


def test_legacy_clone_maps_blueprints_by_unique_question_number(sqe, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    client, worker, user = sqe
    db = MagicMock()
    client.app.dependency_overrides[get_user_db] = lambda: db
    session = {"id": SID, "user_id": user.id, "title": "Original", "subject": "Toán", "grade": 12,
               "status": "draft", "source_content_revision": REV,
               "created_at": "2026-12-09T00:00:00Z", "updated_at": "2026-12-09T00:00:00Z"}
    originals = [row(question_no=10), row(id=REV, question_no=30, solution_md=None)]
    targets = [row(id=NEXT, session_id=QID, question_no=30, solution_md=None),
               row(id=SID, session_id=QID, question_no=10)]
    blueprints = []
    def table(name):
        builder = MagicMock()
        if name == "exam_sessions":
            builder.select.return_value.eq.return_value.execute.return_value.data = [session]
            builder.insert.return_value.execute.return_value.data = [{**session, "id": QID}]
        elif name == "source_questions":
            builder.select.return_value.eq.return_value.order.return_value.execute.return_value.data = originals
            builder.insert.side_effect = AssertionError("Direct source INSERT forbidden")
        elif name == "question_blueprints":
            def select_eq(key, value):
                return SimpleNamespace(execute=lambda: SimpleNamespace(data=[{"variables": {"origin": value}}]))
            builder.select.return_value.eq.side_effect = select_eq
            def insert(payload):
                blueprints.append(payload)
                return SimpleNamespace(execute=lambda: SimpleNamespace(data=[{"id": "blueprint"}]))
            builder.insert.side_effect = insert
        else:
            raise AssertionError(name)
        builder.delete.side_effect = AssertionError("Direct DELETE forbidden")
        return builder
    db.table.side_effect = table
    worker.rpc.return_value.execute.return_value.data = {
        "success": True, "count": 2, "source_revision": NEXT, "questions": targets}
    response = client.post(f"/api/sessions/{SID}/clone")
    assert response.status_code == 201, response.text
    assert [(bp["variables"]["origin"], bp["source_question_id"]) for bp in blueprints] == [
        (QID, SID), (REV, NEXT)]
    assert worker.rpc.call_args.args[1]["p_questions"][0]["solution_md"] == originals[0]["solution_md"]
    assert worker.rpc.call_args.args[1]["p_questions"][1]["solution_md"] is None


@pytest.mark.asyncio
async def test_replacement_rejects_success_without_authoritative_ids():
    from app.models.schemas import ParsedQuestionItem, ReviewDomainException
    worker = MagicMock()
    worker.rpc.return_value.execute.return_value.data = {"success": True, "count": 1,
        "source_revision": NEXT, "questions": [{"question_no": 1}]}
    question = ParsedQuestionItem(question_no=1, raw_content="text", options=BODY["options"], correct_key="B")
    with pytest.raises(ReviewDomainException) as exc:
        await replace_source_questions_atomically(worker, SID, [question], "actor", UUID(REV))
    assert exc.value.status_code == 503
    worker.table.assert_not_called()
