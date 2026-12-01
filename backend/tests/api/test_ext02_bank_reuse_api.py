"""EXT-02: POST /api/exam-bank/{bank_item_id}/reuse (the RPC is covered by test_reuse_bank_pg.py)."""

from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.api.dependencies import get_current_user, get_user_db
from app.main import app
from app.models.schemas import CurrentUser

ITEM, VERSION, SOURCE = str(uuid4()), str(uuid4()), str(uuid4())
URL = f"/api/exam-bank/{ITEM}/reuse"
BODY = {"source_type": "version", "source_version_id": VERSION, "generation_mode": "shuffle_only"}
HEADERS = {"Idempotency-Key": "reuse-7f3c"}


def receipt(replayed: bool) -> dict:
    return {
        "success": True, "replayed": replayed, "session_id": str(uuid4()), "status": "draft",
        "next_step": "confirm_source", "generation_mode": "shuffle_only", "question_count": 1,
        "source": {"source_type": "version", "source_session_id": SOURCE, "source_version_id": VERSION,
                   "new_source_order": [1], "bank_item_id": ITEM},
    }


@pytest.fixture
def db():
    mock = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=str(uuid4()), email="teacher@example.invalid", access_token="token"
    )
    app.dependency_overrides[get_user_db] = lambda: mock
    yield mock
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(get_user_db, None)


@pytest.mark.parametrize("replayed,status_code", [(False, 201), (True, 200)])
def test_create_is_201_and_replay_is_200(db: MagicMock, replayed: bool, status_code: int) -> None:
    db.rpc.return_value.execute.return_value = SimpleNamespace(data=receipt(replayed))
    response = TestClient(app).post(URL, json=BODY, headers=HEADERS)
    assert response.status_code == status_code
    assert response.json()["source"]["bank_item_id"] == ITEM
    db.rpc.assert_called_once_with("reuse_session_source", {
        "p_source_session_id": None, "p_source_type": "version", "p_source_version_id": VERSION,
        "p_generation_mode": "shuffle_only", "p_idempotency_key": "reuse-7f3c", "p_bank_item_id": ITEM,
    })


def test_absent_bank_is_503_with_a_stable_code(db: MagicMock) -> None:
    db.rpc.return_value.execute.side_effect = APIError({"code": "55000", "message": "ERR_BANK_UNAVAILABLE"})
    response = TestClient(app).post(URL, json=BODY, headers=HEADERS)
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "ERR_BANK_UNAVAILABLE"


@pytest.mark.parametrize("body,headers", [
    (BODY, {}),
    ({**BODY, "source_version_id": None}, HEADERS),
    ({**BODY, "source_type": "original"}, HEADERS),
    ({**BODY, "owner_id": str(uuid4())}, HEADERS),
])
def test_invalid_requests_never_reach_the_database(db: MagicMock, body: dict, headers: dict) -> None:
    assert TestClient(app).post(URL, json=body, headers=headers).status_code == 422
    db.rpc.assert_not_called()


def test_requires_authentication() -> None:
    assert TestClient(app).post(URL, json=BODY, headers=HEADERS).status_code in {401, 403}
