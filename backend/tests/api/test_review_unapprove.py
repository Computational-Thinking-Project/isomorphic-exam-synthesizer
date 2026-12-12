"""POST /questions/{id}/unapprove: take an approval back before the shuffle."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.main import app
from app.models.schemas import CurrentUser, ReviewActionResponse, ReviewDomainException
from app.services.review.repository import ReviewRepository
from app.services.review.service import ReviewService

SID = str(uuid4())
QID = str(uuid4())
URL = f"/api/sessions/{SID}/questions/{QID}/unapprove"


def receipt(**overrides):
    body = dict(
        session_id=SID,
        session_status="generated",
        replayed=False,
        previous_question_id=QID,
        question_id=QID,
        question_status="pending_review",
        invalidated_version_ids=[],
        progress=dict(
            expected_slots=2, current_slots=2, approved_slots=1, regenerating_slots=0,
            missing_slots=0, duplicate_slots=0, ready=False,
        ),
    )
    body.update(overrides)
    return body


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def test_unapprove_requires_login(client: TestClient):
    assert client.post(URL).status_code == 401


def test_unapprove_route_checks_ownership_and_returns_pending_review(client: TestClient):
    user = CurrentUser(id=str(uuid4()), email="teacher@example.invalid", name="GV", access_token="t")
    expected = ReviewActionResponse(
        question_id=QID, session_id=SID, status="pending_review",
        is_current=True, is_reverted=False, updated_at="2026-12-12T08:00:00Z",
    )
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()
    app.dependency_overrides[get_service_db] = lambda: MagicMock()
    key = str(uuid4())
    try:
        with (
            patch("app.api.routes.review.assert_ownership", return_value=None) as owner,
            patch.object(
                ReviewService, "unapprove_question", new_callable=AsyncMock, return_value=expected
            ) as unapprove,
        ):
            res = client.post(URL, headers={"Authorization": "Bearer t", "Idempotency-Key": key})
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 200
    assert res.json()["status"] == "pending_review"
    assert [c.args[0] for c in owner.call_args_list] == ["exam_sessions", "version_questions"]
    unapprove.assert_awaited_once_with(SID, QID, user.id, idempotency_key=key)


@pytest.mark.asyncio
async def test_repository_calls_unapprove_rpc_and_loads_the_same_candidate():
    repo = ReviewRepository(MagicMock())
    row = {"id": QID, "status": "pending_review"}
    with (
        patch.object(repo, "_rpc", return_value=receipt()) as rpc,
        patch.object(repo, "load_question", new_callable=AsyncMock, return_value=row) as load,
    ):
        assert await repo.perform_action("unapprove", SID, QID, uuid4()) == row

    assert rpc.call_args.args[0] == "review_unapprove_question"
    assert rpc.call_args.args[1]["p_question_id"] == QID
    load.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad",
    [
        {"question_status": "approved"},
        {"question_id": str(uuid4())},
    ],
)
async def test_repository_refuses_a_receipt_that_did_not_unapprove(bad):
    repo = ReviewRepository(MagicMock())
    with patch.object(repo, "_rpc", return_value=receipt(**bad)):
        with pytest.raises(ReviewDomainException) as caught:
            await repo.perform_action("unapprove", SID, QID, uuid4())
    assert caught.value.status_code == 503
