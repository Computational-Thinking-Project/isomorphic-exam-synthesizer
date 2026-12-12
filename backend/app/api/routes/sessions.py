"""Exam Sessions CRUD and Clone API endpoints (BE-01, BE-02, BE-03, UC03).

Provides endpoints for:
- Creating a new exam session (draft status)
- Listing exam sessions of the current user with pagination and optional status filter
- Getting full session details including source questions and exam versions
- Updating session metadata (title, subject, grade)
- Deleting an exam session with relational cascade
- Cloning an existing session (deep copying source questions and blueprints)
"""

import asyncio
import logging
from hashlib import sha256
from typing import Any, List, Literal, Optional, cast
from uuid import UUID

from anyio import CapacityLimiter, WouldBlock, fail_after
from anyio.to_process import run_sync as run_in_process
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from postgrest import SyncSelectRequestBuilder
from postgrest.exceptions import APIError
from postgrest.types import CountMethod
from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.api.dependencies import assert_ownership, get_current_user, get_service_db, get_user_db
from app.api.routes.source_artifacts import confirm_source_flow, source_preview
from app.core.config import settings
from app.core.rate_limit import crud_rate_limit
from app.models.exam_bank import BankSessionDetailResponse, DraftMetadataPatch, DraftMetadataState
from app.models.exam_title import (
    CLONE_SUFFIX,
    MAX_EXAM_TITLE_LENGTH,
    default_clone_title,
    normalize_exam_title,
)
from app.models.schemas import (
    ConfirmSourceRequest,
    ConfirmSourceResponse,
    CurrentUser,
    DashboardDraftItem,
    DashboardDraftListResponse,
    IngestSuccessResponse,
    IngestTextRequest,
    OrderingPreferencesPayload,
    OrderingPreferencesResponse,
    PdfIngestClosed,
    PdfIngestCommitted,
    PdfIngestReconcileRequest,
    PdfIngestSuccessResponse,
    ReviewDomainException,
    SessionCloneRequest,
    SessionCreate,
    SessionDetailResponse,
    SessionItem,
    SessionListResponse,
    SessionUpdate,
    SourceQuestionUpdateRequest,
    SourceQuestionUpdateResponse,
    SourceWriteReconcileRequest,
    SourceWriteReconcileResponse,
)
from app.services.ai.gateway import GatewayError
from app.services.exam_bank import delete_bank_draft, exam_bank_rpc, require_exam_bank_rehearsal
from app.services.parser import (
    assert_zero_mutation_or_raise,
    parse_docx,
    parse_latex,
    parse_markdown,
    upload_exam_file_to_storage,
    validate_file_security,
)
from app.services.parser.file_security import get_file_extension
from app.services.parser.ingestion_service import (
    apply_pdf_ingest,
    replace_source_questions_atomically,
    replace_source_questions_sync,
)
from app.services.parser.pdf_parser import (
    MAX_PDF_BYTES,
    PdfFileError,
    PdfOutputError,
    extract_pdf,
    inspect_pdf,
)
from app.services.parser.source_question_editing import (
    reconcile_source_write,
    update_source_question,
)

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "",
    response_model=SessionItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new exam session",
)
def create_session(
    payload: SessionCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> SessionItem:
    """Create a new exam session for the authenticated user with 'draft' status."""
    if settings.EXT04_REHEARSAL_ENABLED:
        return SessionItem.model_validate(exam_bank_rpc(db, "ext04_create_draft", {
            "p_title": payload.title,
            "p_subject": payload.subject,
            "p_grade": payload.grade,
        }))
    # SEC-04 / F07: Only insert client-editable columns.
    # status, gemini_call_count, retry_count, gemini_review_calls are DB-managed with defaults.
    new_session_data: dict[str, Any] = {
        "user_id": current_user.id,
        "title": payload.title.strip(),
        "subject": payload.subject.strip(),
        "grade": payload.grade,
    }

    response = db.table("exam_sessions").insert(cast(Any, new_session_data)).execute()
    rows = cast(List[dict[str, Any]], response.data or [])
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create session",
        )

    return SessionItem(**rows[0])


def _session_list_query(
    db: Client,
    owner_id: str,
    status_filter: str | None,
    *,
    drafts_only: bool,
    count_only: bool = False,
) -> SyncSelectRequestBuilder:
    query = (
        db.table("exam_sessions")
        .select("id" if count_only else "*", count=CountMethod.exact, head=count_only)
        .eq("user_id", owner_id)
    )
    if drafts_only:
        query = query.not_.in_("status", ["approved", "exported"]).is_("approved_at", "null")
    if status_filter:
        query = query.eq("status", status_filter)
    return query


@router.get(
    "",
    response_model=DashboardDraftListResponse | SessionListResponse,
    summary="List exam sessions for current user",
)
def list_sessions(
    response: Response,
    page: int = Query(1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    status_filter: Optional[str] = Query(
        None, alias="status", description="Filter by status (e.g., draft, approved)"
    ),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
    bucket: Literal["drafts"] | None = Query(
        None, description="List unapproved rounds with their Dashboard display names"
    ),
) -> DashboardDraftListResponse | SessionListResponse:
    """List sessions for the current owner, optionally limited to Dashboard drafts."""
    drafts_only = bucket == "drafts"
    if drafts_only:
        require_exam_bank_rehearsal()

    start = (page - 1) * page_size
    end = start + page_size - 1

    query = _session_list_query(
        db, current_user.id, status_filter, drafts_only=drafts_only,
    ).order("created_at", desc=True)
    if drafts_only:
        query = query.order("id", desc=True)
    try:
        result = query.range(start, end).execute()
    except APIError as exc:
        if not drafts_only or exc.code != "PGRST103":
            raise
        # A removed draft can make the requested page disappear. Recount the same
        # filtered set without the invalid range so the Dashboard can recover.
        result = _session_list_query(
            db, current_user.id, status_filter, drafts_only=True, count_only=True,
        ).execute()

    rows = cast(List[dict[str, Any]], result.data or [])

    if drafts_only:
        response.headers["Cache-Control"] = "private, no-store"
        if result.count is None:
            raise ReviewDomainException(503, "ERR_EXT04_UNAVAILABLE", "Draft count is unavailable")
        display_names: dict[str, str | None] = {}
        if rows:
            draft_response = (
                db.table("exam_bank_drafts")
                .select("session_id,new_display_name")
                .eq("owner_id", current_user.id)
                .in_("session_id", [row["id"] for row in rows])
                .execute()
            )
            drafts = cast(list[dict[str, Any]], draft_response.data)
            display_names = {draft["session_id"]: draft["new_display_name"] for draft in drafts}
        return DashboardDraftListResponse(
            items=[
                DashboardDraftItem(**row, display_name=display_names.get(row["id"]) or row["title"])
                for row in rows
            ],
            total=result.count,
            page=page,
            page_size=page_size,
        )

    items = [SessionItem(**r) for r in rows]
    return SessionListResponse(
        items=items,
        total=result.count if result.count is not None else len(rows),
        page=page,
        page_size=page_size,
    )


_DRAFT_STEPS = {
    "source": ["draft", "blueprinted"],
    "generation": ["blueprinted", "configured", "generating", "failed"],
    "review": ["partial_generated", "generated"],
    "finalize": ["reviewed"],
}


@router.get("/workspace-list")
def workspace_list(
    response: Response,
    view: Literal["recent", "drafts", "grading", "round"],
    sort: Literal["updated", "created"] = "created",
    q: str | None = Query(None, max_length=255),
    status: Literal["source", "generation", "review", "finalize", "approved", "exported", "completed"] | None = None,
    page: int = Query(1, ge=1, le=1_000_000),
    page_size: int = Query(20, ge=1, le=100),
    session_id: UUID | None = None,
    _user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    statuses = _DRAFT_STEPS.get(status or "") if view == "drafts" else None
    if view == "grading" and status in {"approved", "exported"}:
        statuses = [status]
    return exam_bank_rpc(db, "workspace_exam_list", {
        "p_view": "recent_completed" if view == "recent" and status == "completed" else view,
        "p_bank": settings.EXT04_REHEARSAL_ENABLED,
        "p_sort": sort,
        "p_query": (q.strip() or None) if q else None,
        "p_statuses": statuses,
        "p_page": 1 if view == "recent" else page,
        "p_size": 10 if view == "recent" else page_size,
        "p_session_id": str(session_id) if session_id else None,
        "p_step": status if view == "drafts" else None,
    })


@router.get(
    "/{session_id}",
    response_model=BankSessionDetailResponse | SessionDetailResponse,
    summary="Get session details with source questions and versions",
)
async def get_session_detail(
    session_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> SessionDetailResponse:
    return await run_in_threadpool(_get_session_detail, session_id, current_user, db)


def _get_session_detail(
    session_id: str, current_user: CurrentUser, db: Client,
) -> SessionDetailResponse:
    """Read source rows and their UUID revision under one RPC-held parent lock.

    Exam versions are fetched separately and are outside the source snapshot.
    """
    assert_ownership("exam_sessions", session_id, current_user.id, db=db)
    session_record, source_revision, source_questions = source_preview(
        db, session_id, current_user.id
    )
    v_res = (
        db.table("exam_versions").select("*").eq("session_id", session_id)
        .order("created_at", desc=False).execute()
    )
    exam_versions = cast(List[dict[str, Any]], v_res.data or [])

    # Fetch generation_config if saved (Stage 2 / TASK-207a)
    cfg_res = (
        db.table("generation_configs").select("*").eq("session_id", session_id).limit(1).execute()
    )
    cfg_rows = cast(List[dict[str, Any]], cfg_res.data or [])
    generation_config = cfg_rows[0] if cfg_rows else None

    # Compute blueprint summary for Stage 2 readiness projection (F02 / TASK-208 contract)
    blueprint_summary = None
    if source_questions:
        source_ids = [str(q.get("id")) for q in source_questions if q.get("id")]
        total_sources = len(source_questions)

        from app.services.generation.mode_mapper import (
            compute_supported_modes_summary,
            supported_modes_from_counts,
        )

        # Only a successful NO_CONFIRMATION receipt authorizes legacy lookup.
        # Transport errors, malformed responses and canonical not-ready fail closed.
        snapshot: object = None
        try:
            snapshot = db.rpc("get_generation_source_snapshot", {"p_session_id": session_id}).execute().data
        except Exception:
            logger.warning("Generation snapshot unavailable for session %s", session_id)
        supported_modes: Optional[List[dict[str, Any]]] = None
        is_ready = False
        blueprint_count = confirmed_count = 0
        if isinstance(snapshot, dict) and snapshot.get("ready") is True:
            confirmed_sources = snapshot.get("confirmed_sources")
            if (
                isinstance(confirmed_sources, list)
                and len(confirmed_sources) == total_sources
                and all(isinstance(source, dict) for source in confirmed_sources)
                and {source.get("source_question_id") for source in confirmed_sources} == set(source_ids)
            ):
                canonical_bps = [
                    source["canonical_blueprint"]
                    for source in confirmed_sources
                    if isinstance(source, dict) and isinstance(source.get("canonical_blueprint"), dict)
                ]
                blueprint_count = confirmed_count = len(canonical_bps)
                try:
                    supported_modes = compute_supported_modes_summary(canonical_bps, total_sources)
                    is_ready = True
                except ValueError:
                    pass
        elif (
            isinstance(snapshot, dict)
            and snapshot.get("reason") == "NO_CONFIRMATION"
            and session_record["status"] != "draft"
        ):
            # Historical confirmed sessions remain readable. A new import/clone
            # is draft even if it contains old confirmed legacy Blueprint rows.
            bp_res = (
                db.table("question_blueprints")
                .select("id,source_question_id,confirmed_at,is_fallback,variation_modes")
                .in_("source_question_id", source_ids)
                .execute()
            )
            bp_rows = cast(List[dict[str, Any]], bp_res.data or [])
            blueprint_count = len(bp_rows)
            confirmed_count = sum(bp.get("confirmed_at") is not None for bp in bp_rows)
            valid_modes = all(
                isinstance(bp.get("variation_modes"), list)
                and all(isinstance(mode, str) and bool(mode.strip()) for mode in bp["variation_modes"])
                for bp in bp_rows
            )
            is_ready = (
                valid_modes and confirmed_count == total_sources
                and blueprint_count == total_sources
                and {bp.get("source_question_id") for bp in bp_rows} == set(source_ids)
            )
            if is_ready:
                counts: dict[str, int] = {}
                for bp in bp_rows:
                    for mode in set(bp["variation_modes"]):
                        counts[mode] = counts.get(mode, 0) + 1
                supported_modes = supported_modes_from_counts(counts, total_sources)
        blueprint_summary = {
            "is_ready": is_ready,
            "total_questions": total_sources,
            "questions_with_blueprint": blueprint_count,
            "confirmed_blueprints": confirmed_count,
            "supported_modes": supported_modes,
        }

    detail = SessionDetailResponse(
        **session_record,
        source_revision=source_revision,
        source_questions=source_questions,
        exam_versions=exam_versions,
        generation_config=generation_config,
        blueprint_summary=blueprint_summary,
    )
    if settings.EXT04_REHEARSAL_ENABLED and detail.status not in ("approved", "exported"):
        draft = exam_bank_rpc(db, "ext04_draft_state", {"p_session_id": session_id})
        return BankSessionDetailResponse(**detail.model_dump(), bank_draft=DraftMetadataState.model_validate(draft))
    return detail


@router.patch(
    "/{session_id}/metadata",
    response_model=DraftMetadataState,
    dependencies=[Depends(require_exam_bank_rehearsal)],
)
def patch_bank_draft_metadata(
    session_id: UUID,
    payload: DraftMetadataPatch,
    response: Response,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> DraftMetadataState:
    response.headers["Cache-Control"] = "private, no-store"
    patch = payload.model_dump(mode="json", exclude_unset=True)
    return DraftMetadataState.model_validate(exam_bank_rpc(db, "ext04_patch_draft", {
        "p_session_id": str(session_id), "p_patch": patch,
    }))


@router.patch(
    "/{session_id}",
    response_model=SessionItem,
    summary="Update session metadata",
)
def update_session(
    session_id: str,
    payload: SessionUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> SessionItem:
    """Update editable fields of an exam session (title, subject, grade)."""
    assert_ownership("exam_sessions", session_id, current_user.id, db=db)

    update_data: dict[str, Any] = {
        k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None
    }
    if not update_data:
        res = db.table("exam_sessions").select("*").eq("id", session_id).execute()
        rows = cast(List[dict[str, Any]], res.data or [])
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
        return SessionItem(**rows[0])

    try:
        response = (
            db.table("exam_sessions").update(cast(Any, update_data)).eq("id", session_id).execute()
        )
    except Exception as exc:
        if "ERR_SESSION_LOCKED" in str(exc):
            raise ReviewDomainException(423, "ERR_SESSION_LOCKED", "Session content is locked") from exc
        raise
    rows = cast(List[dict[str, Any]], response.data or [])
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    return SessionItem(**rows[0])


@router.patch(
    "/{session_id}/ordering-preferences",
    response_model=OrderingPreferencesResponse,
    status_code=status.HTTP_200_OK,
    summary="Update ordering preferences before finalization (S05-S06)",
)
@router.patch(
    "/{session_id}/preferences",
    response_model=OrderingPreferencesResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
)
def update_ordering_preferences(
    session_id: str,
    payload: OrderingPreferencesPayload,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> OrderingPreferencesResponse:
    """Update shuffle preferences on a reviewed session before finalization.

    S05-S06 requirement:
    - Session must be owned by current user.
    - Session must be in 'reviewed' status, not yet approved or finalized.
    - Calls update_generation_ordering_preferences RPC atomically locking parent session first.
    """
    assert_ownership("exam_sessions", session_id, current_user.id, db=db)

    prefs_dict = {
        "shuffle_questions": payload.shuffle_questions,
        "shuffle_options": payload.shuffle_options,
    }

    try:
        rpc_res = db.rpc(
            "update_generation_ordering_preferences",
            {
                "p_session_id": session_id,
                "p_ordering_preferences": prefs_dict,
            },
        ).execute()
    except Exception as exc:
        err_msg = str(exc)
        if "preferences locked" in err_msg or "55006" in err_msg:
            raise ReviewDomainException(
                423, "ERR_CONFIG_CONFLICT", "Ordering preferences locked or session not in reviewed state"
            ) from exc
        if "invalid ordering preferences" in err_msg or "22023" in err_msg:
            raise ReviewDomainException(
                422, "ERR_CONFIG_CONFLICT", "Invalid ordering preferences"
            ) from exc
        if "Session not found" in err_msg or "configuration not found" in err_msg or "P0002" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session or generation configuration not found",
            ) from exc
        if "Access denied" in err_msg or "42501" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied",
            ) from exc
        logger.error("Failed to update ordering preferences for session %s: %s", session_id, exc)
        raise ReviewDomainException(
            503, "ERR_PREFERENCES_UPDATE_FAILED", "Failed to update ordering preferences"
        ) from exc

    receipt = rpc_res.data
    if (
        not isinstance(receipt, dict)
        or receipt.get("success") is not True
        or type(receipt.get("session_id")) is not str
        or receipt["session_id"] != session_id
        or receipt.get("status") != "reviewed"
    ):
        logger.error(
            "Invalid ordering preferences receipt for session %s: %r",
            session_id,
            receipt,
        )
        raise ReviewDomainException(
            503, "ERR_PREFERENCES_UPDATE_FAILED", "Failed to update ordering preferences"
        )

    preferences = receipt.get("ordering_preferences")
    if (
        not isinstance(preferences, dict)
        or set(preferences.keys()) != {"shuffle_questions", "shuffle_options"}
        or not all(type(v) is bool for v in preferences.values())
        or preferences != prefs_dict
    ):
        logger.error(
            "Invalid persisted preferences in receipt for session %s: %r",
            session_id,
            preferences,
        )
        raise ReviewDomainException(
            503, "ERR_PREFERENCES_UPDATE_FAILED", "Failed to update ordering preferences"
        )

    return OrderingPreferencesResponse(
        success=True,
        session_id=receipt["session_id"],
        status=receipt["status"],
        ordering_preferences=preferences,
    )


@router.delete(
    "/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an exam session and cascade all related data",
)
def delete_session(
    session_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> None:
    """Delete an exam session and cascade all associated questions, blueprints, and versions."""
    if settings.EXT04_REHEARSAL_ENABLED:
        try:
            session_id = str(UUID(session_id))
        except ValueError as exc:
            raise ReviewDomainException(400, "ERR_INVALID_SESSION_ID", "Mã phiên không hợp lệ") from exc
        delete_bank_draft(db, session_id)
        return

    assert_ownership("exam_sessions", session_id, current_user.id, db=db)
    try:
        db.table("exam_sessions").delete().eq("id", session_id).execute()
    except Exception as exc:
        if "ERR_SESSION_LOCKED" in str(exc):
            raise ReviewDomainException(423, "ERR_SESSION_LOCKED", "Session content is locked") from exc
        raise
    return None


@router.post(
    "/{session_id}/clone",
    response_model=SessionItem,
    status_code=status.HTTP_201_CREATED,
    summary="Clone an existing session (deep copy source questions and blueprints)",
)
def clone_session(
    session_id: str,
    request: Request,
    payload: Optional[SessionCloneRequest] = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> SessionItem:
    """Deep clone a session: creates a new session in draft status and duplicates all questions and blueprints."""
    assert_ownership("exam_sessions", session_id, current_user.id, db=db)
    if settings.EXT04_REHEARSAL_ENABLED:
        rpc_title = payload.new_title if payload and payload.new_title else None
        if rpc_title is None:
            orig_res = db.table("exam_sessions").select("title").eq("id", session_id).execute()
            rpc_orig_rows = orig_res.data
            if isinstance(rpc_orig_rows, list) and rpc_orig_rows and isinstance(rpc_orig_rows[0], dict):
                raw_title = rpc_orig_rows[0].get("title")
                if isinstance(raw_title, str) and (
                    len(raw_title) > MAX_EXAM_TITLE_LENGTH - len(CLONE_SUFFIX)
                    or len(normalize_exam_title(raw_title)) > MAX_EXAM_TITLE_LENGTH - len(CLONE_SUFFIX)
                ):
                    rpc_title = default_clone_title(raw_title)
        return SessionItem.model_validate(exam_bank_rpc(db, "ext04_create_draft", {
            "p_title": rpc_title,
            "p_subject": None,
            "p_grade": None,
            "p_source_id": session_id,
        }))

    # 1. Fetch original session details
    orig_res = db.table("exam_sessions").select("*").eq("id", session_id).execute()
    orig_rows = cast(List[dict[str, Any]], orig_res.data or [])
    if not orig_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Source session not found"
        )
    orig = orig_rows[0]

    # 2. Determine new title
    custom_title = payload.new_title if payload and payload.new_title else None
    new_title = custom_title if custom_title else default_clone_title(orig.get("title"))

    # 3. Insert cloned session record
    # SEC-04 / F07: Only insert client-editable columns. DB assigns defaults for status and counters.
    new_session_data: dict[str, Any] = {
        "user_id": current_user.id,
        "title": new_title,
        "subject": orig.get("subject") or "Toán",
        "grade": orig.get("grade", 12),
    }
    create_res = db.table("exam_sessions").insert(cast(Any, new_session_data)).execute()
    create_rows = cast(List[dict[str, Any]], create_res.data or [])
    if not create_rows:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create cloned session",
        )
    new_session = create_rows[0]
    new_session_id = str(new_session["id"])

    # 4. Fetch and deep copy all source questions & blueprints with atomicity / cleanup guarantee
    try:
        sq_res = (
            db.table("source_questions")
            .select("*")
            .eq("session_id", session_id)
            .order("question_no", desc=False)
            .execute()
        )
        sq_rows = cast(List[dict[str, Any]], sq_res.data or [])

        new_ids: dict[int, str] = {}
        if sq_rows:
            defaults: dict[str, Any] = {
                "question_no": None, "raw_content": "", "options": {}, "correct_key": "",
                "solution_md": None, "has_missing_answer": False, "has_security_warning": False,
            }
            questions = [{key: sq.get(key, default) for key, default in defaults.items()} for sq in sq_rows]
            numbers = [q["question_no"] for q in questions]
            if len(set(numbers)) != len(numbers):
                raise ValueError("Duplicate source question numbers")
            worker_dependency = request.app.dependency_overrides.get(get_service_db, get_service_db)
            result = replace_source_questions_sync(
                worker_dependency(), new_session_id, questions, current_user.id,
                UUID(new_session["source_content_revision"]),
            )
            new_ids = {row["question_no"]: str(row["id"]) for row in result["questions"]}
            if set(new_ids) != set(numbers):
                raise ValueError("Mismatched clone source rows")

        for sq in sq_rows:
            old_sq_id = str(sq["id"])
            new_sq_id = new_ids[sq["question_no"]]

            # 5. Clone corresponding blueprint if one exists
            bp_res = (
                db.table("question_blueprints")
                .select("*")
                .eq("source_question_id", old_sq_id)
                .execute()
            )
            bp_rows = cast(List[dict[str, Any]], bp_res.data or [])
            if bp_rows:
                bp = bp_rows[0]
                new_bp_payload: dict[str, Any] = {
                    "source_question_id": new_sq_id,
                    "variables": bp.get("variables", {}),
                    "domains": bp.get("domains", {}),
                    "invariants": bp.get("invariants", []),
                    "variation_modes": bp.get("variation_modes", []),
                    "rule_summary": bp.get("rule_summary"),
                    "confirmed_at": bp.get("confirmed_at"),
                }
                ins_bp_res = (
                    db.table("question_blueprints").insert(cast(Any, new_bp_payload)).execute()
                )
                ins_bp_rows = cast(List[dict[str, Any]], ins_bp_res.data or [])
                if not ins_bp_rows:
                    raise RuntimeError(f"Failed to clone blueprint for question {old_sq_id}")

    except Exception as exc:
        # Rollback/cleanup: remove the partially cloned session to avoid orphaned data
        try:
            delete_bank_draft(db, new_session_id)
        except Exception:
            pass  # Best effort cleanup
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to clone session questions or blueprints",
        ) from exc

    return SessionItem(**new_session)


def _require_draft_ingestion(db: Client, session_id: str, actor_id: str) -> None:
    assert_ownership("exam_sessions", session_id, actor_id, db=db)
    # State precondition for legacy parsers.
    s_res = db.table("exam_sessions").select("status").eq("id", session_id).execute()
    s_rows = cast(List[dict[str, Any]], s_res.data or [])
    if not s_rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    session_status = str(s_rows[0].get("status", ""))
    if session_status != "draft":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot ingest questions: session is in '{session_status}' state (must be 'draft')",
        )



async def _source_worker(request: Request) -> Client:
    try:
        dependency = request.app.dependency_overrides.get(get_service_db, get_service_db)
        return await run_in_threadpool(dependency)
    except Exception:
        raise ReviewDomainException(503, "ERR_SOURCE_WRITE_UNAVAILABLE", "Source write service unavailable") from None


@router.patch("/{session_id}/source-questions/{question_id}", response_model=SourceQuestionUpdateResponse)
@crud_rate_limit
async def patch_source_question(
    session_id: UUID, question_id: UUID, payload: SourceQuestionUpdateRequest,
    request: Request, response: Response,
    current_user: CurrentUser = Depends(get_current_user),
) -> SourceQuestionUpdateResponse:
    worker = await _source_worker(request)
    return await update_source_question(worker, session_id, current_user.id, question_id, payload)


@router.post("/{session_id}/source-writes/reconcile", response_model=SourceWriteReconcileResponse)
@crud_rate_limit
async def reconcile_source_writes(
    session_id: UUID, payload: SourceWriteReconcileRequest, request: Request, response: Response,
    current_user: CurrentUser = Depends(get_current_user),
) -> SourceWriteReconcileResponse:
    worker = await _source_worker(request)
    return await reconcile_source_write(worker, session_id, current_user.id, payload.source_revision)


@router.post(
    "/{session_id}/ingest-file",
    response_model=PdfIngestSuccessResponse | IngestSuccessResponse,
    status_code=status.HTTP_200_OK,
    summary="Ingest an exam file (.docx, .tex, .md, .pdf)",
)
@crud_rate_limit
async def ingest_file(
    session_id: str,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    source_revision: UUID = Form(...),
    idempotency_key: str | None = Header(None, alias="Idempotency-Key"),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> IngestSuccessResponse:
    """Ingest an exam file for a session in draft status.

    Validates ownership, SEC-04 file security, performs 100% in-memory parsing,
    raises HTTP 422 if incomplete, and executes atomic DB replacement on success.
    """
    filename = file.filename or "exam"
    if get_file_extension(filename) == ".pdf":
        try:
            session_id = str(UUID(session_id))
            operation_id = UUID(idempotency_key or "")
            revision = source_revision
        except ValueError:
            raise HTTPException(400, "PDF requires an Idempotency-Key and a source_revision UUID") from None
        try:
            async with asyncio.timeout(45):
                await asyncio.to_thread(assert_ownership, "exam_sessions", session_id, current_user.id, db)
                return await _ingest_pdf(request, file, db, session_id, current_user.id, operation_id, revision)
        except TimeoutError:
            # The database may already have committed. Let the client reconcile.
            raise HTTPException(504, "Could not verify PDF ingestion outcome") from None

    await run_in_threadpool(_require_draft_ingestion, db, session_id, current_user.id)

    file_bytes = await file.read(settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024 + 1)

    def prepare_file():
        # SEC-04 File Security Validation (extension, size, zip bomb, magic bytes)
        ext = validate_file_security(filename, file_bytes)

        # In-Memory Parsing
        if ext == ".docx":
            parsed_questions, parser_errors = parse_docx(file_bytes)
        elif ext == ".tex":
            text_content = file_bytes.decode("utf-8-sig", errors="replace")
            parsed_questions, parser_errors = parse_latex(text_content)
        elif ext == ".md":
            text_content = file_bytes.decode("utf-8-sig", errors="replace")
            parsed_questions, parser_errors = parse_markdown(text_content)
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format: {ext}",
            )

        # Zero Mutation Guard: In-Memory Pre-validation
        assert_zero_mutation_or_raise(parsed_questions, parser_errors)
        return parsed_questions, parser_errors

    parsed_questions, parser_errors = await run_in_threadpool(prepare_file)

    worker = await _source_worker(request)
    result = await replace_source_questions_atomically(
        db=worker, session_id=session_id, questions=parsed_questions,
        actor_id=current_user.id, source_revision=source_revision,
    )
    # Archival is best effort after the verified database commit.
    try:
        await upload_exam_file_to_storage(
            db=db, session_id=session_id, filename=filename, file_bytes=file_bytes,
            content_type=file.content_type,
        )
    except Exception:
        logger.warning("Source committed; archival unavailable.")
    saved_questions = result["questions"]

    # ADR-0001: only confirm_source_flow may schedule canonical preparation.
    return IngestSuccessResponse(
        session_id=session_id,
        source_revision=result["source_revision"],
        message="Exam file ingested and validated successfully",
        total_questions=len(saved_questions),
        questions=saved_questions,
    )


def _pdf_error(
    status_code: int, code: str, operation_id: UUID, *, phase: str = "extraction"
) -> HTTPException:
    return HTTPException(status_code, {
        "code": code, "operation_id": str(operation_id),
        "phase": phase, "source_write": "not_started",
    })


def _pdf_conflict(outcome: str) -> HTTPException:
    return HTTPException(409, {"code": {
        "key_conflict": "PDF_INGEST_KEY_CONFLICT",
        "closed_without_write": "PDF_INGEST_CLOSED",
        "source_changed": "PDF_SOURCE_CHANGED",
        "superseded": "PDF_SOURCE_CHANGED",
    }[outcome]})


async def _ingest_pdf(
    request: Request, file: UploadFile, db: Client, session_id: str, actor_id: str,
    operation_id: UUID, revision: UUID,
) -> PdfIngestSuccessResponse:
    state = request.app.state
    limiter = getattr(state, "pdf_ingest_limiter", None)
    if limiter is None:
        limiter = state.pdf_ingest_limiter = CapacityLimiter(3)
    try:
        limiter.acquire_nowait()
    except WouldBlock:
        raise _pdf_error(503, "PDF_BUSY", operation_id, phase="upload") from None

    try:
        return await _process_pdf(request, file, db, session_id, actor_id, operation_id, revision)
    finally:
        limiter.release()


async def _process_pdf(
    request: Request, file: UploadFile, db: Client, session_id: str, actor_id: str,
    operation_id: UUID, revision: UUID,
) -> PdfIngestSuccessResponse:
    file_bytes = await file.read(MAX_PDF_BYTES + 1)
    if not file_bytes or len(file_bytes) > MAX_PDF_BYTES:
        raise _pdf_error(400, "PDF_FILE_SIZE", operation_id, phase="upload")
    try:
        # Resolve the privileged DB only for PDFs, preserving the legacy route's dependencies.
        dependency = request.app.dependency_overrides.get(get_service_db, get_service_db)
        worker = await asyncio.to_thread(dependency)
    except RuntimeError:
        raise _pdf_error(503, "PDF_SERVICE_UNAVAILABLE", operation_id, phase="upload") from None

    digest = sha256(file_bytes).hexdigest()
    try:
        result = await apply_pdf_ingest(worker, session_id, actor_id, operation_id, revision, file_sha256=digest)
    except HTTPException as exc:
        if exc.status_code not in {503, 504}:
            raise
        # With a digest and no questions this RPC cannot write, even if it finishes late.
        raise _pdf_error(503, "PDF_SERVICE_UNAVAILABLE", operation_id, phase="upload") from None
    if result.get("outcome") == "open":
        try:
            with fail_after(3):
                pages = await run_in_process(inspect_pdf, file_bytes, cancellable=True)
        except PdfFileError as exc:
            raise _pdf_error(400, str(exc), operation_id, phase="upload") from None
        except TimeoutError:
            raise _pdf_error(503, "PDF_INSPECTION_TIMEOUT", operation_id, phase="upload") from None

        runtime = getattr(request.app.state, "ai_services", None)
        try:
            if runtime is None:
                raise GatewayError("API_KEY_MISSING")
            gateway = runtime.pdf_gateway if hasattr(runtime, "pdf_gateway") else runtime.gateway
            questions = await extract_pdf(gateway, file_bytes, pages)
        except PdfOutputError as exc:
            raise _pdf_error(502, str(exc), operation_id) from None
        except GatewayError as exc:
            if exc.code == "API_RATE_LIMIT":
                raise _pdf_error(429, "PDF_PROVIDER_LIMIT", operation_id) from None
            if exc.code in {"API_TIMEOUT", "JOB_DEADLINE"}:
                raise _pdf_error(504, "PDF_EXTRACTION_TIMEOUT", operation_id) from None
            raise _pdf_error(503, "PDF_SERVICE_UNAVAILABLE", operation_id) from None
        result = await apply_pdf_ingest(
            worker, session_id, actor_id, operation_id, revision, file_sha256=digest, questions=questions,
        )

    outcome = result.get("outcome")
    if outcome in {"key_conflict", "closed_without_write", "source_changed", "superseded"}:
        raise _pdf_conflict(outcome)
    if outcome != "committed":
        raise HTTPException(503, "Could not verify PDF ingestion outcome")
    saved = PdfIngestSuccessResponse(
        session_id=session_id, source_revision=result["source_revision"],
        message="Exam file ingested and validated successfully",
        total_questions=result["total_questions"], questions=result["questions"],
    )
    if result.get("created") is True:
        await upload_exam_file_to_storage(
            db, session_id, "exam.pdf", file_bytes, "application/pdf", pdf_operation_id=operation_id,
        )
    return saved


@router.post("/{session_id}/pdf-ingests/{operation_id}/reconcile")
@crud_rate_limit
async def reconcile_pdf_ingest(
    session_id: UUID,
    operation_id: UUID,
    payload: PdfIngestReconcileRequest,
    request: Request,
    response: Response,
    current_user: CurrentUser = Depends(get_current_user),
    worker: Client = Depends(get_service_db),
) -> PdfIngestCommitted | PdfIngestClosed:
    result = await apply_pdf_ingest(worker, str(session_id), current_user.id, operation_id, payload.source_revision)
    if result.get("outcome") == "committed":
        return PdfIngestCommitted.model_validate(result)
    if result.get("outcome") == "closed_without_write":
        return PdfIngestClosed()
    if result.get("outcome") == "key_conflict":
        raise _pdf_conflict("key_conflict")
    raise HTTPException(503, "Could not verify PDF ingestion outcome")


@router.post(
    "/{session_id}/ingest-text",
    response_model=IngestSuccessResponse,
    status_code=status.HTTP_200_OK,
    summary="Ingest raw exam text with safe in-memory validation",
)
@crud_rate_limit
async def ingest_text(
    session_id: str,
    payload: IngestTextRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> IngestSuccessResponse:
    """Ingest raw exam text (LaTeX or Markdown) for a session in draft status.

    Validates ownership, performs 100% in-memory parsing, raises HTTP 422 if incomplete,
    and executes atomic DB replacement on success.
    """
    await run_in_threadpool(_require_draft_ingestion, db, session_id, current_user.id)

    def prepare_text():
        raw_text = payload.raw_text.replace("\ufeff", "")

        # Parse with markdown parser or latex parser with intelligent detection and dual fallback
        is_latex = any(
            k in raw_text for k in ["\\begin{", "\\item", "\\textbf{", "\\documentclass", "\\section{"]
        )
        if is_latex:
            parsed_questions, parser_errors = parse_latex(raw_text)
            if not parsed_questions and not parser_errors:
                parsed_questions, parser_errors = parse_markdown(raw_text)
        else:
            parsed_questions, parser_errors = parse_markdown(raw_text)
            if not parsed_questions and not parser_errors:
                parsed_questions, parser_errors = parse_latex(raw_text)

        # Zero Mutation Guard: In-Memory Pre-validation
        assert_zero_mutation_or_raise(parsed_questions, parser_errors)
        return parsed_questions, parser_errors

    parsed_questions, parser_errors = await run_in_threadpool(prepare_text)

    worker = await _source_worker(request)
    result = await replace_source_questions_atomically(
        db=worker, session_id=session_id, questions=parsed_questions,
        actor_id=current_user.id, source_revision=payload.source_revision,
    )
    saved_questions = result["questions"]

    # ADR-0001: only confirm_source_flow may schedule canonical preparation.
    return IngestSuccessResponse(
        session_id=session_id,
        source_revision=result["source_revision"],
        message="Exam text ingested and validated successfully",
        total_questions=len(saved_questions),
        questions=saved_questions,
    )


@router.post(
    "/{session_id}/confirm-source",
    response_model=ConfirmSourceResponse,
    summary="Confirm source and prepare canonical Blueprints in background",
)
@crud_rate_limit
async def confirm_source(
    session_id: str,
    payload: ConfirmSourceRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
    service_db: Client = Depends(get_service_db),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> ConfirmSourceResponse:
    # ADR004: deprecated acknowledgment is ignored; SQL records silent audit.
    return await confirm_source_flow(
        session_id, current_user.id, idempotency_key, str(payload.source_revision),
        db, service_db, request, background_tasks
    )
