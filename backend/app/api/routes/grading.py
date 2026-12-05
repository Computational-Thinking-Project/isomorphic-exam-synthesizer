"""Read-only grading endpoints for an approved exam session."""

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.api.dependencies import get_current_user, get_user_db
from app.core.config import settings
from app.core.database import get_service_role_client
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.exporter.bundle_models import ApprovedExportSnapshot
from app.services.exporter.omr_sheet import omr_code_mapping
from app.services.exporter.private_service import user_snapshot_loader
from app.services.grading import (
    GradingBatch,
    GradingResult,
    GradingSession,
    GradingVersion,
    grade_pages,
)

router = APIRouter()
MAX_BODY_BYTES = 256 * 1024


def load_grading_snapshot(db: Client, session_id: str, user_id: str) -> ApprovedExportSnapshot:
    try:
        # As in Export, the privileged client is scoped to generation provenance.
        provenance_db = (
            get_service_role_client() if settings.SUPABASE_SERVICE_ROLE_KEY.get_secret_value()
            else None
        )
        return user_snapshot_loader(
            db, provenance_db=provenance_db, require_legacy_round=True,
            bank_enabled=settings.EXT04_REHEARSAL_ENABLED,
        )(session_id, user_id)
    except ReviewDomainException:
        raise
    except Exception as exc:
        raise ReviewDomainException(
            503, "ERR_GRADING_UNAVAILABLE", "Chưa thể đọc dữ liệu lượt đã duyệt"
        ) from exc


@router.get("/{session_id}/grading", response_model_exclude_none=True)
def get_grading_session(
    session_id: str,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> GradingSession:
    snapshot = load_grading_snapshot(db, session_id, user.id)
    response.headers["Cache-Control"] = "no-store"
    codes = omr_code_mapping(version.code for version in snapshot.versions)
    return GradingSession(
        title=snapshot.title,
        revision=snapshot.revision,
        versions=[
            GradingVersion(
                code=version.code,
                question_count=len(version.questions),
                omr_code=codes[version.code] if codes[version.code] != version.code else None,
            )
            for version in snapshot.versions
        ],
    )


async def read_grading_batch(request: Request) -> GradingBatch:
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY_BYTES:
            raise ReviewDomainException(413, "ERR_GRADING_BODY_TOO_LARGE", "Dữ liệu đợt chấm quá lớn")
        body.extend(chunk)
    try:
        return GradingBatch.model_validate_json(body)
    except ValidationError as exc:
        # Do not echo student IDs or raw request values in validation errors.
        raise ReviewDomainException(
            422, "ERR_GRADING_BATCH_INVALID", "Dữ liệu đợt chấm không đúng định dạng"
        ) from exc


@router.post("/{session_id}/grading")
async def submit_grading_batch(
    session_id: str,
    request: Request,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> GradingResult:
    batch = await read_grading_batch(request)
    snapshot = await run_in_threadpool(load_grading_snapshot, db, session_id, user.id)
    if snapshot.revision != batch.revision:
        raise ReviewDomainException(
            409, "ERR_GRADING_REVISION_CHANGED", "Dữ liệu lượt đã đổi. Hãy tải lại thông tin lượt"
        )
    response.headers["Cache-Control"] = "no-store"
    return grade_pages(snapshot, batch)
