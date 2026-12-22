"""Generation HTTP factory requiring real durable store and AI runner wiring."""

from collections.abc import Callable
from functools import partial
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from slowapi import Limiter
from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.api.dependencies import assert_ownership, get_current_user, get_user_db
from app.core.rate_limit import generation_focus_rate_limit, generation_rate_limit
from app.core.rate_limit import limiter as default_limiter
from app.models.question_type import MAX_QUESTIONS
from app.models.schemas import CurrentUser
from app.services.generation.job_contracts import GenerationJobError, GenerationJobStore
from app.services.generation.job_repository import GenerationJobRepository
from app.services.generation.jobs import GenerationJobRunner


class GenerationAccepted(BaseModel):
    session_id: UUID
    status: Literal["generating"] = "generating"
    lazy: Literal[True] | None = None


class GenerationFocusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    snapshot_id: UUID
    source_position: Annotated[int, Field(strict=True, ge=1, le=MAX_QUESTIONS)]
    expected_revision: Annotated[int, Field(strict=True, ge=0, le=2147483647)]
    retry: StrictBool = False


def create_generation_job_router(
    store_factory: Callable[[Client], GenerationJobStore],
    *,
    runner: GenerationJobRunner,
    limiter_instance: Limiter = default_limiter,
    enable_lazy: bool = False,
) -> APIRouter:
    router = APIRouter()
    limit_generate = partial(generation_rate_limit, limiter_instance=limiter_instance)
    limit_focus = partial(generation_focus_rate_limit, limiter_instance=limiter_instance)

    async def start(
        session_id: UUID,
        user: CurrentUser,
        db: Client,
        background_tasks: BackgroundTasks,
        *,
        retry: bool,
    ) -> GenerationAccepted:
        await run_in_threadpool(assert_ownership, "exam_sessions", str(session_id), user.id, db=db)
        try:
            store = store_factory(db)
            if enable_lazy and not retry and isinstance(store, GenerationJobRepository):
                if await store.start_lazy(session_id, str(user.id)):
                    background_tasks.add_task(runner.run_lazy, session_id, store)
                    return GenerationAccepted(session_id=session_id, lazy=True)
            plan = await runner.claim(store, session_id, retry=retry)
        except GenerationJobError as exc:
            detail: dict[str, object] = {"code": exc.code, "message": exc.message}
            if exc.question_numbers:
                detail["question_numbers"] = list(exc.question_numbers)
            raise HTTPException(exc.status_code, detail) from exc
        except Exception:
            raise HTTPException(
                503,
                {
                    "code": "ERR_GENERATION_UNAVAILABLE",
                    "message": "Generation is temporarily unavailable. Verify session state before retrying.",
                },
            ) from None
        background_tasks.add_task(runner.run, plan, store)
        return GenerationAccepted(session_id=session_id)

    @router.post(
        "/{session_id}/generate", response_model=GenerationAccepted,
        response_model_exclude_none=True, status_code=202,
    )
    @limit_generate
    async def generate(
        session_id: UUID,
        request: Request,
        response: Response,
        background_tasks: BackgroundTasks,
        user: CurrentUser = Depends(get_current_user),
        db: Client = Depends(get_user_db),
    ) -> GenerationAccepted:
        return await start(session_id, user, db, background_tasks, retry=False)

    @router.post(
        "/{session_id}/retry-generation", response_model=GenerationAccepted,
        response_model_exclude_none=True, status_code=202,
    )
    @limit_generate
    async def retry_generation(
        session_id: UUID,
        request: Request,
        response: Response,
        background_tasks: BackgroundTasks,
        user: CurrentUser = Depends(get_current_user),
        db: Client = Depends(get_user_db),
    ) -> GenerationAccepted:
        return await start(session_id, user, db, background_tasks, retry=True)

    @router.put("/{session_id}/generation-focus")
    @limit_focus
    async def set_generation_focus(
        session_id: UUID,
        request: Request,
        response: Response,
        body: GenerationFocusRequest,
        background_tasks: BackgroundTasks,
        user: CurrentUser = Depends(get_current_user),
        db: Client = Depends(get_user_db),
    ) -> dict[str, object]:
        await run_in_threadpool(assert_ownership, "exam_sessions", str(session_id), user.id, db=db)
        store = store_factory(db)
        if not isinstance(store, GenerationJobRepository):
            raise HTTPException(503, "Generation focus is unavailable.")
        try:
            focus = await store.set_focus(
                session_id, body.snapshot_id, body.source_position, body.expected_revision,
                retry=body.retry,
            )
        except GenerationJobError as exc:
            raise HTTPException(exc.status_code, {"code": exc.code, "message": exc.message}) from exc
        if focus.pop("conflict", None) is not False:
            raise HTTPException(409, {"code": "ERR_GENERATION_FOCUS_CONFLICT", "focus": focus})
        if focus.get("generation_complete") is not True and focus.get("lease_active") is not True:
            background_tasks.add_task(runner.run_lazy, session_id, store)
        return focus

    return router
