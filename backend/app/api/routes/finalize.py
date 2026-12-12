"""Finalize & Content Lock API Endpoints (TASK-305).

Exposes:
- POST /api/sessions/{session_id}/finalize/approve: Final approval and content lock
- POST /api/sessions/{session_id}/finalize/shuffle: Persist a reviewed exam shuffle
- POST /api/sessions/{session_id}/finalize/reopen-review: Undo the shuffle to go back to review
- GET  /api/sessions/{session_id}/finalize/matrix: Answers matrix cross-check
"""

import logging
from typing import cast
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.api.dependencies import assert_ownership, get_current_user, get_service_db, get_user_db
from app.core.config import settings
from app.models.exam_bank import (
    BankApproveRequest,
    BankMatrixResponse,
    BankPreviewResponse,
    FinalizeReceipt,
)
from app.models.schemas import (
    AnswersMatrixResponse,
    CurrentUser,
    FinalizeApproveResponse,
    PreviewSnapshotResponse,
    ReviewDomainException,
)
from app.services.exam_bank import require_exam_bank_rehearsal
from app.services.finalize.repository import FinalizeRepository
from app.services.finalize.service import FinalizeService
from app.services.shuffler.schemas import FinalizeShuffleResponse

logger = logging.getLogger(__name__)

router = APIRouter()


def _get_finalize_service_db(request: Request) -> Client:
    override = request.app.dependency_overrides.get(get_service_db)
    if override is not None:
        return cast(Client, override())
    return get_service_db()


def validate_session_uuid(session_id: str) -> str:
    """Pre-validate session_id format to prevent PostgREST 22P02 unhandled HTTP 500 at assert_ownership (F18)."""
    try:
        val = UUID(session_id)
        if str(val) != session_id.lower():
            raise ValueError("UUID representation mismatch")
    except (ValueError, AttributeError):
        raise ReviewDomainException(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="ERR_INVALID_SESSION_ID",
            detail=f"Mã phiên làm việc '{session_id}' không đúng định dạng UUID",
        )
    return session_id


@router.post(
    "/{session_id}/finalize/shuffle",
    response_model=FinalizeShuffleResponse,
    status_code=status.HTTP_200_OK,
    summary="Shuffle and finalize reviewed exam versions",
    description="Hoán vị xác định từ dữ liệu canonical của phiên reviewed; ghi nguyên tử trước khi trả kết quả.",
)
async def finalize_shuffle_endpoint(
    session_id: str = Depends(validate_session_uuid),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
    writer_db: Client = Depends(get_service_db),
) -> FinalizeShuffleResponse:
    await run_in_threadpool(assert_ownership, "exam_sessions", session_id, current_user.id, db=db)
    return await FinalizeService(db, writer_repo=FinalizeRepository(writer_db)).shuffle_session(
        session_id, current_user.id
    )


@router.post(
    "/{session_id}/finalize/reopen-review",
    status_code=status.HTTP_200_OK,
    summary="Go back to review before approval",
    description="Huỷ kết quả trộn đề của phiên chưa phê duyệt để quay lại bước kiểm duyệt.",
)
async def finalize_reopen_review_endpoint(
    response: Response,
    session_id: str = Depends(validate_session_uuid),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
    writer_db: Client = Depends(get_service_db),
) -> dict[str, object]:
    await run_in_threadpool(assert_ownership, "exam_sessions", session_id, current_user.id, db=db)
    response.headers["Cache-Control"] = "private, no-store"
    return await FinalizeService(db, writer_repo=FinalizeRepository(writer_db)).reopen_review(
        session_id, current_user.id
    )


@router.post(
    "/{session_id}/finalize/approve",
    response_model=FinalizeReceipt | FinalizeApproveResponse,
    status_code=status.HTTP_200_OK,
    summary="Approve exam session and lock content (TASK-305)",
    description=(
        "Duyệt và khóa nội dung phiên đề. Luồng Bank yêu cầu preview_revision "
        "từ bản xem trước và trả kết quả duyệt đã lưu."
    ),
)
async def finalize_approve_endpoint(
    request: Request,
    response: Response,
    payload: BankApproveRequest | None = None,
    session_id: str = Depends(validate_session_uuid),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> FinalizeReceipt | FinalizeApproveResponse:
    """Approve an exam session and lock contents."""
    await run_in_threadpool(assert_ownership, "exam_sessions", session_id, current_user.id, db=db)

    if not settings.EXT04_REHEARSAL_ENABLED:
        if payload is not None:
            raise ReviewDomainException(503, "ERR_EXT04_UNAVAILABLE", "Bank approval is not available")
        return await FinalizeService(db).approve_session(session_id, current_user.id)

    if payload is None:
        raise ReviewDomainException(422, "ERR_FINALIZE_PREVIEW_REQUIRED", "Tải bản xem trước để duyệt")
    try:
        writer_db = await run_in_threadpool(_get_finalize_service_db, request)
    except RuntimeError as exc:
        raise ReviewDomainException(503, "ERR_EXT04_UNAVAILABLE", "Bank writer is not available") from exc

    response.headers["Cache-Control"] = "private, no-store"
    service = FinalizeService(db, writer_repo=FinalizeRepository(writer_db), provenance_db=writer_db)
    return await service.approve_bank_session(session_id, current_user.id, payload.preview_revision)


@router.get(
    "/{session_id}/finalize/matrix",
    response_model=BankMatrixResponse | AnswersMatrixResponse,
    status_code=status.HTTP_200_OK,
    summary="Get cross-version answers matrix (TASK-305)",
    description=(
        "Truy xuất bảng ma trận đối soát đáp án của tất cả các đề sau hoán vị. "
        "Đọc answer_keys đầy đủ và hợp lệ; trả lỗi 409 nếu dữ liệu không nhất quán."
    ),
)
async def finalize_matrix_endpoint(
    response: Response,
    session_id: str = Depends(validate_session_uuid),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> AnswersMatrixResponse:
    """Retrieve the answers matrix across all exam versions."""
    await run_in_threadpool(assert_ownership, "exam_sessions", session_id, current_user.id, db=db)
    response.headers["Cache-Control"] = "no-store"

    service = FinalizeService(db)
    if settings.EXT04_REHEARSAL_ENABLED:
        return await service.get_bank_matrix(session_id, current_user.id)
    return await service.get_answers_matrix(session_id, current_user.id)


@router.get(
    "/{session_id}/finalize/preview",
    response_model=BankPreviewResponse | PreviewSnapshotResponse,
    status_code=status.HTTP_200_OK,
    summary="Get post-shuffle pre-approval preview projection (W4-MVP-05)",
    description=(
        "Truy xuất ảnh chiếu xem trước toàn bộ các phiên bản đề thi sau hoán vị trước khi phê duyệt. "
        "Bao gồm thứ tự câu hiển thị (1..M), thứ tự phương án A-D sau xáo trộn, đáp án đúng hiển thị, "
        "lời giải chi tiết đã đồng bộ nhãn đáp án, và ma trận đối soát đáp án chéo giữa các mã đề."
    ),
)
async def finalize_preview_endpoint(
    request: Request,
    response: Response,
    session_id: str = Depends(validate_session_uuid),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> PreviewSnapshotResponse:
    """Retrieve the post-shuffle display preview projection across all versions."""
    await run_in_threadpool(assert_ownership, "exam_sessions", session_id, current_user.id, db=db)
    response.headers["Cache-Control"] = "no-store"

    service = FinalizeService(db, provenance_db_provider=lambda: _get_finalize_service_db(request))
    if settings.EXT04_REHEARSAL_ENABLED:
        return await service.get_bank_preview(session_id, current_user.id)
    return await service.get_preview_snapshot(session_id, current_user.id)


@router.get(
    "/{session_id}/finalize/receipt",
    response_model=FinalizeReceipt,
    dependencies=[Depends(require_exam_bank_rehearsal)],
)
def finalize_receipt_endpoint(
    response: Response,
    current_user: CurrentUser = Depends(get_current_user),
    session_id: str = Depends(validate_session_uuid),
    db: Client = Depends(get_user_db),
) -> FinalizeReceipt:
    response.headers["Cache-Control"] = "private, no-store"
    return FinalizeRepository(db).fetch_bank_receipt(session_id)
