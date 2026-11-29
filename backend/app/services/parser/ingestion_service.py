"""Ingestion Service for Atomic Database Replacement (TASK-202)."""

import asyncio
import logging
import re
from typing import Any, Dict, List, Optional, cast
from uuid import UUID

import httpcore
import httpx
from fastapi import HTTPException, status
from postgrest.exceptions import APIError
from supabase import Client

from app.models.schemas import ParsedQuestionItem

logger = logging.getLogger(__name__)

POSTGRES_SQLSTATE_PATTERN = re.compile(r"^[0-9A-Z]{5}$")
GATEWAY_HTTP_STATUS_CODES = {"500", "502", "503", "504"}
POSTGRES_NON_ROLLBACK_SQLSTATE_PREFIXES = ("08",)
POSTGRES_NON_ROLLBACK_SQLSTATES = {"40003"}

NETWORK_TIMEOUT_EXCEPTIONS: tuple[type[BaseException], ...] = (
    httpx.TimeoutException,
    httpcore.TimeoutException,
    TimeoutError,
)

NETWORK_TRANSPORT_EXCEPTIONS: tuple[type[BaseException], ...] = (
    httpx.TransportError,
    httpx.NetworkError,
    httpx.ProtocolError,
    httpcore.NetworkError,
    httpcore.ProtocolError,
    ConnectionError,
)


def is_network_timeout(exc: BaseException) -> bool:
    """Check if exception or any nested cause/context represents a network timeout."""
    seen: set[int] = set()
    cur: Optional[BaseException] = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        if isinstance(cur, NETWORK_TIMEOUT_EXCEPTIONS):
            return True
        cur = getattr(cur, "__cause__", None) or getattr(cur, "__context__", None)
    err_lower = str(exc).lower()
    return "timeout" in err_lower or "timed out" in err_lower


def is_network_transport(exc: BaseException) -> bool:
    """Check if exception or any nested cause/context represents a network transport or disconnection error."""
    seen: set[int] = set()
    cur: Optional[BaseException] = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        if isinstance(cur, NETWORK_TRANSPORT_EXCEPTIONS):
            return True
        cur = getattr(cur, "__cause__", None) or getattr(cur, "__context__", None)
    err_lower = str(exc).lower()
    transport_indicators = (
        "disconnected",
        "connection reset",
        "connection closed",
        "connection error",
        "transport error",
        "remote protocol",
        "remoteprotocolerror",
        "read error",
        "readerror",
        "network error",
        "broken pipe",
    )
    return any(ind in err_lower for ind in transport_indicators)


def is_database_rollback_evidence(exc: BaseException) -> bool:
    """Check if there is concrete evidence that PostgreSQL engine aborted and rolled back the transaction.

    Requires a genuine 5-character PostgreSQL SQLSTATE (e.g. 'P0001', '23505', '42501', '22023').
    Explicitly excludes:
    - Intermediate gateway errors (HTTP 500, 502, 503, 504)
    - Non-JSON responses (HTML gateway pages wrapped by postgrest SDK with 'JSON could not be generated')
    - PostgreSQL Class 08 Connection Exceptions (e.g. '08006', '08007' transaction resolution unknown)
      and '40003' where transaction completion status is uncertain mid-flight
    - Unverified runtime exceptions.
    """
    seen: set[int] = set()
    cur: Optional[BaseException] = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        if isinstance(cur, APIError):
            msg = getattr(cur, "message", None)
            if msg == "JSON could not be generated":
                return False

            code = getattr(cur, "code", None)
            if not code:
                return False

            code_str = str(code).strip().upper()
            # Gateway HTTP status codes (3 digits) are NOT PostgreSQL SQLSTATEs
            if code_str in GATEWAY_HTTP_STATUS_CODES:
                return False

            # HTML content in details indicates an intermediate reverse proxy / gateway error response
            details = str(getattr(cur, "details", "") or "").lower()
            if "<html>" in details or "<head>" in details or "<!doctype" in details:
                return False

            # Normalize 4-digit codes starting with 8 (e.g. integer 8006 or 8007)
            padded_code = (
                code_str.zfill(5)
                if (code_str.isdigit() and len(code_str) == 4 and code_str.startswith("8"))
                else code_str
            )

            # PostgreSQL Class 08 (Connection Exceptions, e.g. 08006, 08007) and 40003 indicate
            # connection loss or unknown transaction resolution mid-flight; client cannot confirm rollback.
            if any(
                padded_code.startswith(prefix) for prefix in POSTGRES_NON_ROLLBACK_SQLSTATE_PREFIXES
            ) or (padded_code in POSTGRES_NON_ROLLBACK_SQLSTATES):
                return False

            # Genuine PostgreSQL SQLSTATE is strictly a 5-character alphanumeric code
            return bool(POSTGRES_SQLSTATE_PATTERN.match(padded_code))

        cur = getattr(cur, "__cause__", None) or getattr(cur, "__context__", None)

    return False


async def apply_pdf_ingest(
    db: Client,
    session_id: str,
    actor_id: str,
    operation_id: UUID,
    revision: UUID,
    *,
    file_sha256: str | None = None,
    questions: list[ParsedQuestionItem] | None = None,
) -> dict[str, Any]:
    params = {
        "p_session_id": session_id,
        "p_actor_id": actor_id,
        "p_operation_id": str(operation_id),
        "p_expected_revision": str(revision),
        "p_file_sha256": file_sha256,
        "p_questions": [q.model_dump() for q in questions] if questions is not None else None,
    }
    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(lambda: db.rpc("apply_pdf_ingest", params).execute()),
            timeout=12,
        )
    except APIError as exc:
        if str(exc.code) == "P0002":
            raise HTTPException(404, "Session not found") from None
        logger.warning("PDF ingest RPC returned a database error.")
        raise HTTPException(503, "Could not verify PDF ingestion outcome") from None
    except TimeoutError:
        raise HTTPException(504, "Could not verify PDF ingestion outcome") from None
    except Exception:
        logger.warning("PDF ingest RPC transport unavailable.")
        raise HTTPException(503, "Could not verify PDF ingestion outcome") from None
    if not isinstance(result.data, dict):
        raise HTTPException(503, "Could not verify PDF ingestion outcome")
    return cast(dict[str, Any], result.data)


async def replace_source_questions_atomically(
    db: Client,
    session_id: str,
    questions: List[ParsedQuestionItem],
) -> List[Dict[str, Any]]:
    """Atomically replace source questions for an exam session.

    Uses PostgreSQL Stored Procedure `replace_source_questions` (Method 2A) to ensure
    100% database ACID atomicity (Zero orphaned data on failure).
    Fails fast without client-side mutations if RPC is unavailable, guaranteeing Zero Cloud Mutation.
    """
    payload: List[Dict[str, Any]] = [
        {
            "question_no": q.question_no,
            "raw_content": q.raw_content,
            "options": q.options,
            "correct_key": q.correct_key,
            "solution_md": q.solution_md,
            "has_missing_answer": q.has_missing_answer,
            "has_security_warning": q.has_security_warning,
        }
        for q in questions
    ]

    try:
        # Method 2A: Atomic RPC Stored Procedure execution in threadpool to prevent event loop blocking
        rpc_builder = db.rpc(
            "replace_source_questions",
            {"p_session_id": session_id, "p_questions": payload},
        )
        rpc_res = await asyncio.to_thread(rpc_builder.execute)

        if not (rpc_res.data and isinstance(rpc_res.data, dict) and rpc_res.data.get("success")):
            logger.error(
                "RPC replace_source_questions returned unexpected response for session %s: %s",
                session_id,
                rpc_res.data,
            )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database atomic replacement failed: unexpected RPC response",
            )

        logger.info(
            "Successfully executed atomic RPC replace_source_questions for session %s",
            session_id,
        )
    except HTTPException:
        raise
    except Exception as exc:
        err_msg = str(exc)
        err_lower = err_msg.lower()
        logger.error("RPC replace_source_questions failed for session %s: %s", session_id, exc)
        code = str(getattr(exc, "code", "") or "").strip().upper()

        if "ARTIFACT_SOURCE_LOCKED" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="ARTIFACT_SOURCE_LOCKED",
            ) from exc

        if (
            code == "42501"
            or "42501" in err_msg
            or "access denied" in err_lower
            or "unauthorized" in err_lower
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied or session ownership mismatch",
            ) from exc
        if code == "22023" or "22023" in err_msg or "draft" in err_lower:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot ingest questions: session is not in draft status",
            ) from exc
        if code == "P0002" or "p0002" in err_lower or "not found" in err_lower:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session not found",
            ) from exc

        # 4. Network Timeout (504): Commit status is uncertain
        if is_network_timeout(exc):
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=(
                    "Database atomic replacement status is uncertain due to network timeout. "
                    "The transaction may have completed. Please verify session state before retrying."
                ),
            ) from exc

        # 5. Network Disconnection / Lost Response / Transport Error (504): Commit status is uncertain
        if is_network_transport(exc):
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=(
                    "Database atomic replacement status is uncertain due to network communication error. "
                    "The transaction may have completed. Please verify session state before retrying."
                ),
            ) from exc

        # 6. Confirmed Database Execution Failure with Rollback Evidence (500)
        if is_database_rollback_evidence(exc):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database atomic replacement failed and was rolled back.",
            ) from exc

        # 7. Unverified / Unexpected Failure without DB Evidence (500):
        # Do not falsely affirm that the transaction was rolled back.
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database atomic replacement failed. Please verify session state before retrying.",
        ) from exc

    # Query and return the newly inserted records in threadpool
    # If the fetch fails, do not report an ingestion failure to caller since the RPC transaction committed.
    try:
        fetch_builder = (
            db.table("source_questions")
            .select("*")
            .eq("session_id", session_id)
            .order("question_no", desc=False)
        )
        fetch_res = await asyncio.to_thread(fetch_builder.execute)
        return cast(List[Dict[str, Any]], fetch_res.data or [])
    except Exception as fetch_exc:
        logger.warning(
            "RPC succeeded but failed to fetch newly inserted source_questions for session %s: %s",
            session_id,
            fetch_exc,
        )
        return [
            {
                "session_id": session_id,
                "question_no": q.question_no,
                "raw_content": q.raw_content,
                "options": q.options,
                "correct_key": q.correct_key,
                "solution_md": q.solution_md,
                "has_missing_answer": q.has_missing_answer,
                "has_security_warning": q.has_security_warning,
            }
            for q in questions
        ]


# Alias for backward compatibility
is_confirmed_rollback = is_database_rollback_evidence


async def trigger_blueprint_pipeline(
    session_id: str,
    questions: List[Dict[str, Any]],
    db: Optional[Any] = None,
) -> None:
    """Retired ingest hook, retained as a no-op for callers during rollout.

    ADR-0001 requires persisted confirmation before canonical production. An old
    caller can hold stale source IDs after another import or confirmation; it must
    never write fallback rows or obtain a service-role client. Canonical work is
    scheduled by confirm_source_flow / retry_source_artifacts instead.
    """


