"""Service Layer for Finalize and Content Lock (TASK-305).

Coordinates:
- Verification of session existence and status
- Idempotency guarantees for already-approved sessions
- Strict enforcement of the 4 approval pre-conditions
- Invocation of atomic update in repository
- Assembly and normalization of cross-version answer matrices
"""

import logging
from collections import defaultdict
from typing import Callable, Dict, List, Optional
from uuid import UUID

from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.models.exam_bank import BankMatrixResponse, BankPreviewResponse, FinalizeReceipt
from app.models.question_type import is_answer_key
from app.models.schemas import (
    AnswersMatrixResponse,
    FinalizeApproveResponse,
    MatrixItem,
    PreviewSnapshotResponse,
    ReviewDomainException,
)
from app.services.finalize.repository import FinalizeRepository, _valid_timestamp
from app.services.finalize.shuffle_input import prepare_shuffle
from app.services.review.repository import ReviewRepository
from app.services.review.service import session_lock_registry
from app.services.shuffler.schemas import FinalizeShuffleResponse

logger = logging.getLogger(__name__)


class FinalizeService:
    """Business logic coordinator for the finalize lifecycle."""

    def __init__(
        self,
        db: Client,
        repo: Optional[FinalizeRepository] = None,
        *,
        writer_repo: Optional[FinalizeRepository] = None,
        provenance_db: Optional[Client] = None,
        provenance_db_provider: Optional[Callable[[], Client]] = None,
    ) -> None:
        self.db = db
        self.repo = repo or FinalizeRepository(
            db,
            provenance_db=provenance_db,
            provenance_db_provider=provenance_db_provider,
        )
        self.writer_repo = writer_repo

    async def reopen_review(self, session_id: str, user_id: str) -> Dict[str, object]:
        """Go back from preview to review before approval by undoing the shuffle."""
        try:
            session_id = str(UUID(session_id))
        except (ValueError, TypeError, AttributeError) as exc:
            raise ReviewDomainException(
                400, "ERR_INVALID_SESSION_ID", "Mã phiên không hợp lệ"
            ) from exc
        if self.writer_repo is None:
            raise ReviewDomainException(
                503, "ERR_REOPEN_UNAVAILABLE", "Trusted writer is not configured"
            )
        # Ownership, approval lock and state are all re-checked in SQL under a row lock.
        receipt = await self.writer_repo.reopen_review_rpc(session_id, user_id)
        return {"session_id": session_id, "reopened": receipt["reopened"]}

    async def shuffle_session(self, session_id: str, user_id: str) -> FinalizeShuffleResponse:
        """Compute from canonical inputs and return only a validated RPC receipt."""
        try:
            session_id = str(UUID(session_id))
        except (ValueError, TypeError, AttributeError) as exc:
            raise ReviewDomainException(
                400, "ERR_INVALID_SESSION_ID", "Mã phiên không hợp lệ"
            ) from exc
        meta = await self.repo.get_session_meta(session_id)
        if not meta or str(meta.get("user_id")) != user_id:
            raise ReviewDomainException(404, "ERR_SESSION_NOT_FOUND", "Không tìm thấy phiên đề")
        if meta.get("status") in ("approved", "exported") or meta.get("approved_at") is not None:
            raise ReviewDomainException(423, "ERR_SESSION_LOCKED", "Phiên đề đã được khóa")
        if meta.get("status") != "reviewed":
            raise ReviewDomainException(409, "ERR_INVALID_SESSION_STATE", "Phiên đề chưa sẵn sàng")
        progress = await ReviewRepository(self.db).progress(session_id)
        if progress.get("ready") is not True:
            raise ReviewDomainException(409, "ERR_SHUFFLE_NOT_READY", "Phiên đề chưa sẵn sàng")
        snapshot = await self.repo.fetch_shuffle_snapshot(session_id)
        results = prepare_shuffle(
            session_id,
            snapshot["config"],
            snapshot["versions"],
            snapshot["sources"],
            snapshot["questions"],
        )
        if self.writer_repo is None:
            raise ReviewDomainException(
                503, "ERR_SHUFFLE_UNAVAILABLE", "Trusted shuffle writer is not configured"
            )
        # Never accept shuffle output/actor from the HTTP request. The backend
        # computes it from owner-scoped reads and the verified CurrentUser.
        payload = {
            "actor_id": user_id,
            "snapshot": snapshot,
            "versions": [r.model_dump(mode="json") for r in results],
        }
        receipt = await self.writer_repo.persist_shuffle_rpc(
            session_id, payload, snapshot["versions"], len(snapshot["sources"])
        )
        return FinalizeShuffleResponse.model_validate(receipt)

    async def approve_session(self, session_id: str, user_id: str) -> FinalizeApproveResponse:
        """Approve an exam session and permanently lock its contents.

        Enforces:
        1. Session existence (404 ERR_SESSION_NOT_FOUND)
        2. Idempotency: if already 'approved', return 200 with stored approved_at
        3. Allowed state: must be 'reviewed' (409 ERR_INVALID_SESSION_STATE)
        4. Pre-conditions:
           - Total versions > 0 and 100% versions is_finalized=true (400 ERR_VERSIONS_NOT_FINALIZED)
           - 0 questions regenerating (409 ERR_QUESTION_REGENERATING)
           - 100% current questions approved and no missing pairs across all versions (400 ERR_NOT_ALL_QUESTIONS_APPROVED)
        5. Atomic state update to 'approved' serialized via session_lock_registry and optimistic lock
        """
        # Edge case guard (F05): Validate UUID format to prevent unhandled ValueError 500
        try:
            session_uuid = UUID(session_id)
        except (ValueError, AttributeError) as exc:
            raise ReviewDomainException(
                400,
                "ERR_INVALID_SESSION_ID",
                f"Mã phiên làm việc '{session_id}' không đúng định dạng UUID",
            ) from exc

        lock = session_lock_registry.get_lock(session_uuid)

        async with lock:
            # Step 1: Check session existence
            session_meta = await self.repo.get_session_meta(session_id)
            if not session_meta:
                raise ReviewDomainException(
                    404, "ERR_SESSION_NOT_FOUND", f"Phiên làm việc '{session_id}' không tồn tại"
                )

            current_status = str(session_meta.get("status", "")).lower()
            last_updated_at = session_meta.get("updated_at")

            # Step 2: Idempotent return if already approved
            if current_status == "approved":
                approved_at = str(session_meta.get("approved_at") or "")
                if not _valid_timestamp(approved_at):
                    raise ReviewDomainException(
                        409, "ERR_INVALID_SESSION_STATE", "Phiên đã duyệt thiếu thời điểm phê duyệt"
                    )
                logger.info(
                    "FinalizeService: Session %s is already approved (approved_at=%s), returning idempotent response",
                    session_id,
                    approved_at,
                )
                return FinalizeApproveResponse(
                    session_id=session_id,
                    status="approved",
                    approved_at=approved_at,
                    message="Phiên đề đã được phê duyệt trước đó",
                )

            # Step 3: Verify session status is allowed for approval
            if current_status != "reviewed":
                raise ReviewDomainException(
                    409,
                    "ERR_INVALID_SESSION_STATE",
                    f"Phiên đề ở trạng thái '{current_status}' không thể phê duyệt. Cần ở trạng thái 'reviewed'.",
                )

            # Step 4: Verify pre-conditions
            stats = await self.repo.check_preconditions(session_id)

            if stats.get("config_error") == "ERR_CONFIG_NOT_FOUND":
                raise ReviewDomainException(
                    422, "ERR_CONFIG_NOT_FOUND", "Không tìm thấy cấu hình sinh đề của phiên thi"
                )
            if stats.get("config_error") == "ERR_CONFIG_AMBIGUOUS":
                raise ReviewDomainException(
                    422, "ERR_CONFIG_AMBIGUOUS", "Cấu hình sinh đề không đồng nhất"
                )

            # 4a. Check versions finalized (TASK-303)
            total_versions = stats.get("total_versions", 0)
            unfinalized_versions = stats.get("unfinalized_versions_count", 0)
            if total_versions == 0:
                raise ReviewDomainException(
                    400,
                    "ERR_VERSIONS_NOT_FINALIZED",
                    "Phiên đề chưa được khởi tạo các phiên bản hoán vị (chưa qua TASK-303)",
                )
            if unfinalized_versions > 0:
                raise ReviewDomainException(
                    400,
                    "ERR_VERSIONS_NOT_FINALIZED",
                    f"Còn {unfinalized_versions}/{total_versions} phiên bản đề thi chưa hoàn tất hoán vị (is_finalized=False)",
                )

            # 4b. Check regenerating questions
            regenerating_count = stats.get("regenerating_count", 0)
            if regenerating_count > 0:
                raise ReviewDomainException(
                    409,
                    "ERR_QUESTION_REGENERATING",
                    f"Còn {regenerating_count} câu hỏi đang trong tiến trình sinh lại bởi AI",
                )

            # 4c. Check all questions approved and no missing pairs across versions (F02 / F08)
            unapproved_count = stats.get("unapproved_count", 0)
            total_questions = stats.get("total_questions", 0)
            truly_missing_count = stats.get("truly_missing_count", 0)
            total_defective_count = stats.get(
                "total_defective_count", unapproved_count + truly_missing_count
            )

            if total_questions == 0:
                raise ReviewDomainException(
                    400,
                    "ERR_NOT_ALL_QUESTIONS_APPROVED",
                    "Phiên đề chưa có câu hỏi nào để phê duyệt",
                )
            if total_defective_count > 0:
                raise ReviewDomainException(
                    400,
                    "ERR_NOT_ALL_QUESTIONS_APPROVED",
                    f"Còn {total_defective_count} câu hỏi chưa được thẩm định phê duyệt hoặc bị thiếu trong các mã đề",
                )

            expected_n_versions = stats.get("expected_n_versions")
            if expected_n_versions is not None and total_versions != expected_n_versions:
                raise ReviewDomainException(
                    400,
                    "ERR_VERSIONS_NOT_FINALIZED",
                    f"Số lượng phiên bản đề thi ({total_versions}) không khớp với cấu hình yêu cầu ({expected_n_versions})",
                )

            # Step 5: Atomic update with optimistic lock (F01 / F10)
            updated_row = await self.repo.update_session_approved(
                session_id,
                expected_updated_at=last_updated_at,
                user_id=user_id,
            )

            # An indeterminate RPC response must never be presented as a receipt.
            if not updated_row:
                raise ReviewDomainException(
                    502,
                    "ERR_INVALID_FINALIZATION_RECEIPT",
                    "Phản hồi phê duyệt không hợp lệ",
                )

            approved_at_res = str(updated_row.get("approved_at") or "")
            if (
                updated_row.get("session_id") != session_id
                or updated_row.get("status") != "approved"
                or not _valid_timestamp(approved_at_res)
            ):
                raise ReviewDomainException(
                    502, "ERR_INVALID_FINALIZATION_RECEIPT", "Phản hồi phê duyệt không hợp lệ"
                )
            logger.info(
                "FinalizeService: Successfully approved session %s at %s",
                session_id,
                approved_at_res,
            )

            return FinalizeApproveResponse(
                session_id=session_id,
                status="approved",
                approved_at=approved_at_res,
                message="Phê duyệt phiên thi thành công và đã khóa nội dung",
            )

    async def get_answers_matrix(self, session_id: str, user_id: str) -> AnswersMatrixResponse:
        """Fetch and structure cross-version answer key matrix.

        Returns a sorted matrix of answers per question_no across all version_codes.
        """
        # Edge case guard (F09): Validate UUID format to prevent unhandled ValueError 500
        try:
            UUID(session_id)
        except (ValueError, AttributeError) as exc:
            raise ReviewDomainException(
                400,
                "ERR_INVALID_SESSION_ID",
                f"Mã phiên làm việc '{session_id}' không đúng định dạng UUID",
            ) from exc

        # Step 1: Check session existence
        session_meta = await self.repo.get_session_meta(session_id)
        if not session_meta:
            raise ReviewDomainException(
                404, "ERR_SESSION_NOT_FOUND", f"Phiên làm việc '{session_id}' không tồn tại"
            )

        if "user_id" in session_meta and str(session_meta.get("user_id")) != user_id:
            raise ReviewDomainException(
                403, "ERR_UNAUTHORIZED", "Người dùng không có quyền xem ma trận đáp án này"
            )

        if session_meta.get("status") not in ("approved", "exported"):
            raise ReviewDomainException(
                409, "ERR_INVALID_SESSION_STATE", "Phiên chưa được phê duyệt"
            )

        # Step 2: Fetch raw rows
        version_codes, rows = await self.repo.fetch_matrix_raw(session_id)
        if not version_codes or not rows:
            raise ReviewDomainException(409, "ERR_INCONSISTENT_ANSWER_KEYS", "Ma trận đáp án trống")

        # Step 3: Group answers by question_no
        grouped: Dict[int, Dict[str, str]] = defaultdict(dict)
        for r in rows:
            q_no = r["question_no"]
            v_code = r["version_code"]
            ans = r["answer"]
            if (
                v_code in grouped[q_no]
                or v_code not in version_codes
                or not is_answer_key(ans)
            ):
                raise ReviewDomainException(
                    409, "ERR_INCONSISTENT_ANSWER_KEYS", "Ma trận đáp án không hợp lệ"
                )
            grouped[q_no][v_code] = ans

        if any(set(answers) != set(version_codes) for answers in grouped.values()):
            raise ReviewDomainException(
                409, "ERR_INCONSISTENT_ANSWER_KEYS", "Ma trận đáp án không đầy đủ"
            )

        # Step 4: Build sorted matrix items
        sorted_q_numbers = sorted(grouped.keys())
        matrix_items: List[MatrixItem] = []

        for q_no in sorted_q_numbers:
            matrix_items.append(
                MatrixItem(
                    question_no=q_no,
                    answers=grouped[q_no],
                )
            )

        return AnswersMatrixResponse(
            session_id=session_id,
            total_questions=len(matrix_items),
            version_codes=version_codes,
            matrix=matrix_items,
        )

    async def get_preview_snapshot(
        self, session_id: str, user_id: str
    ) -> PreviewSnapshotResponse:
        """Fetch post-shuffle pre-approval preview projection (W4-MVP-05).

        Enforces:
        1. Session ID UUID format (400 ERR_INVALID_SESSION_ID)
        2. Session existence and ownership (404 ERR_SESSION_NOT_FOUND, 403 ERR_UNAUTHORIZED)
        3. Session state: must be 'reviewed', 'approved', or 'exported' (409 ERR_INVALID_SESSION_STATE)
        4. Version shuffle finalization: all versions must be finalized (409 ERR_SHUFFLE_REQUIRED)
        5. Internal data consistency: options, answer keys, solutions (409 ERR_INCONSISTENT_ANSWER_KEYS)
        """
        try:
            val = UUID(session_id)
            if str(val) != session_id.lower():
                raise ValueError("UUID representation mismatch")
        except (ValueError, TypeError, AttributeError) as exc:
            raise ReviewDomainException(
                400,
                "ERR_INVALID_SESSION_ID",
                f"Mã phiên làm việc '{session_id}' không đúng định dạng UUID",
            ) from exc

        session_meta = await self.repo.get_session_meta(session_id)
        if not session_meta:
            raise ReviewDomainException(
                404, "ERR_SESSION_NOT_FOUND", f"Phiên làm việc '{session_id}' không tồn tại"
            )

        if str(session_meta.get("user_id")) != user_id:
            raise ReviewDomainException(
                403, "ERR_UNAUTHORIZED", "Người dùng không có quyền xem phiên đề này"
            )

        current_status = str(session_meta.get("status", "")).lower()
        if current_status not in ("reviewed", "approved", "exported"):
            raise ReviewDomainException(
                409,
                "ERR_INVALID_SESSION_STATE",
                f"Phiên đề ở trạng thái '{current_status}' chưa sẵn sàng để xem trước. Cần ở trạng thái 'reviewed', 'approved' hoặc 'exported'.",
            )

        raw_snapshot = await self.repo.fetch_preview_snapshot(session_id)
        return PreviewSnapshotResponse.model_validate(raw_snapshot)

    async def get_bank_preview(self, session_id: str, user_id: str) -> BankPreviewResponse:
        context = await run_in_threadpool(self.repo.fetch_bank_context, session_id)
        projection = await self.get_preview_snapshot(session_id, user_id)
        if await run_in_threadpool(self.repo.fetch_bank_context, session_id) != context:
            raise self._stale_bank_preview()
        codes_by_id = {str(item.version_id): item.public_version_code for item in context.version_mapping}
        if set(codes_by_id) != {version.id for version in projection.versions}:
            raise self._stale_bank_preview()

        code_mapping = {version.version_code: codes_by_id[version.id] for version in projection.versions}
        projection.versions = [
            version.model_copy(update={"version_code": codes_by_id[version.id]})
            for version in projection.versions
        ]
        projection.matrix = self._map_bank_answers(projection.matrix, code_mapping)
        return BankPreviewResponse(**projection.model_dump(), **context.model_dump())

    async def get_bank_matrix(self, session_id: str, user_id: str) -> BankMatrixResponse:
        matrix = await self.get_answers_matrix(session_id, user_id)
        receipt = await run_in_threadpool(self.repo.fetch_bank_receipt, session_id)
        internal_codes = await run_in_threadpool(self.repo.fetch_internal_version_codes, session_id)
        if set(internal_codes) != {str(item.version_id) for item in receipt.versions}:
            raise ReviewDomainException(
                409, "ERR_INCONSISTENT_ANSWER_KEYS", "Bank mapping does not match the round"
            )
        code_mapping = {
            internal_codes[str(item.version_id)]: item.public_version_code for item in receipt.versions
        }
        if set(code_mapping) != set(matrix.version_codes):
            raise ReviewDomainException(
                409, "ERR_INCONSISTENT_ANSWER_KEYS", "Bank mapping does not match the matrix"
            )
        matrix.version_codes = [code_mapping[code] for code in matrix.version_codes]
        matrix.matrix = self._map_bank_answers(matrix.matrix, code_mapping)
        return BankMatrixResponse(**matrix.model_dump(), version_mapping=receipt.versions)

    @staticmethod
    def _map_bank_answers(matrix: list[MatrixItem], code_mapping: dict[str, str]) -> list[MatrixItem]:
        return [
            MatrixItem(
                question_no=row.question_no,
                answers={code_mapping[code]: key for code, key in row.answers.items()},
            )
            for row in matrix
        ]

    async def approve_bank_session(
        self, session_id: str, user_id: str, revision: str
    ) -> FinalizeReceipt:
        """Verify the reviewed projection before letting the writer lock and commit it."""
        previous = await run_in_threadpool(self._read_bank_approval_replay, session_id, revision)
        if previous is not None:
            return previous

        try:
            preview = await self.get_bank_preview(session_id, user_id)
            if preview.preview_revision != revision:
                raise self._stale_bank_preview()
        except ReviewDomainException as exc:
            if exc.error_code in ("ERR_FINALIZE_PREVIEW_STALE", "ERR_INVALID_SESSION_STATE"):
                # Another request can commit between the initial receipt read and Preview.
                previous = await run_in_threadpool(self._read_bank_approval_replay, session_id, revision)
                if previous is not None:
                    return previous
            raise

        if self.writer_repo is None:
            raise ReviewDomainException(503, "ERR_EXT04_UNAVAILABLE", "Bank writer is not available")
        return await run_in_threadpool(self.writer_repo.commit_bank_approval, session_id, user_id, revision)

    def _read_bank_approval_replay(self, session_id: str, revision: str) -> FinalizeReceipt | None:
        try:
            previous = self.repo.fetch_bank_receipt(session_id)
        except ReviewDomainException as exc:
            if exc.error_code != "ERR_FINALIZE_RECEIPT_NOT_FOUND":
                raise
            return None
        if previous.preview_revision != revision:
            raise self._stale_bank_preview()
        return previous

    @staticmethod
    def _stale_bank_preview() -> ReviewDomainException:
        return ReviewDomainException(409, "ERR_FINALIZE_PREVIEW_STALE", "Tải lại bản xem trước để duyệt")
