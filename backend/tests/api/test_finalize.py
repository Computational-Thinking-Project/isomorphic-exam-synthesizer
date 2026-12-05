"""API Endpoint Tests for Finalize & Content Lock (TASK-305).

Tests:
1. Authentication & Ownership:
   - 401 unauthenticated
   - 403 / 404 via assert_ownership
2. POST /api/sessions/{session_id}/finalize/approve:
   - Happy path: 200 OK with approved_at, status='approved'
   - Idempotency: calling twice returns 200 OK with identical approved_at
   - Pre-condition failure: unapproved questions -> 400 ERR_NOT_ALL_QUESTIONS_APPROVED
   - Pre-condition failure: regenerating questions -> 409 ERR_QUESTION_REGENERATING
   - Pre-condition failure: unfinalized versions -> 400 ERR_VERSIONS_NOT_FINALIZED
   - Pre-condition failure: invalid session state -> 409 ERR_INVALID_SESSION_STATE
3. Content Lock (HTTP 423):
   - Review operations (/accept, /reject, /revert) return 423 ERR_SESSION_LOCKED
4. GET /api/sessions/{session_id}/finalize/matrix:
   - Reads matrix from answer_keys (correct_option)
   - Rejects missing or inconsistent answer_keys
   - Proper sort order by question_no and version_codes
"""

from typing import Any, Dict, Optional
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.core.config import settings
from app.main import app
from app.models.schemas import (
    AnswersMatrixResponse,
    CurrentUser,
    FinalizeApproveResponse,
    MatrixItem,
    ReviewDomainException,
)
from app.services.finalize.repository import FinalizeRepository, _now_iso
from app.services.finalize.service import FinalizeService
from app.services.review.repository import ReviewRepository
from app.services.review.service import ReviewService
from tests.services.finalize_test_client import MockSupabaseClient

MOCK_SESSION_ID = "00000000-0000-0000-0000-000000000001"
MOCK_QUESTION_ID = "11111111-1111-1111-1111-111111111111"
MOCK_USER_ID = "user-123456"


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {"Authorization": "Bearer mock-valid-jwt-token"}


@pytest.fixture
def mock_current_user() -> CurrentUser:
    return CurrentUser(
        id=MOCK_USER_ID,
        email="teacher@school.edu.vn",
        name="Thầy Nguyễn Bá Duy",
        access_token="mock-valid-jwt-token",
    )


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


# ==============================================================================
# 1. Authentication & Ownership Guard Tests
# ==============================================================================


def test_finalize_endpoints_unauthenticated(client: TestClient):
    """Calling any finalize endpoint without Authorization header returns 401."""
    app.dependency_overrides.clear()

    res_approve = client.post(f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve")
    assert res_approve.status_code == 401

    res_matrix = client.get(f"/api/sessions/{MOCK_SESSION_ID}/finalize/matrix")
    assert res_matrix.status_code == 401


def test_finalize_ownership_denied(
    client: TestClient, mock_current_user: CurrentUser, auth_headers: dict
):
    """assert_ownership raising 403 or 404 is properly propagated."""
    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with patch(
            "app.api.routes.finalize.assert_ownership",
            side_effect=HTTPException(status_code=403, detail="Forbidden resource"),
        ):
            res = client.post(
                f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve",
                headers=auth_headers,
            )
            assert res.status_code == 403
            assert res.json()["detail"] == "Forbidden resource"
    finally:
        app.dependency_overrides.clear()


# ==============================================================================
# 2. Finalize Approve Tests (Happy path, Idempotency, Preconditions)
# ==============================================================================


def test_approve_session_happy_path(
    client: TestClient, mock_current_user: CurrentUser, auth_headers: dict, monkeypatch):
    """Approve succeeds when all 4 conditions are met, returns 200 FinalizeApproveResponse."""
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    expected_resp = FinalizeApproveResponse(
        session_id=MOCK_SESSION_ID,
        status="approved",
        approved_at="2026-10-30T01:00:00Z",
        message="Phê duyệt phiên thi thành công và đã khóa nội dung",
    )

    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with (
            patch("app.api.routes.finalize.assert_ownership", return_value=None),
            patch.object(
                FinalizeService,
                "approve_session",
                new_callable=AsyncMock,
                return_value=expected_resp,
            ),
        ):
            res = client.post(
                f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve",
                headers=auth_headers,
            )
            assert res.status_code == 200
            data = res.json()
            assert data["session_id"] == MOCK_SESSION_ID
            assert data["status"] == "approved"
            assert data["approved_at"] == "2026-10-30T01:00:00Z"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "enabled,body,http_status,error_code",
    [
        (False, {"preview_revision": "sha256:" + "1" * 64}, 503, "ERR_EXT04_UNAVAILABLE"),
        (True, None, 422, "ERR_FINALIZE_PREVIEW_REQUIRED"),
        (True, {"preview_revision": " "}, 422, None),
    ],
)
def test_bank_approve_rejects_mismatched_flag_and_payload_before_any_write(
    client, mock_current_user, auth_headers, monkeypatch, enabled, body, http_status, error_code,
):
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", enabled)
    owner_db, writer = MagicMock(), MagicMock()
    owner_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {"user_id": MOCK_USER_ID}
    ]
    with patch.dict(app.dependency_overrides, {
        get_current_user: lambda: mock_current_user,
        get_user_db: lambda: owner_db,
        get_service_db: writer,
    }):
        response = client.post(
            f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve", headers=auth_headers, json=body,
        )
    assert response.status_code == http_status
    if error_code:
        assert response.json()["error_code"] == error_code
    owner_db.rpc.assert_not_called()
    writer.assert_not_called()


def test_bank_approve_calls_trusted_rpc_and_returns_version_mapping(
    client, mock_current_user, auth_headers, monkeypatch,
):
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", True)
    owner_db, writer_db = MagicMock(), MagicMock()
    owner_db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = [
        {"user_id": MOCK_USER_ID}
    ]
    owner_db.rpc.return_value.execute.side_effect = APIError({"message": "ERR_FINALIZE_RECEIPT_NOT_FOUND"})
    revision = "sha256:" + "1" * 64
    receipt = {
        "session_id": MOCK_SESSION_ID,
        "status": "approved",
        "approved_at": "2026-11-28T08:30:00Z",
        "message": "Đã duyệt và lưu",
        "bank_item_id": str(uuid4()),
        "save_action": "create_new",
        "preview_revision": revision,
        "versions": [{"version_id": str(uuid4()), "public_version_code": "101"}],
    }
    writer_db.rpc.return_value.execute.return_value.data = receipt

    with (
        patch.dict(app.dependency_overrides, {
            get_current_user: lambda: mock_current_user,
            get_user_db: lambda: owner_db,
            get_service_db: lambda: writer_db,
        }),
        patch.object(FinalizeService, "get_bank_preview", return_value=MagicMock(preview_revision=revision)),
    ):
        response = client.post(
            f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve",
            headers=auth_headers,
            json={"preview_revision": revision},
        )
    assert response.status_code == 200, response.text
    assert response.json() == receipt
    owner_db.rpc.assert_called_once_with("ext04_finalize_receipt", {"p_session_id": MOCK_SESSION_ID})
    writer_db.rpc.assert_called_once_with("ext04_approve_session", {
        "p_session_id": MOCK_SESSION_ID, "p_actor_id": MOCK_USER_ID, "p_preview_revision": revision,
    })


def test_approve_session_idempotent(
    client: TestClient, mock_current_user: CurrentUser, auth_headers: dict, monkeypatch):
    """Calling approve a second time returns 200 with identical approved_at."""
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    initial_timestamp = "2026-10-30T01:00:00Z"
    idempotent_resp = FinalizeApproveResponse(
        session_id=MOCK_SESSION_ID,
        status="approved",
        approved_at=initial_timestamp,
        message="Phiên đề đã được phê duyệt trước đó",
    )

    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with (
            patch("app.api.routes.finalize.assert_ownership", return_value=None),
            patch.object(
                FinalizeService,
                "approve_session",
                new_callable=AsyncMock,
                return_value=idempotent_resp,
            ),
        ):
            res = client.post(
                f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve",
                headers=auth_headers,
            )
            assert res.status_code == 200
            data = res.json()
            assert data["approved_at"] == initial_timestamp
            assert data["message"] == "Phiên đề đã được phê duyệt trước đó"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "error_code,status_code,detail",
    [
        ("ERR_NOT_ALL_QUESTIONS_APPROVED", 400, "Còn 2 câu hỏi chưa được duyệt"),
        ("ERR_QUESTION_REGENERATING", 409, "Còn 1 câu hỏi đang sinh lại"),
        ("ERR_VERSIONS_NOT_FINALIZED", 400, "Còn 1 phiên bản đề thi chưa hoán vị"),
        ("ERR_INVALID_SESSION_STATE", 409, "Phiên đề ở trạng thái 'draft' không thể phê duyệt"),
    ],
)
def test_approve_session_precondition_failures(
    client: TestClient,
    mock_current_user: CurrentUser,
    auth_headers: dict,
    error_code: str,
    status_code: int,
    detail: str, monkeypatch):
    """Pre-condition failures raise ReviewDomainException mapped to corresponding HTTP errors."""
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with (
            patch("app.api.routes.finalize.assert_ownership", return_value=None),
            patch.object(
                FinalizeService,
                "approve_session",
                new_callable=AsyncMock,
                side_effect=ReviewDomainException(status_code, error_code, detail),
            ),
        ):
            res = client.post(
                f"/api/sessions/{MOCK_SESSION_ID}/finalize/approve",
                headers=auth_headers,
            )
            assert res.status_code == status_code
            data = res.json()
            assert data["error_code"] == error_code
            assert data["detail"] == detail
    finally:
        app.dependency_overrides.clear()


# ==============================================================================
# 3. Content Lock Tests (HTTP 423 on mutations once session is approved)
# ==============================================================================


@pytest.mark.asyncio
async def test_review_service_guards_raise_423_when_approved():
    """ReviewService.check_session_guards raises 423 ERR_SESSION_LOCKED when status is approved."""
    mock_db = MagicMock()
    service = ReviewService(mock_db)

    # Mock repository returning status 'approved'
    service.repo.get_session_status_and_quota = AsyncMock(
        return_value={"id": MOCK_SESSION_ID, "status": "approved"}
    )

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.check_session_guards(MOCK_SESSION_ID)

    assert exc_info.value.status_code == 423
    assert exc_info.value.error_code == "ERR_SESSION_LOCKED"


@pytest.mark.asyncio
async def test_review_service_guards_raise_423_when_exported():
    """ReviewService.check_session_guards raises 423 ERR_SESSION_LOCKED when status is exported."""
    mock_db = MagicMock()
    service = ReviewService(mock_db)

    service.repo.get_session_status_and_quota = AsyncMock(
        return_value={"id": MOCK_SESSION_ID, "status": "exported"}
    )

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.check_session_guards(MOCK_SESSION_ID)

    assert exc_info.value.status_code == 423
    assert exc_info.value.error_code == "ERR_SESSION_LOCKED"


# ==============================================================================
# 4. Answers Matrix Tests (Happy path & Fallback)
# ==============================================================================


def test_get_answers_matrix_success(
    client: TestClient, mock_current_user: CurrentUser, auth_headers: dict, monkeypatch):
    """GET /finalize/matrix returns 200 AnswersMatrixResponse with sorted questions."""
    monkeypatch.setattr(settings, "EXT04_REHEARSAL_ENABLED", False)
    expected_resp = AnswersMatrixResponse(
        session_id=MOCK_SESSION_ID,
        total_questions=2,
        version_codes=["101", "102"],
        matrix=[
            MatrixItem(question_no=1, answers={"101": "A", "102": "B"}),
            MatrixItem(question_no=2, answers={"101": "C", "102": "D"}),
        ],
    )

    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with (
            patch("app.api.routes.finalize.assert_ownership", return_value=None),
            patch.object(
                FinalizeService,
                "get_answers_matrix",
                new_callable=AsyncMock,
                return_value=expected_resp,
            ),
        ):
            res = client.get(
                f"/api/sessions/{MOCK_SESSION_ID}/finalize/matrix",
                headers=auth_headers,
            )
            assert res.status_code == 200
            assert res.headers.get("Cache-Control") == "no-store"
            data = res.json()
            assert data["session_id"] == MOCK_SESSION_ID
            assert data["total_questions"] == 2
            assert data["version_codes"] == ["101", "102"]
            assert len(data["matrix"]) == 2
            assert data["matrix"][0]["question_no"] == 1
            assert data["matrix"][0]["answers"]["101"] == "A"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_finalize_service_matrix_ordering():
    """FinalizeService.get_answers_matrix builds matrix properly from repository fetch_matrix_raw."""
    mock_db = MagicMock()
    mock_repo = MagicMock()
    mock_repo.get_session_meta = AsyncMock(
        return_value={"id": MOCK_SESSION_ID, "status": "approved"}
    )
    # Repository supplies validated display-key rows in arbitrary order.
    mock_repo.fetch_matrix_raw = AsyncMock(
        return_value=(
            ["101", "102"],
            [
                {"question_no": 2, "version_code": "101", "answer": "B"},
                {"question_no": 1, "version_code": "101", "answer": "A"},
                {"question_no": 2, "version_code": "102", "answer": "D"},
                {"question_no": 1, "version_code": "102", "answer": "C"},
            ],
        )
    )

    service = FinalizeService(mock_db, repo=mock_repo)
    result = await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)

    assert result.total_questions == 2
    assert result.version_codes == ["101", "102"]
    # Ensure sorted by question_no
    assert result.matrix[0].question_no == 1
    assert result.matrix[0].answers == {"101": "A", "102": "C"}
    assert result.matrix[1].question_no == 2
    assert result.matrix[1].answers == {"101": "B", "102": "D"}


@pytest.mark.asyncio
async def test_get_answers_matrix_cross_user_forbidden():
    """FinalizeService.get_answers_matrix raises 403 ERR_UNAUTHORIZED if session user_id mismatches."""
    mock_db = MagicMock()
    mock_repo = MagicMock()
    mock_repo.get_session_meta = AsyncMock(
        return_value={"id": MOCK_SESSION_ID, "status": "approved", "user_id": "other-user-999"}
    )
    service = FinalizeService(mock_db, repo=mock_repo)
    with pytest.raises(ReviewDomainException) as exc:
        await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)
    assert exc.value.status_code == 403
    assert exc.value.error_code == "ERR_UNAUTHORIZED"


# ==============================================================================
# 5. Service Pre-condition Business Logic Unit Tests
# ==============================================================================


@pytest.mark.asyncio
async def test_finalize_service_happy_path_unit():
    """Unit test for FinalizeService.approve_session happy path."""
    mock_db = MagicMock()
    mock_repo = MagicMock()
    mock_repo.get_session_meta = AsyncMock(
        return_value={"id": MOCK_SESSION_ID, "status": "reviewed"}
    )
    mock_repo.check_preconditions = AsyncMock(
        return_value={
            "total_versions": 4,
            "unfinalized_versions_count": 0,
            "total_questions": 40,
            "unapproved_count": 0,
            "regenerating_count": 0,
        }
    )
    mock_repo.update_session_approved = AsyncMock(
        return_value={
            "session_id": MOCK_SESSION_ID,
            "status": "approved",
            "approved_at": "2026-10-30T01:30:00Z",
        }
    )

    service = FinalizeService(mock_db, repo=mock_repo)
    res = await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert res.status == "approved"
    assert res.approved_at == "2026-10-30T01:30:00Z"
    mock_repo.update_session_approved.assert_called_once_with(
        MOCK_SESSION_ID, expected_updated_at=None, user_id=MOCK_USER_ID
    )


# ==============================================================================
# 6. Reviewer Findings Regression Tests (F01, F02, F03)
# ==============================================================================


@pytest.mark.asyncio
async def test_f01_interleaving_mutation_prevents_approval():
    """F01: When another worker mutates session state before update, approve_session fails."""
    initial_updated_at = "2026-10-30T00:00:00+00:00"
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "updated_at": initial_updated_at,
                "user_id": MOCK_USER_ID,
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    # Interleaving hook: before update_session_approved executes, simulate another worker
    # rejecting a question, changing session status to 'generated' and updating updated_at
    original_update = repo.update_session_approved

    async def hooked_update(session_id, expected_updated_at=None, **kwargs):
        # Worker B mutates in the background
        db_state["exam_sessions"][0]["status"] = "generated"
        db_state["exam_sessions"][0]["updated_at"] = "2026-10-30T00:01:00+00:00"
        return await original_update(session_id, expected_updated_at=expected_updated_at, **kwargs)

    repo.update_session_approved = hooked_update

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_INVALID_SESSION_STATE"
    # Session must NOT have been approved
    assert db_state["exam_sessions"][0]["status"] == "generated"


@pytest.mark.asyncio
async def test_f01_post_approval_mutations_blocked():
    """F01: Mutations on already approved session are blocked at DB level with HTTP 423."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "approved",
                "gemini_review_calls": 5,
                "user_id": MOCK_USER_ID,
            }
        ],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
                "is_reverted": False,
                "regenerated_from_id": "old-q",
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    review_repo = ReviewRepository(client)

    # 1. Accept must be rejected
    with pytest.raises(ReviewDomainException) as exc_accept:
        await review_repo.accept_question_tx(MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID)
    assert exc_accept.value.status_code == 423
    assert exc_accept.value.error_code == "ERR_SESSION_LOCKED"

    # 2. Revert must be rejected
    with pytest.raises(ReviewDomainException) as exc_revert:
        await review_repo.atomic_revert_tx(MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID)
    assert exc_revert.value.status_code == 423
    assert exc_revert.value.error_code == "ERR_SESSION_LOCKED"

    # 3. Reserve quota / reject phase 1 must be rejected
    with pytest.raises(ReviewDomainException) as exc_reserve:
        await review_repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_reserve.value.status_code == 423
    assert exc_reserve.value.error_code == "ERR_SESSION_LOCKED"


@pytest.mark.asyncio
async def test_f01_reverse_interleaving_approval_blocks_concurrent_reserve():
    """F01: When approval happens after worker reads session but before writing child question, reserve is aborted."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "gemini_review_calls": 2,
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-10-30T00:00:00+00:00",
            }
        ],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    review_repo = ReviewRepository(client)

    # Simulate concurrent interleaving:
    # Worker A executes finalize_approve_session and commits status = 'approved'
    db_state["exam_sessions"][0]["status"] = "approved"
    db_state["exam_sessions"][0]["approved_at"] = "2026-10-30T00:05:00+00:00"
    db_state["exam_sessions"][0]["updated_at"] = "2026-10-30T00:05:00+00:00"

    # Worker B calls reserve: must be blocked with HTTP 423 ERR_SESSION_LOCKED via RPC
    with pytest.raises(ReviewDomainException) as exc_info:
        await review_repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )

    assert exc_info.value.status_code == 423
    assert exc_info.value.error_code == "ERR_SESSION_LOCKED"

    # Invariants verification:
    # 1. Question MUST remain 'approved' (never converted to 'regenerating')
    assert db_state["version_questions"][0]["status"] == "approved"
    # 2. Session quota must remain untouched (still 2)
    assert db_state["exam_sessions"][0]["gemini_review_calls"] == 2
    # 3. Session status remains 'approved'
    assert db_state["exam_sessions"][0]["status"] == "approved"


@pytest.mark.asyncio
async def test_f02_missing_current_question_for_a_version_aborts_approval():
    """F02: Reject approval when a version is missing an active approved variant for a source question."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 2}],
        "exam_sessions": [{"id": MOCK_SESSION_ID, "status": "reviewed", "user_id": MOCK_USER_ID}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
            {
                "id": "v-102",
                "session_id": MOCK_SESSION_ID,
                "version_code": "102",
                "is_finalized": True,
            },
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            # Version 101 has current approved question for s-1
            {
                "id": "q-101",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            },
            # Version 102 only has historical is_current=False row, no active replacement
            {
                "id": "q-102-old",
                "version_id": "v-102",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": False,
            },
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 400
    assert exc_info.value.error_code == "ERR_NOT_ALL_QUESTIONS_APPROVED"
    assert "chưa được thẩm định phê duyệt hoặc bị thiếu" in exc_info.value.detail


@pytest.mark.asyncio
async def test_f03_partial_answer_keys_missing_version_raises_409():
    """F03: If answer_keys is partially populated (missing a version), raise 409."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 2}],
        "exam_sessions": [{"id": MOCK_SESSION_ID, "status": "approved", "user_id": MOCK_USER_ID}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
            {
                "id": "v-102",
                "session_id": MOCK_SESSION_ID,
                "version_code": "102",
                "is_finalized": True,
            },
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "answer_keys": [
            # Only version 101 has an answer key record; version 102 is missing!
            {"version_id": "v-101", "question_no": 1, "correct_option": "B"}
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_INCONSISTENT_ANSWER_KEYS"


@pytest.mark.asyncio
async def test_f03_partial_answer_keys_missing_question_raises_409():
    """F03: If answer_keys is missing a question for one version, raise 409."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 2}],
        "exam_sessions": [{"id": MOCK_SESSION_ID, "status": "approved", "user_id": MOCK_USER_ID}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
            {
                "id": "v-102",
                "session_id": MOCK_SESSION_ID,
                "version_code": "102",
                "is_finalized": True,
            },
        ],
        "source_questions": [
            {"id": "s-1", "session_id": MOCK_SESSION_ID},
            {"id": "s-2", "session_id": MOCK_SESSION_ID},
        ],
        "answer_keys": [
            {"version_id": "v-101", "question_no": 1, "correct_option": "A"},
            {"version_id": "v-101", "question_no": 2, "correct_option": "B"},
            # Version 102 only has question 1, missing question 2!
            {"version_id": "v-102", "question_no": 1, "correct_option": "C"},
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_INCONSISTENT_ANSWER_KEYS"


@pytest.mark.asyncio
async def test_f03_complete_answer_keys_success():
    """F03: When answer_keys is complete across all versions and questions, matrix returns normally."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 2}],
        "exam_sessions": [{"id": MOCK_SESSION_ID, "status": "approved", "user_id": MOCK_USER_ID}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
            {
                "id": "v-102",
                "session_id": MOCK_SESSION_ID,
                "version_code": "102",
                "is_finalized": True,
            },
        ],
        "source_questions": [
            {"id": "s-1", "session_id": MOCK_SESSION_ID},
            {"id": "s-2", "session_id": MOCK_SESSION_ID},
        ],
        "answer_keys": [
            {"version_id": "v-101", "question_no": 1, "correct_option": "A"},
            {"version_id": "v-101", "question_no": 2, "correct_option": "B"},
            {"version_id": "v-102", "question_no": 1, "correct_option": "C"},
            {"version_id": "v-102", "question_no": 2, "correct_option": "D"},
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    res = await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)
    assert res.total_questions == 2
    assert res.version_codes == ["101", "102"]
    assert res.matrix[0].question_no == 1
    assert res.matrix[0].answers == {"101": "A", "102": "C"}
    assert res.matrix[1].question_no == 2
    assert res.matrix[1].answers == {"101": "B", "102": "D"}


@pytest.mark.asyncio
async def test_f03_empty_answer_keys_rejected():
    """Missing keys fail closed even when display questions are available."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 2}],
        "exam_sessions": [{"id": MOCK_SESSION_ID, "status": "approved", "user_id": MOCK_USER_ID}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
            {
                "id": "v-102",
                "session_id": MOCK_SESSION_ID,
                "version_code": "102",
                "is_finalized": True,
            },
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "answer_keys": [],
        "version_questions": [
            {"version_id": "v-101", "question_no": 1, "correct_key": "A", "is_current": True},
            {"version_id": "v-102", "question_no": 1, "correct_key": "C", "is_current": True},
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.get_answers_matrix(MOCK_SESSION_ID, MOCK_USER_ID)
    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_INCONSISTENT_ANSWER_KEYS"


# ==============================================================================
# 7. RPC Transaction & Crash Safety Tests (F01 Architectural Fix)
# ==============================================================================


@pytest.mark.asyncio
async def test_f01_rpc_transaction_happy_path_approves_and_locks():
    """F01: Approval via RPC Stored Procedure atomically transitions session to approved."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "updated_at": "2026-10-30T00:00:00+00:00",
                "user_id": MOCK_USER_ID,
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    res = await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)
    assert res.status == "approved"
    assert db_state["exam_sessions"][0]["status"] == "approved"
    assert any(log["action_type"] == "APPROVE_ALL" for log in db_state["review_logs"])


@pytest.mark.asyncio
async def test_f01_rpc_transaction_prevents_crash_failure_window():
    """F01: When question is regenerating, RPC atomically rejects approval without partial state."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "updated_at": "2026-10-30T00:00:00+00:00",
                "user_id": MOCK_USER_ID,
            }
        ],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "regenerating",  # Child question is actively mutating
                "is_current": True,
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_QUESTION_REGENERATING"
    # Session must remain reviewed, never locked while child question is mutating
    assert db_state["exam_sessions"][0]["status"] == "reviewed"


@pytest.mark.asyncio
async def test_f01_controlled_interleaving_blocks_worker_b_and_prevents_corrupt_state():
    """F01: Two-way locking blocks Worker B reject when Worker A approves concurrently.

    Verifies Invariant I1: Session=approved implies 0 questions in 'regenerating' state.
    """
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "gemini_review_calls": 3,
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-10-30T00:00:00+00:00",
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)
    finalize_service = FinalizeService(client)
    review_repo = ReviewRepository(client)

    # 1. Worker A calls finalize_approve_session RPC and commits status = 'approved'
    approve_res = await finalize_service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)
    assert approve_res.status == "approved"
    assert db_state["exam_sessions"][0]["status"] == "approved"

    # 2. Worker B attempts reserve_max_quota_and_start_regenerating
    # Must be immediately blocked by RPC row lock guard with HTTP 423 ERR_SESSION_LOCKED
    with pytest.raises(ReviewDomainException) as exc_info:
        await review_repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )

    assert exc_info.value.status_code == 423
    assert exc_info.value.error_code == "ERR_SESSION_LOCKED"

    # 3. Invariant check: Question is NOT corrupted into 'regenerating'
    assert db_state["version_questions"][0]["status"] == "approved"
    # Preconditions scan verifies 0 regenerating questions
    preconditions = await FinalizeRepository(client).check_preconditions(MOCK_SESSION_ID)
    assert preconditions["regenerating_count"] == 0


@pytest.mark.asyncio
async def test_f01_strict_fail_closed_when_finalize_rpc_missing_pgrst202():
    """F01 Fail-Closed: When finalize RPC function is missing (PGRST202), system refuses blind approval."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "updated_at": "2026-10-30T00:00:00+00:00",
                "user_id": MOCK_USER_ID,
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)

    def broken_rpc(name: str, params: Optional[Dict[str, Any]] = None):
        class BrokenBuilder:
            def execute(self):
                raise RuntimeError(
                    "PGRST202: Could not find the function finalize_approve_session in schema cache"
                )

        return BrokenBuilder()

    client.rpc = broken_rpc  # type: ignore

    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 503
    assert exc_info.value.error_code == "ERR_FINALIZATION_UNAVAILABLE"
    # STRICT FAIL-CLOSED: Session MUST NOT have been updated via silent table query fallback!
    assert db_state["exam_sessions"][0]["status"] == "reviewed"


@pytest.mark.asyncio
async def test_f01_strict_fail_closed_when_finalize_rpc_timeouts():
    """F01 Fail-Closed: When finalize RPC encounters network timeout, system does not execute fallback UPDATE."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "updated_at": "2026-10-30T00:00:00+00:00",
                "user_id": MOCK_USER_ID,
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)

    def timeout_rpc(name: str, params: Optional[Dict[str, Any]] = None):
        class TimeoutBuilder:
            def execute(self):
                raise TimeoutError(
                    "ClientConnectorError: Upstream connection timeout to PostgreSQL RPC"
                )

        return TimeoutBuilder()

    client.rpc = timeout_rpc  # type: ignore

    repo = FinalizeRepository(client)
    service = FinalizeService(client, repo=repo)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 504
    assert exc_info.value.error_code == "ERR_UPSTREAM_TIMEOUT"
    # Session status must remain reviewed, never modified
    assert db_state["exam_sessions"][0]["status"] == "reviewed"


@pytest.mark.asyncio
async def test_f01_strict_fail_closed_when_reserve_rpc_missing_or_timeouts():
    """F01 Fail-Closed: When review_reserve_regeneration RPC is missing or drops connection, fails closed."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "gemini_review_calls": 5,
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-10-30T00:00:00+00:00",
            }
        ],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = ReviewRepository(client)

    # 1. Missing RPC -> 503
    def missing_rpc(name: str, params: Optional[Dict[str, Any]] = None):
        class MissingBuilder:
            def execute(self):
                raise RuntimeError("PGRST202: Could not find function review_reserve_regeneration")

        return MissingBuilder()

    client.rpc = missing_rpc  # type: ignore
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_info.value.status_code == 503
    assert exc_info.value.error_code == "ERR_DATABASE_UNAVAILABLE"
    assert db_state["version_questions"][0]["status"] == "approved"

    # 2. Connection loss is also reported as unavailable by Review RPC.
    def timeout_rpc(name: str, params: Optional[Dict[str, Any]] = None):
        class TimeoutBuilder:
            def execute(self):
                raise ConnectionResetError("Connection reset by peer during RPC call")

        return TimeoutBuilder()

    client.rpc = timeout_rpc  # type: ignore
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_info.value.status_code == 503
    assert exc_info.value.error_code == "ERR_DATABASE_UNAVAILABLE"
    assert db_state["version_questions"][0]["status"] == "approved"


@pytest.mark.asyncio
async def test_f01_interleaved_revert_blocked_when_session_approved():
    """F01 Adversarial: Interleaved Revert cannot swap approved variant to source in approved session.

    Adversarial sequence:
    1. Session is 'reviewed', version is finalized, question is an approved variant regenerated from source.
    2. Worker B reads session state and prepares to Revert.
    3. Worker A commits finalize_approve_session via RPC -> session.status = 'approved'.
    4. Worker B calls atomic_revert_tx.
    5. Verification: Worker B is rejected with HTTP 423 ERR_SESSION_LOCKED.
       The approved question variant remains active (is_current=True).
       Zero source questions are inserted. Content Immutability is 100% preserved.
    """
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "gemini_review_calls": 2,
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-10-30T00:00:00+00:00",
            }
        ],
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [
            {
                "id": "s-1",
                "raw_content": "Câu 1: Câu hỏi gốc",
                "options": ["A", "B", "C", "D"],
                "correct_key": "A",
                "solution_md": "Lời giải gốc",
                "session_id": MOCK_SESSION_ID,
            }
        ],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
                "is_reverted": False,
                "regenerated_from_id": "vq-prev-001",
                "content": "Câu 1: Biến thể đã phê duyệt",
            }
        ],
        "review_logs": [],
    }
    client = MockSupabaseClient(db_state)
    finalize_service = FinalizeService(client)
    review_repo = ReviewRepository(client)

    # 1. Worker A calls finalize_approve_session RPC and commits
    approve_res = await finalize_service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)
    assert approve_res.status == "approved"
    assert db_state["exam_sessions"][0]["status"] == "approved"

    # 2. Worker B attempts to revert question inside approved session
    with pytest.raises(ReviewDomainException) as exc_info:
        await review_repo.atomic_revert_tx(MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 423
    assert exc_info.value.error_code == "ERR_SESSION_LOCKED"

    # 3. Content Immutability Invariant verification:
    # Approved variant MUST remain untouched
    assert len(db_state["version_questions"]) == 1
    assert db_state["version_questions"][0]["id"] == MOCK_QUESTION_ID
    assert db_state["version_questions"][0]["is_current"] is True
    assert db_state["version_questions"][0]["content"] == "Câu 1: Biến thể đã phê duyệt"


@pytest.mark.asyncio
async def test_f04_reservation_rpc_denied_or_empty_fails_closed():
    """F04 Adversarial: Reservation RPC empty, denied or malformed responses fail closed (no blind OK)."""
    db_state = {
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "gemini_review_calls": 5,
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-10-30T00:00:00+00:00",
            }
        ],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            }
        ],
        "source_questions": [{"id": "s-1", "session_id": MOCK_SESSION_ID}],
        "version_questions": [
            {
                "id": MOCK_QUESTION_ID,
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = ReviewRepository(client)

    # Missing or malformed durable receipts must fail closed.
    def rpc_returns_none(name: str, params: Optional[Dict[str, Any]] = None):
        class NoneBuilder:
            def execute(self):
                class Res:
                    data = None

                return Res()

        return NoneBuilder()

    client.rpc = rpc_returns_none  # type: ignore
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_info.value.status_code == 503

    # An empty list is not a receipt either.
    def rpc_returns_empty(name: str, params: Optional[Dict[str, Any]] = None):
        class EmptyBuilder:
            def execute(self):
                class Res:
                    data = []

                return Res()

        return EmptyBuilder()

    client.rpc = rpc_returns_empty  # type: ignore
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_info.value.status_code == 503

    # A legacy denial object is not a valid durable reservation receipt.
    def rpc_returns_denied(name: str, params: Optional[Dict[str, Any]] = None):
        class DeniedBuilder:
            def execute(self):
                class Res:
                    data = {"status": "denied", "error_code": "ERR_REVIEW_QUOTA_EXHAUSTED"}

                return Res()

        return DeniedBuilder()

    client.rpc = rpc_returns_denied  # type: ignore
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.reserve_max_quota_and_start_regenerating(
            MOCK_SESSION_ID, MOCK_QUESTION_ID, MOCK_USER_ID
        )
    assert exc_info.value.status_code == 503
    assert db_state["version_questions"][0]["status"] == "approved"


@pytest.mark.asyncio
async def test_f08_error_message_reports_exact_unapproved_count():
    """F08 Precision: If exactly 1 question is unapproved, error message reports 'Còn 1 câu hỏi...', not '2'."""
    db_state = {
        "generation_configs": [{"session_id": MOCK_SESSION_ID, "n_versions": 1}],
        "exam_sessions": [
            {
                "id": MOCK_SESSION_ID,
                "status": "reviewed",
                "user_id": MOCK_USER_ID,
                "updated_at": "2026-11-01T00:00:00Z",
            }
        ],
        "exam_versions": [
            {
                "id": "v-101",
                "session_id": MOCK_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
            },
        ],
        "source_questions": [
            {"id": "s-1", "session_id": MOCK_SESSION_ID},
        ],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-101",
                "source_question_id": "s-1",
                "status": "pending_review",
                "is_current": True,
            },
        ],
    }
    client = MockSupabaseClient(db_state)
    service = FinalizeService(client)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(MOCK_SESSION_ID, MOCK_USER_ID)

    assert exc_info.value.status_code == 400
    assert exc_info.value.error_code == "ERR_NOT_ALL_QUESTIONS_APPROVED"
    assert "Còn 1 câu hỏi chưa được thẩm định phê duyệt" in exc_info.value.detail


@pytest.mark.asyncio
async def test_f09_matrix_endpoint_invalid_uuid_raises_400():
    """F09 Edge Case: Calling get_answers_matrix with malformed session_id raises 400 ERR_INVALID_SESSION_ID."""
    client = MockSupabaseClient({})
    service = FinalizeService(client)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.get_answers_matrix("malformed-session-uuid", MOCK_USER_ID)

    assert exc_info.value.status_code == 400
    assert exc_info.value.error_code == "ERR_INVALID_SESSION_ID"


@pytest.mark.asyncio
async def test_f11_matrix_rejects_noncanonical_keys():
    """Malformed display keys fail closed rather than being silently normalized."""
    session_id = "00000000-0000-0000-0000-000000000999"
    db_state = {
        "generation_configs": [{"session_id": session_id, "n_versions": 1}],
        "exam_sessions": [{"id": session_id, "status": "approved"}],
        "exam_versions": [
            {"id": "v-1", "session_id": session_id, "version_code": "101", "is_finalized": True},
        ],
        "source_questions": [{"id": "s-1", "session_id": session_id}],
        "answer_keys": [
            {"version_id": "v-1", "question_no": 1, "correct_option": "  a  "},
        ],
    }
    client = MockSupabaseClient(db_state)
    repo = FinalizeRepository(client)

    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.fetch_matrix_raw(session_id)
    assert exc_info.value.status_code == 409
    assert exc_info.value.error_code == "ERR_INCONSISTENT_ANSWER_KEYS"


# ==============================================================================
# Adversarial Root Cause Verification Tests (TASK-305 / Findings F16, F18, F19)
# ==============================================================================


def test_f18_adversarial_router_prevalidates_uuid_before_assert_ownership(
    client: TestClient, mock_current_user: CurrentUser, auth_headers: dict
):
    """Test F18 Adversarial: Dùng TestClient gọi endpoint approve và matrix
    với session_id = 'not-a-valid-uuid'.
    Xác nhận: Trả về HTTP 400 ERR_INVALID_SESSION_ID ngay tại Router Dependency,
    không query DB, không gọi assert_ownership, và không văng lỗi 500 do 22P02.
    """
    app.dependency_overrides[get_current_user] = lambda: mock_current_user
    app.dependency_overrides[get_user_db] = lambda: MagicMock()

    try:
        with patch("app.api.routes.finalize.assert_ownership") as mock_assert:
            # 1. Test POST /{session_id}/finalize/approve
            res_approve = client.post(
                "/api/sessions/not-a-valid-uuid/finalize/approve",
                headers=auth_headers,
            )
            assert res_approve.status_code == 400, (
                f"Expected 400, got {res_approve.status_code}: {res_approve.text}"
            )
            data_approve = res_approve.json()
            assert data_approve.get("error_code") == "ERR_INVALID_SESSION_ID"
            assert "not-a-valid-uuid" in data_approve.get("detail", "")
            mock_assert.assert_not_called()

            # 2. Test GET /{session_id}/finalize/matrix
            res_matrix = client.get(
                "/api/sessions/not-a-valid-uuid/finalize/matrix",
                headers=auth_headers,
            )
            assert res_matrix.status_code == 400, (
                f"Expected 400, got {res_matrix.status_code}: {res_matrix.text}"
            )
            data_matrix = res_matrix.json()
            assert data_matrix.get("error_code") == "ERR_INVALID_SESSION_ID"
            assert "not-a-valid-uuid" in data_matrix.get("detail", "")
            mock_assert.assert_not_called()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_f19_adversarial_approve_blocked_when_configured_versions_incomplete():
    """Test F19 Adversarial: Thiết lập session có generation_configs.n_versions = 2
    nhưng chỉ tạo 1 bản ghi exam_versions đã finalized (thiếu 1 phiên bản so với cấu hình).
    Xác nhận: Gọi approve bị chặn với HTTP 400 ERR_VERSIONS_NOT_FINALIZED.
    """
    session_id = str(uuid4())
    user_id = str(uuid4())
    db_state = {
        "exam_sessions": [
            {
                "id": session_id,
                "user_id": user_id,
                "status": "reviewed",
                "updated_at": _now_iso(),
            }
        ],
        "generation_configs": [
            {
                "id": str(uuid4()),
                "session_id": session_id,
                "n_versions": 2,  # Configured for 2 versions
            }
        ],
        "exam_versions": [
            {
                "id": "v-1",
                "session_id": session_id,
                "version_code": "101",
                "is_finalized": True,  # Only 1 version exists and is finalized
            }
        ],
        "source_questions": [
            {"id": "s-1", "session_id": session_id},
        ],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-1",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }
    client = MockSupabaseClient(db_state)
    service = FinalizeService(client)

    with pytest.raises(ReviewDomainException) as exc_info:
        await service.approve_session(session_id, user_id)

    assert exc_info.value.status_code == 400
    assert exc_info.value.error_code == "ERR_VERSIONS_NOT_FINALIZED"
    assert "không khớp với cấu hình yêu cầu" in exc_info.value.detail


@pytest.mark.asyncio
async def test_f16_adversarial_actor_spoofing_prevented_in_rpc():
    """Test F16 Adversarial: Giả lập request từ role 'authenticated' với User B
    truyền tham số p_user_id = user_A nhằm duyệt đề thi của User A.
    Xác nhận: Stored Procedure RPC bỏ qua p_user_id từ client, phát hiện caller ID
    không khớp với owner của phiên đề, và ném lỗi 42501 ERR_UNAUTHORIZED.
    Session A không bị duyệt.
    """
    session_id = str(uuid4())
    user_a = str(uuid4())
    user_b = str(uuid4())

    db_state = {
        "exam_sessions": [
            {
                "id": session_id,
                "user_id": user_a,  # Owned by User A
                "status": "reviewed",
                "updated_at": _now_iso(),
            }
        ],
        "generation_configs": [{"session_id": session_id, "n_versions": 1}],
        "exam_versions": [
            {"id": "v-1", "session_id": session_id, "version_code": "101", "is_finalized": True}
        ],
        "source_questions": [{"id": "s-1", "session_id": session_id}],
        "version_questions": [
            {
                "id": "q-1",
                "version_id": "v-1",
                "source_question_id": "s-1",
                "status": "approved",
                "is_current": True,
            }
        ],
    }

    # Authenticated client signed in as User B
    client = MockSupabaseClient(db_state, auth_user_id=user_b, role="authenticated")
    repo = FinalizeRepository(client)

    # User B calls RPC but attempts to spoof caller by passing user_id=user_a
    with pytest.raises(ReviewDomainException) as exc_info:
        await repo.finalize_approve_rpc(
            session_id=session_id,
            user_id=user_a,  # Spoofed user_id
            expected_updated_at=None,
        )

    # Verify rejected with 403 / ERR_UNAUTHORIZED (42501)
    assert exc_info.value.status_code == 403
    assert exc_info.value.error_code == "ERR_UNAUTHORIZED"

    # Verify session A was NOT approved and remains in reviewed status
    assert db_state["exam_sessions"][0]["status"] == "reviewed"
    assert db_state["exam_sessions"][0].get("approved_at") is None
