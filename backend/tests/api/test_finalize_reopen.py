"""HTTP contract and RPC error mapping for going back from preview to review."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.main import app
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.finalize.repository import FinalizeRepository
from app.services.finalize.service import FinalizeService


def test_reopen_route_auth_ownership_and_result():
    client = TestClient(app)
    session = str(uuid4())
    path = f"/api/sessions/{session}/finalize/reopen-review"
    assert client.post(path).status_code == 401
    user = CurrentUser(
        id=str(uuid4()), email="teacher@example.invalid", name="Teacher", access_token="token"
    )
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()
    app.dependency_overrides[get_service_db] = lambda: MagicMock()
    try:
        assert client.post("/api/sessions/not-uuid/finalize/reopen-review").status_code == 400
        with patch(
            "app.api.routes.finalize.assert_ownership",
            side_effect=ReviewDomainException(403, "ERR_FORBIDDEN", "forbidden"),
        ):
            assert client.post(path).status_code == 403
        with (
            patch("app.api.routes.finalize.assert_ownership"),
            patch(
                "app.api.routes.finalize.FinalizeService.reopen_review",
                new_callable=AsyncMock,
                return_value={"session_id": session, "reopened": True},
            ) as reopen,
        ):
            response = client.post(path)
            assert response.status_code == 200
            assert response.json() == {"session_id": session, "reopened": True}
            assert response.headers["cache-control"] == "private, no-store"
            reopen.assert_awaited_once_with(session, user.id)
        with (
            patch("app.api.routes.finalize.assert_ownership"),
            patch(
                "app.api.routes.finalize.FinalizeService.reopen_review",
                new_callable=AsyncMock,
                side_effect=ReviewDomainException(423, "ERR_SESSION_LOCKED", "locked"),
            ),
        ):
            response = client.post(path)
            assert response.status_code == 423
    finally:
        app.dependency_overrides.clear()


def _repo_raising(message: str) -> FinalizeRepository:
    db = MagicMock()
    db.rpc.return_value.execute.side_effect = Exception(message)
    return FinalizeRepository(db)


@pytest.mark.parametrize(
    ("message", "status", "code"),
    [
        ("ERR_SESSION_LOCKED", 423, "ERR_SESSION_LOCKED"),
        ("ERR_REOPEN_NOT_READY", 409, "ERR_INVALID_SESSION_STATE"),
        ("ERR_UNAUTHORIZED", 403, "ERR_UNAUTHORIZED"),
        ("PGRST202 Could not find the function", 503, "ERR_REOPEN_UNAVAILABLE"),
        ("ERR_REOPEN_INCOMPLETE", 500, "ERR_REOPEN_FAILED"),
    ],
)
def test_reopen_rpc_error_mapping(message, status, code):
    with pytest.raises(ReviewDomainException) as caught:
        _repo_raising(message)._reopen_review_rpc(str(uuid4()), str(uuid4()))
    assert caught.value.status_code == status
    assert caught.value.error_code == code


def test_reopen_rpc_rejects_malformed_receipt():
    session = str(uuid4())
    db = MagicMock()
    db.rpc.return_value.execute.return_value = SimpleNamespace(data={"session_id": str(uuid4())})
    with pytest.raises(ReviewDomainException) as caught:
        FinalizeRepository(db)._reopen_review_rpc(session, str(uuid4()))
    assert caught.value.status_code == 502

    db.rpc.return_value.execute.return_value = SimpleNamespace(
        data=[{"session_id": session, "reopened": True}]
    )
    assert FinalizeRepository(db)._reopen_review_rpc(session, "actor")["reopened"] is True
    db.rpc.assert_called_with("finalize_reopen_review", {"p_session_id": session, "p_actor_id": "actor"})


@pytest.mark.asyncio
async def test_service_requires_trusted_writer_and_returns_receipt():
    session = str(uuid4())
    with pytest.raises(ReviewDomainException) as caught:
        await FinalizeService(MagicMock()).reopen_review(session, "user")
    assert caught.value.status_code == 503

    writer = MagicMock()
    writer.reopen_review_rpc = AsyncMock(return_value={"session_id": session, "reopened": False})
    result = await FinalizeService(MagicMock(), writer_repo=writer).reopen_review(session, "user")
    assert result == {"session_id": session, "reopened": False}
    writer.reopen_review_rpc.assert_awaited_once_with(session, "user")
