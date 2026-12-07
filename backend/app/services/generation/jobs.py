"""Durable-progress orchestrator with explicitly injected DB and AI adapters."""

import asyncio
import logging
import math
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Protocol, TypeVar
from uuid import UUID

from anyio import CancelScope

from app.models.generation_events import EventName, GenerationEventData, SessionOutcome
from app.services.generation.ai_batch_adapter import AIBatchAdapter, AIBatchInputs
from app.services.generation.ai_mapping import PreparedAIResult
from app.services.generation.events import EventBufferLease, GenerationEventBroker
from app.services.generation.job_contracts import (
    FALLBACK_WARNING,
    ConfirmedSourceFallback,
    GeneratedDraft,
    GenerationJobError,
    GenerationJobStore,
    GenerationPlan,
    GenerationQuotaExceeded,
    IncompleteGenerationSource,
    QuestionTarget,
)
from app.services.generation.job_repository import CloneJobInputs, GenerationJobRepository
from app.services.observability.runtime_registry import RuntimeRegistry

T = TypeVar("T")
logger = logging.getLogger(__name__)


def _is_shuffle_only(plan: GenerationPlan) -> bool:
    """A claimed job frozen as shuffle_only (mapping 1.2); never inferred from empty modes."""
    inputs = plan.inputs
    return (
        isinstance(inputs, CloneJobInputs)
        and inputs.context.get("mapping_version") in {"1.2", "1.3"}
        and inputs.context.get("generation_mode") == "shuffle_only"
    )


class ProviderCalls:
    """AI adapter wraps EACH raw outbound attempt, including repair/retry, here.

    Never wrap an entire generate/validate method. Local schema/math failures
    after a successful response are outside this boundary. SDK-hidden retries
    must be disabled or observed by the eventual AI adapter.
    """

    def __init__(
        self,
        store: GenerationJobStore,
        plan: GenerationPlan,
        registry: RuntimeRegistry,
        semaphore: asyncio.Semaphore,
        deadline: float,
    ) -> None:
        self._store = store
        self._plan = plan
        self._registry = registry
        self._semaphore = semaphore
        self.deadline = deadline
        self._count = plan.gemini_call_count

    async def send(self, outbound: Callable[[], Awaitable[T]]) -> T:
        async with asyncio.timeout_at(self.deadline):
            async with self._semaphore:
                if self._count >= 250:
                    raise GenerationQuotaExceeded("Gemini batch quota exhausted.")
                count = await self._store.reserve_gemini_call(self._plan)
                if type(count) is not int or not 1 <= count <= 250:
                    raise RuntimeError("Invalid durable reservation response.")
                self._count = max(self._count, count)
                if asyncio.get_running_loop().time() >= self.deadline:
                    raise TimeoutError("Generation deadline expired before transport.")
                handle = self._registry.begin_gemini_attempt()
                try:
                    result = await outbound()
                except asyncio.CancelledError:
                    handle.abandon()
                    raise
                except Exception:
                    handle.finish(failed=True)
                    raise
                else:
                    handle.finish(failed=False)
                    return result


class GenerationPipeline(Protocol):
    async def generate(
        self, plan: GenerationPlan, target: QuestionTarget, calls: ProviderCalls
    ) -> GeneratedDraft | None:
        """AI + four validators; None means no saveable candidate.

        A saveable candidate that fails validation after retries is returned
        with has_warning=True. Returning None never invents a placeholder row.
        """
        ...


@dataclass(frozen=True, slots=True)
class JobOutcome:
    status: SessionOutcome
    completed: int
    total: int
    error_code: str | None = None
    state_persisted: bool = True


class GenerationJobRunner:
    """One shared runner/worker; DB claim remains authoritative across restarts.

    Current items run in deterministic order. The shared provider semaphore
    bounds outbound requests across all jobs, not merely within a single job.
    """

    def __init__(
        self,
        pipeline: GenerationPipeline | None,
        events: GenerationEventBroker,
        registry: RuntimeRegistry,
        *,
        timeout_seconds: float = 600,
        batch: AIBatchAdapter | Callable[[], AIBatchAdapter] | None = None,
    ) -> None:
        if (
            isinstance(timeout_seconds, bool)
            or not math.isfinite(timeout_seconds)
            or not 0 < timeout_seconds <= 600
        ):
            raise ValueError("Job timeout must be positive and at most 600 seconds.")
        self._pipeline = pipeline
        self._batch = batch
        self._events = events
        self._registry = registry
        self._timeout = timeout_seconds
        self._provider_slots = asyncio.Semaphore(3)
        self._claims: dict[UUID, UUID | None] = {}
        self._buffer_leases: dict[UUID, EventBufferLease] = {}
        self._executing: set[UUID] = set()
        self._active_tasks: set[asyncio.Task[object]] = set()
        self._stopping = False
        self._claim_lock = asyncio.Lock()

    async def start(self) -> None:
        async with self._claim_lock:
            if self._active_tasks or self._claims:
                raise RuntimeError("Generation runner still has active jobs.")
            self._stopping = False

    async def claim(
        self, store: GenerationJobStore, session_id: UUID, *, retry: bool = False
    ) -> GenerationPlan:
        async with self._claim_lock:
            if self._stopping:
                raise GenerationJobError(
                    503, "ERR_GENERATION_UNAVAILABLE", "Generation worker is stopping."
                )
            if session_id in self._claims:
                raise GenerationJobError(
                    409, "ERR_ALREADY_GENERATING", "The session is already generating."
                )
            self._claims[session_id] = None
        buffer_lease = None
        try:
            buffer_lease = await self._events.reserve_session(session_id)
            # The store must compare timestamps inside its update/transaction.
            await store.fail_stale(
                session_id, cutoff=datetime.now(timezone.utc) - timedelta(minutes=12)
            )
            plan = await store.claim(session_id, retry=retry)
            if plan.session_id != session_id:
                raise ValueError("Claim returned another session.")
            await self._events.reopen(session_id)
            async with self._claim_lock:
                self._claims[session_id] = plan.job_id
                self._buffer_leases[session_id] = buffer_lease
            return plan
        except BaseException:
            with CancelScope(shield=True):
                if buffer_lease is not None:
                    await buffer_lease.close()
                async with self._claim_lock:
                    self._claims.pop(session_id, None)
            raise

    async def run(self, plan: GenerationPlan, store: GenerationJobStore) -> JobOutcome:
        task = asyncio.current_task()
        async with self._claim_lock:
            if (
                self._claims.get(plan.session_id) != plan.job_id
                or plan.session_id in self._executing
            ):
                raise GenerationJobError(
                    409, "ERR_ALREADY_GENERATING", "No pending claim is available for this job."
                )
            self._executing.add(plan.session_id)
            if task is not None:
                self._active_tasks.add(task)
            if self._stopping and task is not None:
                task.cancel()
        completed = set(plan.saved)
        total = len(plan.targets)
        code: str | None = None
        cancelled = False
        fatal = False
        saving_fallback = False
        handle = None
        try:
            handle = self._registry.begin_job(plan.session_id)
            deadline = asyncio.get_running_loop().time() + self._timeout
            async with asyncio.timeout_at(deadline):
                await self._emit(plan, "progress", len(completed))
                if isinstance(plan.inputs, CloneJobInputs):
                    for target in plan.targets:
                        if target not in completed:
                            await store.save_clone(plan, target)
                            completed.add(target)
                            await self._emit(plan, "question_done", len(completed), target=target)
                            await self._emit(plan, "progress", len(completed))
                elif isinstance(plan.inputs, AIBatchInputs):
                    for target in plan.targets:
                        if (
                            str(target.source_question_id) in plan.inputs.clone_source_ids
                            and target not in completed
                        ):
                            await store.save_clone(plan, target)
                            completed.add(target)
                            await self._emit(plan, "question_done", len(completed), target=target)
                            await self._emit(plan, "progress", len(completed))
                    if self._batch is None:
                        raise RuntimeError("AI batch service is unavailable.")
                    async def on_result(result: PreparedAIResult) -> None:
                        nonlocal saving_fallback
                        raw = result.raw_result
                        if (
                            result.exhausted_attempts and result.draft is None
                            and raw.attempts == 4 and raw.error_code is not None
                        ):
                            saving_fallback = True
                            await store.save_fallback(plan, ConfirmedSourceFallback(
                                result.target, raw.request_fingerprint, raw.error_code,
                            ))
                            saving_fallback = False
                            completed.add(result.target)
                            await self._emit(
                                plan, "warning", len(completed), target=result.target,
                                code=FALLBACK_WARNING, retry_count=3,
                            )
                            await self._emit(
                                plan, "question_done", len(completed), target=result.target, retry_count=3,
                            )
                            await self._emit(plan, "progress", len(completed))
                            return
                        # The full result, including failures and provenance, is
                        # committed before any browser progress is published.
                        await store.save_result(plan, result)
                        if result.draft is None:
                            await self._emit(
                                plan,
                                "warning",
                                len(completed),
                                target=result.target,
                                code="ERR_NO_SAVEABLE_CANDIDATE",
                            )
                            return
                        completed.add(result.target)
                        if result.draft.has_warning:
                            await self._emit(
                                plan,
                                "warning",
                                len(completed),
                                target=result.target,
                                draft=result.draft,
                                code="ERR_VALIDATION_WARNING",
                            )
                        await self._emit(
                            plan,
                            "question_done",
                            len(completed),
                            target=result.target,
                            draft=result.draft,
                        )
                        await self._emit(plan, "progress", len(completed))

                    batch = self._batch() if callable(self._batch) else self._batch
                    await batch.run(
                        plan, plan.inputs, store, deadline=deadline, on_result=on_result
                    )
                else:
                    if self._pipeline is None:
                        raise RuntimeError("Generation pipeline is unavailable.")
                    calls = ProviderCalls(
                        store, plan, self._registry, self._provider_slots, deadline
                    )
                    for target in plan.targets:
                        if target in completed:
                            continue
                        await self._emit(plan, "progress", len(completed), target=target)
                        draft = await self._pipeline.generate(plan, target, calls)
                        if draft is None:
                            await self._emit(
                                plan,
                                "warning",
                                len(completed),
                                target=target,
                                code="ERR_NO_SAVEABLE_CANDIDATE",
                            )
                            continue
                        draft = GeneratedDraft.model_validate(draft.model_dump())
                        await store.save_draft(plan, target, draft)
                        completed.add(target)
                        if draft.has_warning:
                            await self._emit(
                                plan,
                                "warning",
                                len(completed),
                                target=target,
                                draft=draft,
                                code="ERR_VALIDATION_WARNING",
                            )
                        await self._emit(
                            plan, "question_done", len(completed), target=target, draft=draft
                        )
                        await self._emit(plan, "progress", len(completed))
        except GenerationQuotaExceeded:
            code = "ERR_GEMINI_QUOTA_EXHAUSTED"
        except TimeoutError:
            code = "ERR_GENERATION_STORAGE_FAILURE" if saving_fallback else "ERR_GENERATION_TIMEOUT"
            fatal = saving_fallback
        except asyncio.CancelledError:
            code = "ERR_GENERATION_STORAGE_FAILURE" if saving_fallback else "ERR_GENERATION_INTERRUPTED"
            cancelled = True
            fatal = saving_fallback
        except IncompleteGenerationSource as exc:
            code = exc.code
            fatal = True
        except GenerationJobError as exc:
            code = exc.code if exc.code == "ERR_GENERATION_STORAGE_FAILURE" else "ERR_GENERATION_FAILED"
            fatal = True
        except Exception:
            code = "ERR_GENERATION_FAILED"
            fatal = True
        try:
            if len(completed) < total and code is None:
                code = "ERR_GENERATION_INCOMPLETE"
            outcome: SessionOutcome = (
                "failed"
                if fatal
                else "generated"
                if len(completed) == total
                else "partial_generated"
                if completed
                else "failed"
            )
            if outcome == "generated":
                code = None
            persisted = True
            try:
                # Bounded cleanup outside the expired job timeout. Fenced store
                # refuses stale workers and must not blindly retry uncertain writes.
                async with asyncio.timeout(10):
                    await store.finish(plan, outcome, error_code=code)
            except Exception:
                persisted = False
                code = "ERR_GENERATION_STORAGE_FAILURE"
            if persisted and outcome == "generated" and _is_shuffle_only(plan):
                # EXT-02 Step 3. A failure keeps the committed 'generated' state; the
                # owner can retry through POST /sessions/{id}/shuffle-only/confirm.
                try:
                    async with asyncio.timeout(10):
                        await store.confirm_shuffle_only(plan)
                except Exception:
                    logger.warning("Shuffle-only confirmation deferred for session %s", plan.session_id)
            try:
                await self._emit(
                    plan,
                    "error" if not persisted or outcome == "failed" else "done",
                    len(completed),
                    code=code,
                    outcome=outcome if persisted else None,
                )
            except Exception:
                # A notification failure must not rewrite an already committed state.
                pass
            result = JobOutcome(outcome, len(completed), total, code, persisted)
            if cancelled:
                raise asyncio.CancelledError
            return result
        finally:
            if handle is not None:
                handle.close()
            with CancelScope(shield=True):
                async with self._claim_lock:
                    buffer_lease = self._buffer_leases.pop(plan.session_id, None)
                    self._claims.pop(plan.session_id, None)
                    self._executing.discard(plan.session_id)
                    if task is not None:
                        self._active_tasks.discard(task)
                if buffer_lease is not None:
                    await buffer_lease.close()

    async def run_lazy(self, session_id: UUID, store: GenerationJobRepository) -> None:
        """Drain the current window under one durable lease."""
        task = asyncio.current_task()
        async with self._claim_lock:
            if self._stopping:
                return
            if task is not None:
                self._active_tasks.add(task)
        job_id = None
        lease = None
        handle = None
        plan = None
        completed: set[QuestionTarget] = set()
        visited_sources: set[UUID] = set()
        try:
            deadline = asyncio.get_running_loop().time() + self._timeout
            async with asyncio.timeout_at(deadline):
                job_id = await store.acquire_lazy(session_id)
                if job_id is None:
                    return
                lease = await self._events.reserve_session(session_id)
                await self._events.reopen(session_id)
                handle = self._registry.begin_job(session_id)

                while (dispatch := await store.next_lazy_targets(session_id, job_id)) is not None:
                    source_id, versions = dispatch
                    # The entire input is frozen for this lease. Reload the ledger
                    # when re-entering a source so cached sibling variants include
                    # the results already persisted during this lease.
                    if plan is None or source_id in visited_sources:
                        plan = await store.load_lazy_plan(session_id, job_id)
                        completed = set(plan.saved)
                    visited_sources.add(source_id)
                    targets = frozenset(
                        target for target in plan.targets
                        if target.source_question_id == source_id and target.version_index in versions
                    )
                    if len(targets) != len(versions) or targets & completed:
                        raise ValueError("Lazy dispatch no longer matches unsaved snapshot targets.")
                    if isinstance(plan.inputs, CloneJobInputs) or (
                        isinstance(plan.inputs, AIBatchInputs)
                        and str(source_id) in plan.inputs.clone_source_ids
                    ):
                        for target in sorted(targets, key=lambda target: target.version_index):
                            try:
                                await store.save_clone(plan, target)
                            except GenerationJobError as exc:
                                if exc.code != "ERR_GENERATION_DISPATCH_DEFERRED":
                                    raise
                                break
                            completed.add(target)
                            await self._emit(plan, "question_done", len(completed), target=target)
                        continue

                    await self._run_lazy_batch(plan, store, source_id, targets, completed, deadline)

                if plan is not None and len(completed) == len(plan.targets):
                    await self._emit(plan, "done", len(completed), outcome="generated")
        except (GenerationJobError, TimeoutError, ValueError):
            logger.warning("Lazy generation window interrupted for session %s", session_id, exc_info=True)
        finally:
            if handle is not None:
                handle.close()
            with CancelScope(shield=True):
                try:
                    if job_id is not None:
                        async with asyncio.timeout(10):
                            await store.release_lazy(session_id, job_id)
                except Exception:
                    logger.warning("Lazy generation lease cleanup deferred for session %s", session_id)
                finally:
                    if lease is not None:
                        await lease.close()
                    async with self._claim_lock:
                        if task is not None:
                            self._active_tasks.discard(task)

    async def _run_lazy_batch(
        self,
        plan: GenerationPlan,
        store: GenerationJobRepository,
        source_id: UUID,
        targets: frozenset[QuestionTarget],
        completed: set[QuestionTarget],
        deadline: float,
    ) -> None:
        if self._batch is None or not isinstance(plan.inputs, AIBatchInputs):
            raise RuntimeError("Lazy AI batch service is unavailable.")
        batch = self._batch() if callable(self._batch) else self._batch

        async def on_result(result: PreparedAIResult) -> None:
            raw = result.raw_result
            if raw.error_code == "LAZY_DISPATCH_DEFERRED":
                return
            if (
                result.exhausted_attempts and result.draft is None
                and raw.attempts == 4 and raw.error_code is not None
            ):
                await store.save_fallback(plan, ConfirmedSourceFallback(
                    result.target, raw.request_fingerprint, raw.error_code,
                ))
                await self._emit(
                    plan, "warning", len(completed), target=result.target,
                    code=FALLBACK_WARNING, retry_count=3,
                )
            else:
                await store.save_result(plan, result)
                if result.draft is None:
                    await self._emit(
                        plan, "warning", len(completed), target=result.target,
                        code="ERR_NO_SAVEABLE_CANDIDATE",
                    )
                    return
                if result.draft.has_warning:
                    await self._emit(
                        plan, "warning", len(completed), target=result.target, draft=result.draft,
                        code="ERR_VALIDATION_WARNING",
                    )
            completed.add(result.target)
            await self._emit(plan, "question_done", len(completed), target=result.target, draft=result.draft)

        await batch.run(
            plan, plan.inputs, store, deadline=deadline, on_result=on_result,
            selected=targets, reserve_versions=lambda versions: store.reserve_lazy_call(plan, source_id, versions),
        )

    async def shutdown(self, timeout_seconds: float = 10) -> bool:
        """Stop new claims and give active jobs a bounded cancellation window."""
        async with self._claim_lock:
            self._stopping = True
            tasks = tuple(self._active_tasks)
            pending = [
                self._buffer_leases.pop(session_id)
                for session_id in tuple(self._buffer_leases)
                if session_id not in self._executing
            ]
            for session_id in tuple(self._claims):
                if session_id not in self._executing:
                    self._claims.pop(session_id, None)
        for lease in pending:
            await lease.close()
        for task in tasks:
            task.cancel()
        if tasks:
            _, unfinished = await asyncio.wait(tasks, timeout=timeout_seconds)
            return not unfinished
        return True

    async def _emit(
        self,
        plan: GenerationPlan,
        event: EventName,
        completed: int,
        *,
        target: QuestionTarget | None = None,
        draft: GeneratedDraft | None = None,
        code: str | None = None,
        outcome: SessionOutcome | None = None,
        retry_count: int = 0,
    ) -> None:
        messages = {
            "progress": "Generating exam questions.",
            "question_done": "Question saved successfully.",
            "warning": "Question requires teacher review.",
            "error": "Generation could not complete this operation.",
            "done": "Generation completed.",
        }
        message = messages[event]
        if outcome == "partial_generated":
            message = "Generation stopped with some questions still missing."
        await self._events.publish(
            plan.session_id,
            event,
            GenerationEventData(
                timestamp=datetime.now(timezone.utc),
                question_no=target.question_no if target else None,
                version_index=target.version_index if target else None,
                status="warning"
                if event in {"warning", "error"}
                else "done"
                if event in {"done", "question_done"}
                else "generating",
                percent_complete=completed * 100 / len(plan.targets),
                retry_count=draft.retry_count if draft else retry_count,
                error_code=code,
                error_message="Generation could not complete this operation." if code else None,
                session_status=outcome,
                completed_count=completed,
                total_count=len(plan.targets),
                message=message,
            ),
        )
