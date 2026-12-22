"""Bridge a server-owned job snapshot to the existing async AI batch service.

This module does not create clients, confirm sources, implement SQL, publish SSE
or register routes. Its required callback owns durable persistence and must
commit before returning or reporting progress to a browser.
"""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, field_validator

from app.models.generation import BatchResult, QuestionResult
from app.models.question_type import MAX_QUESTIONS
from app.models.schemas import SourceQuestion
from app.services.generation.ai_mapping import PreparedAIResult, prepare_question_result
from app.services.generation.ai_request_context import JobRequestReservation
from app.services.generation.job_contracts import (
    GenerationJobError,
    GenerationJobStore,
    GenerationPlan,
    IncompleteGenerationSource,
    QuestionTarget,
)
from app.services.generation.service import GenerationService


class AIBatchInputs(BaseModel):
    """Explicit server-supplied inputs, not an HTTP request or DB schema.

    The stored confirmation hash must come from the trusted confirmation flow.
    Accepting it here is not proof that a user has confirmed the source.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    sources: tuple[SourceQuestion, ...] = Field(min_length=1, max_length=MAX_QUESTIONS)
    blueprints: dict[str, dict[str, Any]]
    confirmed_source_hash: StrictStr
    base_seed: StrictInt
    variation_modes: tuple[StrictStr, ...]
    completed: tuple[QuestionResult, ...]
    snapshot_id: UUID | None = None
    confirmation_id: UUID | None = None
    frozen_sources: dict[str, dict[str, Any]] = Field(default_factory=dict)
    committed_fallbacks: frozenset[tuple[int, str]] = frozenset()
    mapping_version: str = "1.2"
    source_variation_modes: dict[str, tuple[StrictStr, ...]] | None = None
    clone_source_ids: frozenset[str] = frozenset()

    @field_validator("confirmed_source_hash")
    @classmethod
    def nonblank_hash(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A stored source confirmation hash is required.")
        return value


def _check_plan_inputs(plan: GenerationPlan, inputs: AIBatchInputs) -> None:
    source_numbers = {target.source_question_id: target.question_no for target in plan.targets}
    expected_order = sorted(source_numbers, key=lambda key: source_numbers[key])
    source_ids = [UUID(source.id) for source in inputs.sources]
    if source_ids != expected_order:
        raise ValueError("AI sources do not match the plan's ordered source identities.")
    if set(inputs.blueprints) != {source.id for source in inputs.sources}:
        raise ValueError("AI Blueprints do not cover the job sources.")
    if inputs.source_variation_modes is not None:
        from app.services.generation.mode_mapper import question_policy

        expected = {
            key: tuple(question_policy(blueprint, inputs.mapping_version)["canonical_dimensions"])
            for key, blueprint in inputs.blueprints.items()
        }
        if inputs.source_variation_modes != expected or inputs.clone_source_ids != {
            key for key, dimensions in expected.items() if not dimensions
        }:
            raise ValueError("Per-question inputs differ from frozen Blueprint policy.")
    elif inputs.clone_source_ids:
        raise ValueError("Mixed Clone requires a per-question policy.")
    cached: set[QuestionTarget] = set()
    indices = {source_id: index for index, source_id in enumerate(source_ids)}
    for result in inputs.completed:
        prepared = prepare_question_result(result, plan)
        if prepared.target in cached or prepared.draft is None or result.candidate is None:
            raise ValueError("Expected unique saveable completed AI results.")
        expected_seed = (
            inputs.base_seed
            + result.version_index * 1000
            + indices[UUID(result.source_question_id)]
        )
        if result.candidate.seed != expected_seed:
            raise ValueError("Completed AI result does not match the job seed.")
        cached.add(prepared.target)
    fallback_targets = {
        target for target in plan.targets
        if (target.version_index, str(target.source_question_id)) in inputs.committed_fallbacks
    }
    if (
        len(fallback_targets) != len(inputs.committed_fallbacks)
        or cached & fallback_targets
        or cached | fallback_targets != {
            target for target in plan.saved
            if str(target.source_question_id) not in inputs.clone_source_ids
        }
        or any(str(target.source_question_id) in inputs.clone_source_ids for target in cached | fallback_targets)
    ):
        raise ValueError("Completed AI and fallback records do not match the committed job targets.")


class AIBatchAdapter:
    def __init__(self, service: GenerationService) -> None:
        # Inject AIRuntime.generation; never create another key pool or service.
        self._service = service

    async def run(
        self,
        plan: GenerationPlan,
        inputs: AIBatchInputs,
        store: GenerationJobStore,
        *,
        deadline: float,
        on_result: Callable[[PreparedAIResult], Awaitable[None]],
        selected: frozenset[QuestionTarget] | None = None,
        reserve_versions: Callable[[tuple[int, ...]], Awaitable[int | None]] | None = None,
    ) -> BatchResult:
        # Revalidate nested mutable models and detach every external reference
        # before the first await. A frozen model alone is not a deep snapshot.
        snapshot = AIBatchInputs.model_validate(inputs.model_dump())
        _check_plan_inputs(plan, snapshot)
        targets = frozenset(plan.targets) if selected is None else selected
        if not targets or not targets <= frozenset(plan.targets):
            raise ValueError("Selected targets must belong to the frozen plan.")
        reservation = JobRequestReservation(store, plan, deadline)
        callback_lock = asyncio.Lock()
        attempted: set[QuestionTarget] = set()
        acknowledged: set[QuestionTarget] = set()
        callback_failure: BaseException | None = None

        async def reserve_selected(versions: tuple[int, ...]) -> None:
            assert reserve_versions is not None
            await reservation.reserve(lambda: reserve_versions(versions))

        async def deliver(result: QuestionResult) -> None:
            nonlocal callback_failure
            reservation.raise_if_failed()
            prepared = prepare_question_result(result, plan)
            async with callback_lock:
                reservation.raise_if_failed()
                if callback_failure is not None:
                    raise callback_failure
                if (
                    prepared.target in plan.saved
                    or prepared.target in attempted
                    or prepared.target not in targets
                    or str(prepared.target.source_question_id) in snapshot.clone_source_ids
                ):
                    raise ValueError("AI must deliver each new AI target only once.")
                attempted.add(prepared.target)
                try:
                    await on_result(prepared)
                except BaseException as exc:
                    callback_failure = exc
                    raise
                acknowledged.add(prepared.target)

        try:
            async with asyncio.timeout_at(deadline):
                policy_args: dict[str, Any] = {} if snapshot.source_variation_modes is None else {
                    "source_variation_modes": snapshot.source_variation_modes,
                    "clone_source_ids": snapshot.clone_source_ids,
                }
                if snapshot.mapping_version == "1.3":
                    policy_args["mapping_version"] = snapshot.mapping_version
                if selected is not None:
                    policy_args["selected_slots"] = frozenset(
                        (target.version_index, str(target.source_question_id)) for target in targets
                    )
                if reserve_versions is not None:
                    policy_args["reserve_versions"] = reserve_selected
                batch = await self._service.generate_exam_drafts(
                    list(snapshot.sources),
                    snapshot.blueprints,
                    confirmed_source_hash=snapshot.confirmed_source_hash,
                    n_versions=max(target.version_index for target in plan.targets),
                    context=reservation.context,
                    base_seed=snapshot.base_seed,
                    variation_modes=list(snapshot.variation_modes),
                    completed=list(snapshot.completed),
                    on_result=deliver,
                    committed_fallbacks=snapshot.committed_fallbacks,
                    **policy_args,
                )
        except asyncio.CancelledError:
            raise
        except Exception:
            reservation.raise_if_failed()
            if isinstance(callback_failure, (GenerationJobError, IncompleteGenerationSource)):
                raise callback_failure
            raise
        reservation.raise_if_failed()
        if callback_failure is not None:
            raise callback_failure
        checked = BatchResult.model_validate(batch.model_dump())
        results = [prepare_question_result(result, plan) for result in checked.results]
        keys = [result.target for result in results]
        ai_targets = {
            target for target in targets
            if (target.version_index, str(target.source_question_id)) not in snapshot.committed_fallbacks
            and str(target.source_question_id) not in snapshot.clone_source_ids
        }
        if len(keys) != len(ai_targets) or set(keys) != ai_targets:
            raise ValueError("AI batch did not return exactly the planned targets.")
        if acknowledged != ai_targets - set(plan.saved):
            raise ValueError("AI batch returned before all new result callbacks completed.")
        completed_count = len(targets - ai_targets) + sum(
            result.draft is not None for result in results
        )
        expected_status = (
            "generated"
            if completed_count == len(targets)
            else "partial_generated"
            if completed_count
            else "failed"
        )
        if checked.status != expected_status:
            raise ValueError("AI batch status does not match its results.")
        return checked
