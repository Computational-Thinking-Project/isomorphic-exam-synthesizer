"""Review orchestration over durable owner/worker RPC receipts.

AI execution is outside the transaction and session lock. Committed permits are
never refunded. TASK-301 publishes the confirmed source/canonical artifacts.
"""

import asyncio
import logging
import weakref
from collections.abc import Iterable
from typing import Any, Callable
from uuid import UUID, uuid4

from pydantic import ValidationError
from supabase import Client

from app.models.schemas import (
    RegeneratedQuestionResponse,
    ReviewAcquireUnavailableError,
    ReviewActionResponse,
    ReviewDomainException,
    ReviewProgressResponse,
    ReviewReasonCode,
    ReviewRecoveryResponse,
    ReviewSnapshotResponse,
    RollbackErrorCode,
    canonicalize_review_reasons,
)
from app.services.observability.regeneration import event, operation_scope, safe_code
from app.services.review.receipts import ReservationReceipt, completion_receipt
from app.services.review.repository import ReviewRepository
from app.services.review.validation import frozen_inputs, validate_candidate

logger = logging.getLogger(__name__)


class SessionLockRegistry:
    """Local contention optimization; the DB remains the cross-worker authority."""

    def __init__(self) -> None:
        self._locks: weakref.WeakValueDictionary[UUID, asyncio.Lock] = weakref.WeakValueDictionary()

    def get_lock(self, session_id: UUID) -> asyncio.Lock:
        lock = self._locks.get(session_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[session_id] = lock
        return lock


session_lock_registry = SessionLockRegistry()


def action_key(value: str | None) -> UUID:
    if value is None:
        return uuid4()
    try:
        return UUID(value)
    except (ValueError, TypeError, AttributeError) as exc:
        raise ReviewDomainException(
            400, "ERR_INVALID_IDEMPOTENCY_KEY", "Idempotency-Key must be a UUID"
        ) from exc


def resource_ids(session_id: str, question_id: str | None = None) -> None:
    try:
        UUID(session_id)
        if question_id is not None:
            UUID(question_id)
    except (ValueError, TypeError, AttributeError) as exc:
        raise ReviewDomainException(
            400, "ERR_INVALID_RESOURCE_ID", "Resource IDs must be UUIDs"
        ) from exc


def failure_code(exc: Exception) -> str:
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return RollbackErrorCode.AI_TIMEOUT.value
    if isinstance(exc, ReviewAcquireUnavailableError):
        return RollbackErrorCode.PERMIT_UNAVAILABLE.value
    code = getattr(exc, "code", getattr(exc, "error_code", ""))
    codes = {
        "REVIEW_QUOTA_EXHAUSTED": RollbackErrorCode.QUOTA_EXHAUSTED,
        "REVIEW_ATTEMPT_EXHAUSTED": RollbackErrorCode.OPERATION_EXHAUSTED,
        "OPERATION_EXHAUSTED": RollbackErrorCode.OPERATION_EXHAUSTED,
        "REQUEST_BUDGET_EXHAUSTED": RollbackErrorCode.OPERATION_EXHAUSTED,
        "REVIEW_ATTEMPT_REPLAYED": RollbackErrorCode.ATTEMPT_REPLAYED,
        "REVIEW_PERMIT_UNCERTAIN": RollbackErrorCode.PERMIT_UNCERTAIN,
        "REVIEW_PERMIT_INVALID": RollbackErrorCode.PERMIT_UNAVAILABLE,
        "SOURCE_NOT_CONFIRMED": RollbackErrorCode.SOURCE_NOT_CONFIRMED,
        "ERR_SOURCE_NOT_CONFIRMED": RollbackErrorCode.SOURCE_NOT_CONFIRMED,
        "ERR_INVALID_PAYLOAD": RollbackErrorCode.AI_INVALID_OUTPUT,
        "BLUEPRINT_INVALID": RollbackErrorCode.AI_INVALID_OUTPUT,
        "PREVIOUS_VARIANT_MISMATCH": RollbackErrorCode.AI_INVALID_OUTPUT,
        "JOB_DEADLINE": RollbackErrorCode.AI_TIMEOUT,
        "API_TIMEOUT": RollbackErrorCode.AI_TIMEOUT,
        "VALIDATION_TIMEOUT": RollbackErrorCode.AI_TIMEOUT,
    }
    return codes.get(code, RollbackErrorCode.GENERATION_FAILED).value


def generation_error(exc: Exception) -> ReviewDomainException:
    if isinstance(exc, ReviewDomainException):
        return exc
    if isinstance(exc, ReviewAcquireUnavailableError):
        return ReviewDomainException(
            503, "ERR_AI_GATEWAY_PERMIT_FAILURE", "AI permit service unavailable"
        )
    code = getattr(exc, "code", "")
    if code in (
        "REVIEW_QUOTA_EXHAUSTED",
        "REVIEW_ATTEMPT_EXHAUSTED",
        "OPERATION_EXHAUSTED",
        "REQUEST_BUDGET_EXHAUSTED",
    ):
        return ReviewDomainException(
            429, "ERR_REVIEW_QUOTA_EXHAUSTED", "Review attempt quota exhausted"
        )
    if code in (
        "API_SERVICE_UNAVAILABLE",
        "API_RATE_LIMIT",
        "API_NO_AVAILABLE_KEYS",
        "GATEWAY_CLOSED",
    ):
        return ReviewDomainException(
            503, "ERR_AI_SERVICE_UNAVAILABLE", "AI service is temporarily unavailable"
        )
    if code == "REVIEW_ATTEMPT_REPLAYED":
        return ReviewDomainException(409, "ERR_ATTEMPT_REPLAYED", "Attempt already used")
    if code in ("REVIEW_PERMIT_UNCERTAIN", "REVIEW_PERMIT_INVALID"):
        return ReviewDomainException(
            502, "ERR_AI_GATEWAY_PERMIT_FAILURE", "AI permit could not be confirmed"
        )
    if code == "DB_UNAVAILABLE":
        return ReviewDomainException(
            503, "ERR_AI_GATEWAY_PERMIT_FAILURE", "AI permit service unavailable"
        )
    if code in (
        "SOURCE_NOT_CONFIRMED",
        "BLUEPRINT_INVALID",
        "PREVIOUS_VARIANT_MISMATCH",
        "REGENERATION_INPUT_INVALID",
    ):
        return ReviewDomainException(422, "ERR_INVALID_PAYLOAD", "Regeneration input invalid")
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)) or code in (
        "JOB_DEADLINE",
        "API_TIMEOUT",
        "VALIDATION_TIMEOUT",
    ):
        return ReviewDomainException(504, "ERR_AI_TIMEOUT", "Generation timed out")
    return ReviewDomainException(502, "ERR_AI_GENERATION_FAILED", "Generation failed")


class ReviewService:
    def __init__(
        self,
        db: Client,
        service_db: Client | None = None,
        ai_generator: Callable[..., Any] | None = None,
        allow_table_fallback: bool = False,
    ) -> None:
        self.db = db
        self.service_db = service_db
        self.repo = ReviewRepository(
            db, service_db=service_db, allow_table_fallback=allow_table_fallback
        )
        self.ai_generator = ai_generator

    async def check_session_guards(self, session_id: str) -> dict[str, Any]:
        resource_ids(session_id)
        meta = await self.repo.get_session_status_and_quota(session_id)
        if meta.get("status") == "generating" and not await self.repo.is_lazy_generation(session_id):
            raise ReviewDomainException(
                409, "ERR_SESSION_BUSY_GENERATING", "Session generation is in progress"
            )
        if meta.get("status") in ("approved", "exported") or meta.get("approved_at") is not None:
            raise ReviewDomainException(423, "ERR_SESSION_LOCKED", "Session is locked")
        return meta

    async def _question(self, session_id: str, question_id: str) -> None:
        resource_ids(session_id, question_id)
        if not await self.repo.verify_question_in_session(session_id, question_id):
            raise ReviewDomainException(
                404, "ERR_QUESTION_NOT_FOUND", "Question not found in this session"
            )

    def _result(self, reservation: ReservationReceipt) -> RegeneratedQuestionResponse:
        result = completion_receipt(
            reservation.settlement, str(reservation.session_id),
            str(reservation.question_id), reservation.operation_id,
        )
        try:
            candidate = validate_candidate(reservation.completion_candidate)
        except ReviewDomainException as exc:
            raise ReviewDomainException(
                503, "ERR_RESULT_UNAVAILABLE", "Committed candidate unavailable; retry with the same key"
            ) from exc
        return RegeneratedQuestionResponse(
            question_id=str(result.question_id), regenerated_from_id=str(result.previous_question_id),
            status="pending_review", content=candidate["stem_latex"], options=candidate["options"],
            correct_key=candidate["correct_key"], solution_md=candidate["solution_md"],
            validation_report=candidate["validation_report"],
        )

    async def recover(self, session_id: str) -> ReviewRecoveryResponse:
        resource_ids(session_id)
        async with session_lock_registry.get_lock(UUID(session_id)):
            await self.get_current_snapshot(session_id)
            count = await self.repo.recover_stale_operations(session_id)
            snapshot = await self.get_current_snapshot(session_id)
        return ReviewRecoveryResponse(
            recovered_count=count, snapshot=snapshot,
            has_active_operation=any(
                slot.candidate and slot.candidate.status == "regenerating"
                for version in snapshot.versions for slot in version.slots
            ),
        )

    async def _settle(self, reservation: ReservationReceipt, error_code: str) -> ReservationReceipt | None:
        sid, qid, op = (
            str(reservation.session_id),
            str(reservation.question_id),
            reservation.operation_id,
        )
        try:
            await self.repo.settle_failure(sid, qid, op, error_code)
            event("settle", outcome="rolled_back")
            return None
        except ReviewDomainException as uncertain:
            # A completion may have committed while its response was lost. The
            # owner receipt lookup uses the same IDs and the DB session lock.
            try:
                replay = await self.repo.lookup_regeneration(
                    sid, qid, op, reasons=reservation.reasons
                )
                if replay is not None and replay.operation_status == "completed":
                    event("settle", outcome="already_committed")
                    return replay
                if replay is not None and replay.operation_status in ("failed", "recovered"):
                    event("settle", outcome=replay.operation_status)
                    return None
            except ReviewDomainException:
                pass
            event("settle", warning=True, outcome="uncertain")
            raise uncertain

    async def _reserve_receipt(
        self,
        session_id: str,
        question_id: str,
        operation_id: UUID,
        reasons: Iterable[ReviewReasonCode | str] | None = None,
    ) -> ReservationReceipt:
        """Reconcile uncertain reservation responses without authorizing replay.

        Repeating the owner RPC with the original IDs is the durable lookup. A
        returned active replay may already belong to another request with this
        key, so the caller must still refuse to dispatch or fail that operation.
        """
        try:
            canonical_reasons = canonicalize_review_reasons(reasons)
        except (TypeError, ValueError) as exc:
            raise ReviewDomainException(
                422, "ERR_INVALID_PAYLOAD", "Invalid rejection reasons"
            ) from exc
        for attempt in range(3):
            try:
                return await self.repo.reserve_regeneration(
                    session_id,
                    question_id,
                    operation_id,
                    reasons=canonical_reasons,
                )
            except ReviewDomainException as exc:
                if exc.status_code != 503:
                    raise
                if attempt == 2:
                    raise ReviewDomainException(
                        503,
                        "ERR_RESERVATION_UNCERTAIN",
                        "Reservation could not be confirmed; retry with the same key",
                    ) from exc
                await asyncio.sleep(0.1 * 2**attempt)
        raise AssertionError("Reservation retry loop did not return")

    async def _replay(
        self,
        reservation: ReservationReceipt,
        expected_reasons: Iterable[ReviewReasonCode | str] | None = None,
    ) -> RegeneratedQuestionResponse:
        event("replay", receipt=reservation.operation_status)
        if expected_reasons is not None:
            try:
                canonical_expected = canonicalize_review_reasons(expected_reasons)
            except (TypeError, ValueError) as exc:
                raise ReviewDomainException(
                    422, "ERR_INVALID_PAYLOAD", "Invalid rejection reasons"
                ) from exc
            if reservation.reasons != canonical_expected:
                raise ReviewDomainException(
                    409,
                    "ERR_ATTEMPT_REPLAYED",
                    "Xung đột idempotency: ID đã được gắn với lý do từ chối khác",
                )
        if reservation.operation_status == "completed":
            return self._result(reservation)
        if reservation.operation_status == "active":
            raise ReviewDomainException(409, "ERR_QUESTION_BUSY", "This operation is already in progress")
        raise ReviewDomainException(
            409, "ERR_OPERATION_FINISHED", "This operation has ended; use a new key for a new action"
        )

    async def reject_question(
        self,
        session_id: str,
        question_id: str,
        user_id: str,
        idempotency_key: str | None = None,
        reasons: Iterable[ReviewReasonCode | str] | None = None,
    ) -> RegeneratedQuestionResponse:
        try:
            canonical_reasons = canonicalize_review_reasons(reasons)
        except (TypeError, ValueError) as exc:
            raise ReviewDomainException(
                422, "ERR_INVALID_PAYLOAD", "Invalid rejection reasons"
            ) from exc
        op = action_key(idempotency_key)
        with operation_scope(op):
            return await self._regenerate(session_id, question_id, op, idempotency_key is not None, canonical_reasons)

    async def _regenerate(
        self, session_id: str, question_id: str, op: UUID,
        has_key: bool, canonical_reasons: list[ReviewReasonCode],
    ) -> RegeneratedQuestionResponse:
        event("start")
        await self._question(session_id, question_id)
        if has_key:
            existing = await self.repo.lookup_regeneration(
                session_id, question_id, op, reasons=canonical_reasons
            )
            if existing is not None and existing.operation_status == "active":
                async with session_lock_registry.get_lock(UUID(session_id)):
                    lock_error = None
                    try:
                        await self.repo.recover_stale_operations(session_id)
                    except ReviewDomainException as exc:
                        if (exc.status_code, exc.error_code) not in (
                            (423, "ERR_SESSION_LOCKED"),
                            (409, "ERR_SHUFFLE_REQUIRED"),
                        ):
                            raise
                        # Approval or shuffle can close review after the operation ends.
                        lock_error = exc
                    existing = await self.repo.lookup_regeneration(
                        session_id, question_id, op, reasons=canonical_reasons
                    )
                    if lock_error is not None and (existing is None or existing.operation_status == "active"):
                        raise lock_error
                    if existing is None:
                        raise ReviewDomainException(503, "ERR_INVALID_RESERVATION", "Receipt unavailable")
            if existing is not None:
                return await self._replay(existing, expected_reasons=canonical_reasons)
        # Without a key there cannot be a receipt to replay. With a key, the RPC
        # checks for its receipt before the edit guard, including after approval.
        if self.ai_generator is None:
            raise ReviewDomainException(
                503, "ERR_AI_SERVICE_UNAVAILABLE", "Regeneration adapter unavailable"
            )
        await self.check_session_guards(session_id)
        lock = session_lock_registry.get_lock(UUID(session_id))
        async with lock:
            await self.repo.recover_stale_operations(session_id)
            # A cancelled threadpool await cannot stop an in-flight SQL write.
            # Retain the lock and receipt until reservation finishes, then settle
            # only an operation this request actually created.
            reservation_task = asyncio.create_task(self._reserve_receipt(
                session_id, question_id, op, reasons=canonical_reasons
            ))
            try:
                reservation = await asyncio.shield(reservation_task)
            except asyncio.CancelledError:
                try:
                    reservation = await asyncio.shield(reservation_task)
                    if not reservation.replayed and reservation.operation_status == "active":
                        await asyncio.shield(self._settle(
                            reservation, RollbackErrorCode.CLIENT_CANCELLED.value
                        ))
                except Exception:
                    event("reservation_unresolved", warning=True)
                raise
        if reservation.replayed or reservation.operation_status != "active":
            return await self._replay(reservation, expected_reasons=canonical_reasons)
        if reservation.reasons != canonical_reasons:
            raise ReviewDomainException(
                503,
                "ERR_INVALID_RESERVATION",
                "Reservation could not be confirmed; retry with the same key",
            )

        event("reserved")
        committed_id: UUID
        try:
            inputs = frozen_inputs(reservation)
            if reservation.reasons:
                inputs["teacher_reasons"] = tuple(reservation.reasons)
            raw = await asyncio.wait_for(
                self.ai_generator(
                    session_id=session_id,
                    question_id=question_id,
                    operation_id=op,
                    acquire_attempt=self.repo.acquire_attempt,
                    **inputs,
                ),
                timeout=45.0,
            )
            candidate = validate_candidate(raw)
            # Only retry availability/uncertainty. Identity and candidate remain
            # unchanged, so a lost committed response replays the same completion.
            for attempt in range(3):
                try:
                    completed = await self.repo.complete_regeneration(
                        session_id, question_id, op, candidate
                    )
                    committed_id = completed.question_id
                    event("complete", db_attempt=attempt + 1)
                    break
                except ReviewDomainException as exc:
                    event("complete_failed", db_attempt=attempt + 1, code=safe_code(exc.error_code))
                    if exc.status_code != 503 or attempt == 2:
                        raise
                    await asyncio.sleep(0.1 * 2**attempt)
        except asyncio.CancelledError:
            try:
                await asyncio.shield(
                    self._settle(reservation, RollbackErrorCode.CLIENT_CANCELLED.value)
                )
            except Exception:
                event("settlement_unresolved", warning=True)
            raise
        except Exception as exc:
            code = getattr(exc, "code", getattr(exc, "error_code", "UNKNOWN"))
            event("failure", warning=True, code=safe_code(code), rollback_code=failure_code(exc))
            resolved = await self._settle(reservation, failure_code(exc))
            if resolved is not None:
                return self._result(resolved)
            raise generation_error(exc) from exc
        # A failure here is a read failure after commit, not a reason to settle.
        receipt = await self.repo.lookup_regeneration(session_id, question_id, op, reasons=reservation.reasons)
        if receipt is None or receipt.operation_status != "completed":
            raise ReviewDomainException(503, "ERR_RESULT_UNAVAILABLE", "Committed receipt unavailable")
        result = self._result(receipt)
        if UUID(result.question_id) != committed_id:
            raise ReviewDomainException(503, "ERR_RESULT_UNAVAILABLE", "Committed identity mismatch")
        return result

    async def _action(
        self, action: str, session_id: str, question_id: str, idempotency_key: str | None
    ) -> ReviewActionResponse:
        key = action_key(idempotency_key)
        await self._question(session_id, question_id)
        if idempotency_key is None:
            await self.check_session_guards(session_id)
        row = await self.repo.perform_action(action, session_id, question_id, key)
        try:
            if (
                type(row["is_current"]) is not bool
                or type(row["is_reverted"]) is not bool
                or not row["updated_at"]
            ):
                raise ValueError("Action projection invalid")
            return ReviewActionResponse(
                question_id=str(row["id"]),
                session_id=session_id,
                status=row["status"],
                is_current=row["is_current"],
                is_reverted=row["is_reverted"],
                updated_at=row["updated_at"],
            )
        except (KeyError, ValueError, TypeError) as exc:
            raise ReviewDomainException(
                503,
                "ERR_RESULT_UNAVAILABLE",
                "Committed result unavailable; retry with the same key",
            ) from exc

    async def accept_question(
        self, session_id: str, question_id: str, user_id: str, idempotency_key: str | None = None
    ) -> ReviewActionResponse:
        return await self._action("accept", session_id, question_id, idempotency_key)

    async def unapprove_question(
        self, session_id: str, question_id: str, user_id: str, idempotency_key: str | None = None
    ) -> ReviewActionResponse:
        return await self._action("unapprove", session_id, question_id, idempotency_key)

    async def revert_question(
        self, session_id: str, question_id: str, user_id: str, idempotency_key: str | None = None
    ) -> ReviewActionResponse:
        return await self._action("revert", session_id, question_id, idempotency_key)

    async def get_progress(
        self, session_id: str, user_id: str | None = None
    ) -> ReviewProgressResponse:
        resource_ids(session_id)
        return ReviewProgressResponse(**await self.repo.progress(session_id))

    async def get_current_snapshot(
        self, session_id: str, user_id: str | None = None
    ) -> ReviewSnapshotResponse:
        """Fetch snapshot of current review candidate matrix (W4-MVP-03)."""
        resource_ids(session_id)
        raw_data = await self.repo.read_current_snapshot(session_id)
        try:
            return ReviewSnapshotResponse.model_validate(raw_data)
        except ValidationError as exc:
            error_types = [str(err.get("type", "unknown")) for err in exc.errors()]
            logger.error(
                "Snapshot schema validation error for session %s: error_count=%d types=%s",
                session_id,
                exc.error_count(),
                error_types,
            )
            raise ReviewDomainException(
                503, "ERR_SNAPSHOT_MALFORMED", "Snapshot data failed schema validation"
            ) from exc
        except Exception as exc:
            logger.error(
                "Unexpected error validating snapshot for session %s: exc_type=%s",
                session_id,
                exc.__class__.__name__,
            )
            raise ReviewDomainException(
                503, "ERR_SNAPSHOT_MALFORMED", "Snapshot data failed schema validation"
            ) from exc
