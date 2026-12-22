"""EXT-02 Step 7: call reuse_session_source (migration 028c) with the caller's client.

Used by ``POST /api/exam-bank/{bank_item_id}/reuse``. The Bank tables come from EXT-04; while
they are absent a request that names a Bank item fails with ``ERR_BANK_UNAVAILABLE``.
"""

from typing import Literal, Protocol
from uuid import UUID

from postgrest.exceptions import APIError
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.generation_config import GenerationMode
from app.models.question_type import MAX_QUESTIONS


class ReuseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_session_id: UUID | None = None
    bank_item_id: UUID | None = None
    source_type: Literal["original", "version"]
    source_version_id: UUID | None = None
    generation_mode: GenerationMode
    idempotency_key: str = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def _source_is_named(self) -> "ReuseRequest":
        if (self.source_type == "version") != (self.source_version_id is not None):
            raise ValueError("source_version_id is required exactly for source_type 'version'")
        if self.source_session_id is None and self.bank_item_id is None:
            raise ValueError("source_session_id or bank_item_id is required")
        return self


class ReuseSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: Literal["original", "version"]
    source_session_id: UUID
    source_version_id: UUID | None
    new_source_order: list[int]
    # Present when the new draft is linked to a Bank item (default save target).
    bank_item_id: UUID | None = None


class ReuseResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    success: Literal[True]
    replayed: bool
    session_id: UUID
    status: Literal["draft"]
    next_step: Literal["confirm_source", "analysis", "stage2_config"]
    generation_mode: GenerationMode
    question_count: int = Field(ge=1, le=MAX_QUESTIONS)
    source: ReuseSource


class ReuseError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class _RpcClient(Protocol):
    def rpc(self, fn: str, params: dict[str, object]) -> object: ...


_BUSINESS_ERRORS: tuple[tuple[str, int, str], ...] = (
    ("ERR_IDEMPOTENCY_CONFLICT", 409, "The idempotency key was used with a different request."),
    ("ERR_SOURCE_NOT_APPROVED", 409, "Only an approved round can be reused."),
    ("ERR_SOURCE_NOT_READY", 422, f"The source must have 1-{MAX_QUESTIONS} questions."),
    ("ERR_REUSE_INVALID", 422, "Invalid reuse request."),
    ("ERR_BANK_UNAVAILABLE", 503, "The exam bank is not available yet."),
    ("ERR_BANK_ITEM_NOT_FOUND", 404, "Bank item not found."),
    ("ERR_BANK_CAPACITY_EXCEEDED", 409, "The bank item has no free version code."),
)


def _error(exc: APIError) -> ReuseError:
    code = str(getattr(exc, "code", "") or "").upper()
    message = str(getattr(exc, "message", "") or "")
    for prefix, status_code, text in _BUSINESS_ERRORS:
        if message.startswith(prefix):
            return ReuseError(status_code, prefix, text)
    if code == "P0002":
        return ReuseError(404, "ERR_NOT_FOUND", "Session or version not found.")
    if code == "42501":
        return ReuseError(403, "ERR_FORBIDDEN", "Access denied.")
    return ReuseError(500, "ERR_REUSE_STORAGE_FAILURE", "Reuse could not be processed.")


def reuse_source(db: _RpcClient, request: ReuseRequest) -> ReuseResult:
    """Create (or replay) the draft session for a reuse request; the RPC owns the transaction."""
    params: dict[str, object] = {
        "p_source_session_id": str(request.source_session_id) if request.source_session_id else None,
        "p_source_type": request.source_type,
        "p_source_version_id": str(request.source_version_id) if request.source_version_id else None,
        "p_generation_mode": request.generation_mode,
        "p_idempotency_key": request.idempotency_key,
    }
    if request.bank_item_id is not None:
        params["p_bank_item_id"] = str(request.bank_item_id)
    try:
        data = db.rpc("reuse_session_source", params).execute().data  # type: ignore[attr-defined]
    except APIError as exc:
        raise _error(exc) from exc
    try:
        result = ReuseResult.model_validate(data)
    except ValueError as exc:
        raise ReuseError(500, "ERR_REUSE_STORAGE_FAILURE", "Reuse could not be processed.") from exc
    if (
        (request.source_session_id is not None
         and result.source.source_session_id != request.source_session_id)
        or (request.bank_item_id is not None and result.source.bank_item_id != request.bank_item_id)
        or result.source.source_type != request.source_type
        or result.source.source_version_id != request.source_version_id
        or result.generation_mode != request.generation_mode
        or len(result.source.new_source_order) != result.question_count
    ):
        raise ReuseError(500, "ERR_REUSE_STORAGE_FAILURE", "Reuse receipt does not match the request.")
    return result
