from unittest.mock import MagicMock, patch

import pytest
from postgrest.exceptions import APIError

from app.core.config import settings
from app.models.exam_metadata import ExamMetadata

UUID = "5fb3e255-605b-4630-8c70-e5280fc22621"
HEADERS = {"Authorization": "Bearer fixture-token"}


@pytest.fixture
def owner_db(monkeypatch, mock_user_response):
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", True)
    auth = MagicMock()
    auth.auth.get_user.return_value = mock_user_response
    db = MagicMock()
    with (
        patch("app.api.dependencies.get_supabase_client", return_value=auth),
        patch("app.api.dependencies.get_authenticated_client", return_value=db),
    ):
        yield db


def test_bank_typed_filters_reach_database(client, owner_db):
    owner_db.rpc.return_value.execute.return_value.data = {
        "total": 0,
        "items": [],
        "page": 2,
        "page_size": 20,
    }
    response = client.get(
        "/api/exam-bank",
        headers=HEADERS,
        params=[("grade", "12"), ("tags", "one"), ("tags", "two"), ("page", "2")],
    )
    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "private, no-store"
    owner_db.rpc.assert_called_once_with(
        "ext04_bank_list",
        {"p_filters": {"grade": 12, "tags": ["one", "two"], "page": 2, "page_size": 20}},
    )


def test_bank_rename_is_patch_only_and_owner_not_found_maps_to_404(client, owner_db):
    owner_db.rpc.return_value.execute.side_effect = APIError({"message": "ERR_BANK_ITEM_NOT_FOUND"})
    response = client.patch(
        f"/api/exam-bank/{UUID}", headers=HEADERS, json={"display_name": " Test "}
    )
    assert response.status_code == 404
    assert response.json()["error_code"] == "ERR_BANK_ITEM_NOT_FOUND"
    owner_db.rpc.assert_called_once_with(
        "ext04_bank_patch",
        {"p_bank_item_id": UUID, "p_patch": {"display_name": "Test"}},
    )


def test_draft_patch_keeps_explicit_null_and_allows_reading_updated_title(client, owner_db):
    owner_db.rpc.return_value.execute.return_value.data = {
        "title": "Draft",
        "metadata": dict.fromkeys(ExamMetadata.model_fields),
        "save_action": None,
        "new_display_name": None,
        "new_tags": [],
        "source_bank_item_id": None,
        "append_available": False,
    }
    response = client.patch(
        f"/api/sessions/{UUID}/metadata",
        headers=HEADERS,
        json={"metadata": {"school": None}},
    )
    assert response.status_code == 200, response.text
    assert response.json()["title"] == "Draft"
    owner_db.rpc.assert_called_once_with(
        "ext04_patch_draft",
        {"p_session_id": UUID, "p_patch": {"metadata": {"school": None}}},
    )


def test_receipt_mapped_error_and_opt_in(client, owner_db, monkeypatch):
    owner_db.rpc.return_value.execute.side_effect = APIError(
        {"message": "ERR_FINALIZE_RECEIPT_NOT_FOUND"}
    )
    path = f"/api/sessions/{UUID}/finalize/receipt"
    response = client.get(path, headers=HEADERS)
    assert response.status_code == 404
    assert response.json()["error_code"] == "ERR_FINALIZE_RECEIPT_NOT_FOUND"
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    owner_db.reset_mock()
    response = client.get(path, headers=HEADERS)
    assert response.status_code == 404
    owner_db.rpc.assert_not_called()


@pytest.mark.parametrize(
    "code,http_status",
    [
        (None, 204),
        ("ERR_SESSION_NOT_FOUND", 404),
        ("ERR_SESSION_BUSY_GENERATING", 409),
        ("ERR_REVIEW_OPERATION_ACTIVE", 409),
        ("ERR_SESSION_LOCKED", 423),
    ],
)
def test_delete_draft_uses_owner_rpc_and_maps_guard_errors(client, owner_db, code, http_status):
    execute = owner_db.rpc.return_value.execute
    execute.return_value.data = None
    if code:
        execute.side_effect = APIError({"message": code})
    response = client.delete(f"/api/sessions/{UUID}", headers=HEADERS)
    assert response.status_code == http_status, response.text
    if code:
        assert response.json()["error_code"] == code
    else:
        assert response.content == b""
    owner_db.rpc.assert_called_once_with("delete_draft_session", {"p_session_id": UUID})
    owner_db.table.assert_not_called()


def test_new_and_cloned_sessions_use_distinct_metadata_sources(client, owner_db, test_user_id):
    owner_db.rpc.return_value.execute.return_value.data = {
        "id": UUID,
        "user_id": test_user_id,
        "title": "Draft",
        "subject": "Toán",
        "grade": 12,
        "status": "draft",
        "created_at": "2026-11-28T00:00:00Z",
        "updated_at": "2026-11-28T00:00:00Z",
    }
    created = client.post("/api/sessions", headers=HEADERS, json={"title": "Draft"})
    assert created.status_code == 201, created.text
    owner_db.rpc.assert_called_once_with(
        "ext04_create_draft",
        {"p_title": "Draft", "p_subject": "Toán", "p_grade": 12},
    )
    owner_db.reset_mock()
    with patch("app.api.routes.sessions.assert_ownership") as ownership:
        cloned = client.post(f"/api/sessions/{UUID}/clone", headers=HEADERS)
    assert cloned.status_code == 201, cloned.text
    ownership.assert_called_once_with("exam_sessions", UUID, test_user_id, db=owner_db)
    owner_db.rpc.assert_called_once_with(
        "ext04_create_draft",
        {"p_title": None, "p_subject": None, "p_grade": None, "p_source_id": UUID},
    )
