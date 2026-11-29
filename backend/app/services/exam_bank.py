"""PostgREST boundary for the EXT-04 rehearsal RPCs."""

from typing import Any

from httpx import HTTPError
from postgrest.exceptions import APIError
from supabase import Client

from app.core.config import settings
from app.models.schemas import ReviewDomainException

_ERROR_STATUS = {
    "ERR_SESSION_NOT_FOUND": 404,
    "ERR_BANK_ITEM_NOT_FOUND": 404,
    "ERR_FINALIZE_RECEIPT_NOT_FOUND": 404,
    "ERR_AUTH_REQUIRED": 403,
    "ERR_SESSION_LOCKED": 423,
    "ERR_SESSION_BUSY_GENERATING": 409,
    "ERR_REVIEW_OPERATION_ACTIVE": 409,
    "ERR_BANK_CAPACITY_EXCEEDED": 409,
    "ERR_BANK_TARGET_INVALID": 409,
    "ERR_FINALIZE_RECEIPT_UNAVAILABLE": 409,
    "ERR_FINALIZE_PREVIEW_STALE": 409,
    "ERR_INVALID_SESSION_STATE": 409,
    "REVIEW_SOURCE_MISMATCH": 409,
    "ERR_NOT_ALL_QUESTIONS_APPROVED": 409,
    "ERR_INCONSISTENT_ANSWER_KEYS": 409,
    "ERR_CONFIG_NOT_FOUND": 409,
    "ERR_CONFIG_AMBIGUOUS": 409,
    "ERR_VERSIONS_NOT_FINALIZED": 409,
    "ERR_QUESTION_REGENERATING": 409,
    "ERR_BANK_INPUT_INVALID": 422,
}


def require_exam_bank_rehearsal() -> None:
    if not settings.EXT04_REHEARSAL_ENABLED:
        raise ReviewDomainException(404, "ERR_EXT04_UNAVAILABLE", "Bank is not available")


def exam_bank_rpc(db: Client, name: str, params: dict[str, Any]) -> dict[str, Any]:
    data = _call_rpc(db, name, params)
    if not isinstance(data, dict):
        raise ReviewDomainException(503, "ERR_EXT04_UNAVAILABLE", "Bank response is unavailable")
    return data


def delete_bank_draft(db: Client, session_id: str) -> None:
    # PostgREST returns no JSON object when the database function RETURNS void.
    _call_rpc(db, "delete_draft_session", {"p_session_id": session_id})


def _call_rpc(db: Client, name: str, params: dict[str, Any]) -> Any:
    try:
        return db.rpc(name, params).execute().data
    except APIError as exc:
        code = exc.message or ""
        status = _ERROR_STATUS.get(code)
        if status is None:
            raise ReviewDomainException(
                503, "ERR_EXT04_UNAVAILABLE", "Bank data is not available"
            ) from exc
        raise ReviewDomainException(status, code, code) from exc
    except HTTPError as exc:
        raise ReviewDomainException(
            503, "ERR_EXT04_UNAVAILABLE", "Bank data is not available"
        ) from exc
