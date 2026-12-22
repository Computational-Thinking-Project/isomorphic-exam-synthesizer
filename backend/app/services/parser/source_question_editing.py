"""Trusted, revision-guarded source writes without AI or artifact side effects."""

import asyncio
from typing import Any
from uuid import UUID

from pydantic import ValidationError

from app.core.config import settings
from app.models.question_type import question_type
from app.models.schemas import (
    ReviewDomainException,
    SourceQuestionUpdateRequest,
    SourceQuestionUpdateResponse,
    SourceWriteReconcileResponse,
)
from app.services.blueprint.adapters import resolve_answer_key
from app.services.blueprint.common import ToolError
from app.services.parser.pdf_parser import _MATH_CLOSERS, _MATH_DELIMITER, _math_content_error
from app.services.parser.utils import check_prompt_injection, normalize_unicode_nfc


def source_write_rpc(db: Any, name: str, params: dict[str, Any]) -> dict[str, Any]:
    """Synchronous worker call. Async callers must offload the whole operation."""
    try:
        result = db.rpc(name, params).execute().data
    except Exception as exc:
        # Inspect only for classification; never expose SQL, content or credentials.
        from app.services.parser.ingestion_service import is_network_timeout, is_network_transport

        code = str(getattr(exc, "code", ""))
        message = str(getattr(exc, "message", ""))
        if code == "P0002" or message == "ARTIFACT_NOT_FOUND":
            raise ReviewDomainException(404, "ERR_SOURCE_NOT_FOUND", "Source not found") from None
        if message in {"ARTIFACT_SOURCE_LOCKED", "ERR_SOURCE_REVISION_CONFLICT"}:
            raise ReviewDomainException(409, message, message) from None
        if code == "22023":
            raise ReviewDomainException(422, "ERR_SOURCE_INVALID", "Invalid source content") from None
        if is_network_timeout(exc) or is_network_transport(exc):
            raise ReviewDomainException(504, "ERR_SOURCE_WRITE_UNKNOWN", "Could not verify source write outcome") from None
        raise ReviewDomainException(503, "ERR_SOURCE_WRITE_UNAVAILABLE", "Could not verify source write outcome") from None
    if not isinstance(result, dict):
        raise ReviewDomainException(503, "ERR_SOURCE_WRITE_UNKNOWN", "Could not verify source write outcome")
    return result


def _invalid() -> ReviewDomainException:
    return ReviewDomainException(422, "ERR_SOURCE_INVALID", "Invalid source content")


def prepare_source_edit(payload: SourceQuestionUpdateRequest) -> tuple[dict[str, Any], bool]:
    stem = normalize_unicode_nfc(payload.raw_content)
    options = {key: normalize_unicode_nfc(value) for key, value in payload.options.model_dump().items()}
    fields = [stem, *options.values()]
    if not stem.strip() or len(stem) > 12000 or any(not text.strip() or "\x00" in text for text in fields):
        raise _invalid()
    try:
        kind = question_type(options, payload.correct_key)
        if kind == "single_choice":
            resolve_answer_key(payload.correct_key, [options[key] for key in "ABCD"])
        elif not settings.QUESTION_TYPES_ENABLED:
            raise _invalid()
        elif len({value.strip() for value in options.values()}) != len(options):
            raise _invalid()
    except (ToolError, ValueError):
        raise _invalid() from None
    # Reuse existing deterministic math checks only. Markdown, links and plain
    # text do not inherit the PDF extraction/output profile.
    for text in fields:
        closer = None
        start = 0
        for match in _MATH_DELIMITER.finditer(text):
            delimiter = match.group()
            if closer is None:
                if delimiter not in _MATH_CLOSERS:
                    raise _invalid()
                closer = _MATH_CLOSERS[delimiter]
            elif delimiter == closer:
                if _math_content_error(text[start:match.start()]):
                    raise _invalid()
                closer = None
            else:
                raise _invalid()
            start = match.end()
        if closer is not None:
            raise _invalid()
    return {"raw_content": stem, "options": options, "correct_key": payload.correct_key}, any(
        check_prompt_injection(text) for text in fields
    )


def validate_persisted_rows(rows: Any, session_id: str) -> list[dict[str, Any]]:
    if not isinstance(rows, list):
        raise ValueError("Invalid persisted rows")
    ids = set()
    numbers = set()
    for row in rows:
        if not isinstance(row, dict) or str(row.get("session_id")) != session_id:
            raise ValueError("Invalid persisted row")
        UUID(str(row.get("id")))
        number = row.get("question_no")
        if type(number) is not int or number <= 0 or number in numbers or row["id"] in ids:
            raise ValueError("Invalid persisted identity")
        if not isinstance(row.get("raw_content"), str) or not isinstance(row.get("options"), (dict, list)):
            raise ValueError("Invalid persisted content")
        if not isinstance(row.get("correct_key"), str):
            raise ValueError("Invalid persisted answer")
        if "solution_md" not in row or (row["solution_md"] is not None and not isinstance(row["solution_md"], str)):
            raise ValueError("Invalid persisted solution")
        if any(type(row.get(key)) is not bool for key in ("has_missing_answer", "has_security_warning")):
            raise ValueError("Invalid persisted flags")
        ids.add(row["id"])
        numbers.add(number)
    return rows


async def update_source_question(db: Any, session_id: UUID, actor_id: str, question_id: UUID,
                                 payload: SourceQuestionUpdateRequest) -> SourceQuestionUpdateResponse:
    question, warning = prepare_source_edit(payload)
    result = await asyncio.to_thread(source_write_rpc, db, "update_source_question", {
        "p_session_id": str(session_id), "p_actor_id": actor_id, "p_question_id": str(question_id),
        "p_expected_source_revision": str(payload.source_revision), "p_question": question,
        "p_has_security_warning": warning,
    })
    try:
        response = SourceQuestionUpdateResponse.model_validate(result)
        validate_persisted_rows([response.question], str(session_id))
        if response.session_id != session_id or response.question["id"] != str(question_id):
            raise ValueError("Mismatched response")
        return response
    except (ValidationError, ValueError, TypeError, KeyError):
        raise ReviewDomainException(503, "ERR_SOURCE_WRITE_UNKNOWN", "Could not verify source write outcome") from None


async def reconcile_source_write(db: Any, session_id: UUID, actor_id: str,
                                 revision: UUID) -> SourceWriteReconcileResponse:
    result = await asyncio.to_thread(source_write_rpc, db, "fence_source_write", {
        "p_session_id": str(session_id), "p_actor_id": actor_id,
        "p_expected_source_revision": str(revision),
    })
    try:
        response = SourceWriteReconcileResponse.model_validate(result)
        validate_persisted_rows(response.source_questions, str(session_id))
        if response.session_id != session_id:
            raise ValueError("Mismatched session")
        return response
    except (ValidationError, ValueError, TypeError, KeyError):
        raise ReviewDomainException(503, "ERR_SOURCE_WRITE_UNKNOWN", "Could not verify source write outcome") from None
