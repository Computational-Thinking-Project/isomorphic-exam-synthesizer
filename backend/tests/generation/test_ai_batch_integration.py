"""Real service/gateway/validators, offline SDK transport and persistence fixtures."""

import asyncio
import json
import time
from copy import deepcopy
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock, Mock
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from pydantic import SecretStr

from app.core.config import Settings
from app.models.generation import (
    Candidate,
    CandidatePayload,
    QuestionResult,
    ShortAnswerDraft,
    StepByStepSolution,
    TrueFalseDraft,
    ValidationReport,
)
from app.models.generation_events import GenerationEventData
from app.models.schemas import SourceQuestion
from app.services.ai.gateway import GatewayError, GeminiGateway, RequestContext
from app.services.blueprint.adapters import prepare_sources
from app.services.blueprint.common import ToolError, canonical
from app.services.blueprint.service import source_fingerprint
from app.services.generation.ai_batch_adapter import AIBatchAdapter, AIBatchInputs
from app.services.generation.events import GenerationEventBroker
from app.services.generation.job_contracts import (
    GenerationJobError,
    GenerationJobStore,
    GenerationPlan,
    GenerationQuotaExceeded,
    IncompleteGenerationSource,
    QuestionTarget,
)
from app.services.generation.jobs import GenerationJobRunner
from app.services.generation.service import GenerationService, candidate_identity, data_identity
from app.services.observability.runtime_registry import RuntimeRegistry
from app.services.validator.base import CheckResult
from app.services.validator.pipeline import CandidateValidator


class FixtureStore:
    """No real database: verifies callback ordering, not SQL atomicity or RLS."""

    def __init__(self):
        self.count = 0
        self.rows = {}

    async def reserve_gemini_call(self, plan):
        if self.count >= 250:
            raise GenerationQuotaExceeded()
        self.count += 1
        return self.count

    async def save(self, prepared):
        if prepared.draft is not None:
            assert prepared.target not in self.rows
            self.rows[prepared.target] = prepared.raw_result.model_copy(deep=True)


@pytest_asyncio.fixture
async def ai_case(monkeypatch):
    data = json.loads(
        (Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8")
    )
    source = SourceQuestion.model_validate(data["source"])
    responses = deepcopy(data["candidates"])
    calls = []

    async def send(**kwargs):
        calls.append(kwargs)
        value = responses.pop(0)
        if "variants" in kwargs["config"].response_json_schema.get("properties", {}) and isinstance(value, dict):
            value = {"variants": [
                {"version_index": 1, "candidate": value},
                {"version_index": 2, "candidate": responses.pop(0)},
            ]}
        return SimpleNamespace(
            text=value if isinstance(value, str) else canonical(value),
            candidates=[SimpleNamespace(finish_reason="STOP")],
            model_version="offline-transport",
            usage_metadata=None,
        )

    sdk_send = AsyncMock(side_effect=send)
    sdk = SimpleNamespace(
        aio=SimpleNamespace(models=SimpleNamespace(generate_content=sdk_send), aclose=AsyncMock()),
        close=Mock(),
    )
    monkeypatch.setattr("app.services.ai.gateway.genai.Client", lambda **kwargs: sdk)
    settings = Settings(
        _env_file=None,
        GEMINI_API_KEY=SecretStr("offline-test-key"),
        GEMINI_API_KEY_1=SecretStr(""),
        GEMINI_API_KEY_2=SecretStr(""),
        GEMINI_API_KEY_3=SecretStr(""),
    )
    gateway = GeminiGateway(settings)
    service = GenerationService(gateway, CandidateValidator(timeout=1))
    store = FixtureStore()
    plan = GenerationPlan(
        uuid4(),
        uuid4(),
        tuple(QuestionTarget(UUID(source.id), 1, v) for v in (1, 2)),
        frozenset(),
        0,
        None,
    )
    inputs = AIBatchInputs(
        sources=(source,),
        blueprints={source.id: data["blueprint"]},
        confirmed_source_hash=source_fingerprint(prepare_sources([source])),
        base_seed=100,
        variation_modes=("context",),
        completed=(),
    )
    try:
        yield SimpleNamespace(
            adapter=AIBatchAdapter(service),
            service=service,
            plan=plan,
            inputs=inputs,
            store=store,
            calls=calls,
            sdk_send=sdk_send,
            responses=responses,
            data=data,
        )
    finally:
        await gateway.aclose()


async def execute(case, *, plan=None, inputs=None, callback=None, deadline=None):
    return await case.adapter.run(
        case.plan if plan is None else plan,
        case.inputs if inputs is None else inputs,
        cast(GenerationJobStore, case.store),
        deadline=time.monotonic() + 30 if deadline is None else deadline,
        on_result=case.store.save if callback is None else callback,
    )


@pytest.mark.asyncio
async def test_solution_set_candidate_reaches_persistence_callback(ai_case):
    """Real validator and adapter, with offline transport and fixture persistence."""
    case = ai_case
    candidate = {
        "question_text": "Tìm tập nghiệm của phương trình $x^2-5x+6=0$?",
        "options": [r"$\{1,6\}$", r"$\{-2,-3\}$", r"$\{-1,-6\}$", r"$\{2,3\}$"],
        "correct_key": "D",
        "solution": {
            "correct_key": "D", "final_answer": r"$\{2,3\}$",
            "steps": [{"explanation": "Phân tích thành nhân tử.", "latex": "(x-2)(x-3)=0"}],
        },
    }
    case.responses[:] = [candidate]
    case.service.validator.timeout = 10
    target = case.plan.targets[0]
    try:
        result = await case.adapter.run(
            case.plan, case.inputs, cast(GenerationJobStore, case.store),
            deadline=time.monotonic() + 45, on_result=case.store.save,
            selected=frozenset({target}), reserve_versions=AsyncMock(return_value=1),
        )
        assert result.results[0].candidate is not None
        assert result.results[0].attempts == 1
        assert case.sdk_send.await_count == 1
        assert target in case.store.rows
        report = case.store.rows[target].validation
        assert report is not None and not report.failures
        assert not any(c.check_name == "validation_aggregate" for c in report.checks)
        assert next(c for c in report.checks if c.check_name == "no_duplicates").passed
        assert next(c for c in report.checks if c.check_name == "answer_verified").passed
    finally:
        await case.service.validator.aclose()


@pytest.mark.asyncio
async def test_selected_slot_keeps_frozen_version_and_reserves_only_its_transport(ai_case):
    case = ai_case
    target = case.plan.targets[1]
    reserve = AsyncMock(return_value=1)
    result = await case.adapter.run(
        case.plan,
        case.inputs,
        cast(GenerationJobStore, case.store),
        deadline=time.monotonic() + 30,
        on_result=case.store.save,
        selected=frozenset({target}),
        reserve_versions=reserve,
    )
    reserve.assert_awaited_once_with((2,))
    assert case.sdk_send.await_count == 1
    assert case.store.count == 0
    assert set(case.store.rows) == {target}
    assert result.results[0].version_index == 2
    assert result.results[0].candidate.seed == 2100


@pytest.mark.asyncio
async def test_queued_teacher_regeneration_gets_next_provider_slot(ai_case):
    gateway = ai_case.service.gateway
    gateway._semaphore = asyncio.Semaphore(1)
    deadline = time.monotonic() + 10
    reserve = AsyncMock()
    order = []

    async def dispatch(priority):
        async with gateway._provider_slot(RequestContext(deadline, reserve, priority)):
            order.append(priority)

    async with gateway._provider_slot(RequestContext(deadline, reserve)):
        initial = asyncio.create_task(dispatch("initial"))
        await asyncio.sleep(0)
        targeted = asyncio.create_task(dispatch("review"))
        await asyncio.sleep(0)
        assert not order
    await asyncio.gather(initial, targeted)
    assert order == ["review", "initial"]


@pytest.mark.asyncio
async def test_batch_transport_exhaustion_reaches_workers_confirmed_source_fallback(ai_case, monkeypatch):
    case = ai_case
    monkeypatch.setattr("app.services.generation.service.asyncio.sleep", AsyncMock())
    case.sdk_send.side_effect = GatewayError("API_TIMEOUT", retryable=True)
    plan = replace(case.plan, inputs=case.inputs)
    case.store.fail_stale = AsyncMock()
    case.store.claim = AsyncMock(return_value=plan)
    case.store.save_fallback = AsyncMock()
    case.store.save_draft = AsyncMock()
    case.store.finish = AsyncMock()
    registry = RuntimeRegistry()
    registry.start()
    runner = GenerationJobRunner(None, GenerationEventBroker(), registry, batch=case.adapter)
    claimed = await runner.claim(case.store, plan.session_id)
    outcome = await runner.run(claimed, case.store)
    assert outcome.status == "generated" and outcome.completed == 2
    assert case.sdk_send.await_count == case.store.count == 4
    assert case.store.save_fallback.await_count == 2
    assert [call.args[1].target for call in case.store.save_fallback.await_args_list] == list(plan.targets)
    case.store.save_draft.assert_not_awaited()


@pytest.mark.asyncio
async def test_two_versions_commit_before_sse_and_keep_honest_warnings(ai_case):
    case = ai_case
    events = GenerationEventBroker()
    registry = RuntimeRegistry()
    registry.start()
    frames = []

    async def watch():
        async for frame in events.stream(case.plan.session_id, registry=registry):
            frames.append(frame)

    watcher = asyncio.create_task(watch())
    await asyncio.sleep(0)

    async def commit_then_notify(prepared):
        await case.store.save(prepared)
        assert prepared.target in case.store.rows
        await events.publish(
            case.plan.session_id,
            "question_done",
            GenerationEventData(
                timestamp=datetime.now(timezone.utc),
                status="done",
                percent_complete=len(case.store.rows) * 50,
                completed_count=len(case.store.rows),
                total_count=2,
                question_no=prepared.target.question_no,
                version_index=prepared.target.version_index,
            ),
        )

    batch = await execute(case, callback=commit_then_notify)
    await events.publish(
        case.plan.session_id,
        "done",
        GenerationEventData(
            timestamp=datetime.now(timezone.utc),
            status="done",
            percent_complete=100,
            completed_count=2,
            total_count=2,
            session_status=batch.status,
        ),
    )
    await asyncio.wait_for(watcher, 1)
    assert batch.status == "generated" and case.store.count == len(case.calls) == 1
    assert len(case.store.rows) == 2
    assert len({candidate_identity(row.candidate) for row in batch.results}) == 2
    assert all(
        row.candidate.has_warning and row.validation.requires_teacher_review
        for row in batch.results
    )
    updates = [
        json.loads(frame.split("data: ", 1)[1])
        for frame in frames
        if "event: question_done" in frame
    ]
    assert [update["completed_count"] for update in updates] == [1, 2]
    assert registry.snapshot().active_sse_connections == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("first_version", [1])
async def test_save_failure_preserves_acknowledged_rows_and_resume_skips_them(
    ai_case, monkeypatch, first_version
):
    case = ai_case
    saved_targets = []
    failed_results = []
    delivered_targets = []
    real_batch = case.service.generate_exam_drafts

    async def ordered_batch(*args, **kwargs):
        deliver = kwargs["on_result"]
        first_acknowledged = asyncio.Event()

        async def ordered_result(result):
            # Gate before entering the adapter's callback lock. Waiting inside
            # save would deadlock if the other version acquired that lock first.
            if result.version_index != first_version:
                await first_acknowledged.wait()
            await deliver(result)
            if result.version_index == first_version:
                first_acknowledged.set()

        kwargs["on_result"] = ordered_result
        return await real_batch(*args, **kwargs)

    async def save(prepared):
        assert prepared.draft is not None
        delivered_targets.append(prepared.target)
        if not saved_targets:
            await case.store.save(prepared)
            assert prepared.target in case.store.rows
            saved_targets.append(prepared.target)
        else:
            failed_results.append(prepared)
            raise ConnectionError("simulated persistence failure")

    with monkeypatch.context() as patch:
        patch.setattr(case.service, "generate_exam_drafts", ordered_batch)
        with pytest.raises(ConnectionError, match="simulated persistence failure") as error:
            await execute(case, callback=save)
    assert str(error.value) == "simulated persistence failure"
    assert [target.version_index for target in delivered_targets] == [
        first_version,
        3 - first_version,
    ]
    assert len(saved_targets) == len(failed_results) == 1
    saved_target = saved_targets[0]
    failed = failed_results[0]
    assert set(case.store.rows) == {saved_target}
    assert failed.target not in case.store.rows
    previous = case.store.rows[saved_target].model_dump(mode="json")
    saved_json = case.store.rows[saved_target].model_dump_json()
    restored = QuestionResult.model_validate_json(saved_json)
    assert restored.model_dump(mode="json") == previous
    plan = replace(case.plan, saved=frozenset(case.store.rows), gemini_call_count=case.store.count)
    inputs = case.inputs.model_copy(update={"completed": (restored,)})

    # Replace any remaining fixture replies with exactly the unsaved candidate;
    # resume must not depend on the fixture queue's size or candidate ordering.
    assert len(case.calls) == case.store.count == 1
    assert failed.raw_result.candidate is not None
    payload = CandidatePayload.model_validate(
        {name: getattr(failed.raw_result.candidate, name) for name in Candidate.model_fields}
    )
    case.responses[:] = [payload.model_dump(mode="json")]
    requests_before = len(case.calls)
    resumed_targets = []

    async def save_missing(prepared):
        assert prepared.target not in plan.saved
        resumed_targets.append(prepared.target)
        await case.store.save(prepared)

    batch = await execute(case, plan=plan, inputs=inputs, callback=save_missing)
    assert batch.status == "generated" and len(case.calls) == requests_before + 1
    assert case.store.count == plan.gemini_call_count + 1 == len(case.calls)
    assert resumed_targets == [failed.target]
    assert len(batch.results) == 2 and set(case.store.rows) == set(plan.targets)
    assert all(result.candidate is not None for result in batch.results)
    assert restored in batch.results
    assert case.responses == []
    assert case.store.rows[saved_target].model_dump(mode="json") == previous


@pytest.mark.asyncio
async def test_duplicate_candidates_retry_inside_the_real_batch_service(ai_case):
    case = ai_case
    case.responses[:] = [
        deepcopy(case.data["candidates"][0]),
        deepcopy(case.data["candidates"][0]),
        deepcopy(case.data["candidates"][1]),
    ]
    batch = await execute(case)
    assert batch.status == "generated" and case.store.count == len(case.calls) == 2
    assert sorted(result.attempts for result in batch.results) == [1, 2]
    assert len({candidate_identity(row.candidate) for row in batch.results}) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("problem", ["hash", "blueprint", "mode"])
async def test_real_preflight_rejects_invalid_inputs_before_quota(ai_case, problem):
    case = ai_case
    inputs = case.inputs.model_copy(deep=True)
    if problem == "hash":
        inputs = inputs.model_copy(update={"confirmed_source_hash": "not-the-confirmed-hash"})
    elif problem == "blueprint":
        blueprint = inputs.blueprints[inputs.sources[0].id]
        blueprint["requirement"]["source"]["content"][0]["text"] += " changed"
    else:
        inputs = inputs.model_copy(update={"variation_modes": ("NUMERICAL",)})
    with pytest.raises(ToolError):
        await execute(case, inputs=inputs)
    assert case.store.count == 0 and case.calls == []


@pytest.mark.asyncio
async def test_real_quota_exhaustion_returns_partial_without_fake_rows(ai_case):
    case = ai_case
    case.store.count = 249
    case.responses[:] = [case.data["candidates"][0], case.data["candidates"][0]]
    batch = await execute(case, plan=replace(case.plan, gemini_call_count=249))
    assert batch.status == "partial_generated" and case.store.count == 250
    assert len(case.calls) == len(case.store.rows) == 1
    failed = [result for result in batch.results if result.candidate is None]
    assert len(failed) == 1 and failed[0].error_code == "REQUEST_BUDGET_EXHAUSTED"


@pytest.mark.asyncio
async def test_stale_completed_fingerprint_is_rejected_before_another_request(ai_case):
    case = ai_case
    plan = replace(case.plan, targets=case.plan.targets[:1])
    batch = await execute(case, plan=plan)
    cached = batch.results[0].model_copy(deep=True)
    cached.request_fingerprint = "stale-result"
    inputs = case.inputs.model_copy(update={"completed": (cached,)})
    resume = replace(plan, saved=frozenset(plan.targets), gemini_call_count=case.store.count)
    calls_before = len(case.calls)
    with pytest.raises(ToolError) as error:
        await execute(case, plan=resume, inputs=inputs)
    assert error.value.code == "RESUME_MISMATCH"
    assert len(case.calls) == calls_before and len(case.store.rows) == 1


@pytest.mark.asyncio
async def test_schema_exhaustion_keeps_errors_without_inventing_drafts(ai_case):
    case = ai_case
    plan = replace(case.plan, targets=case.plan.targets[:1])
    case.responses[:] = ["not JSON"] * 4
    delivered = []

    async def receive(prepared):
        delivered.append(prepared)
        await case.store.save(prepared)

    batch = await execute(case, plan=plan, callback=receive)
    assert batch.status == "failed" and batch.results[0].candidate is None
    assert batch.results[0].error_code is not None
    assert batch.results[0].attempts == 3
    assert delivered[0].draft is None and not delivered[0].exhausted_attempts and case.store.rows == {}
    assert case.store.count == len(case.calls) == 3


@pytest.mark.asyncio
async def test_four_validation_failures_leave_the_slot_incomplete(ai_case, monkeypatch):
    case = ai_case
    plan = replace(case.plan, targets=case.plan.targets[:1])
    case.responses[:] = [case.data["candidates"][0]] * 4
    validate = AsyncMock(return_value=ValidationReport(checks=[
        CheckResult(check_name="syntax", passed=False, status="failed"),
    ]))
    monkeypatch.setattr(case.service.validator, "validate", validate)

    deliver = AsyncMock()
    batch = await execute(case, plan=plan, callback=deliver)

    assert batch.status == "failed"
    assert batch.results[0].error_code == "VALIDATION_FAILED"
    assert batch.results[0].attempts == validate.await_count == case.store.count == len(case.calls) == 4
    assert deliver.await_args.args[0].exhausted_attempts is True
    assert "exhausted_attempts" not in batch.results[0].model_dump()
    assert case.store.rows == {}


@pytest.mark.asyncio
async def test_fourth_loop_iteration_without_quota_does_not_trigger_fallback(ai_case, monkeypatch):
    case = ai_case
    case.store.count = 247
    plan = replace(case.plan, targets=case.plan.targets[:1], gemini_call_count=247)
    case.responses[:] = [case.data["candidates"][0]] * 3
    monkeypatch.setattr(case.service.validator, "validate", AsyncMock(return_value=ValidationReport(checks=[
        CheckResult(check_name="syntax", passed=False, status="failed"),
    ])))
    deliver = AsyncMock()

    batch = await execute(case, plan=plan, callback=deliver)

    assert batch.results[0].attempts == 4 and len(case.calls) == 3
    assert batch.results[0].error_code == "REQUEST_BUDGET_EXHAUSTED"
    assert deliver.await_args.args[0].exhausted_attempts is False


@pytest.mark.asyncio
async def test_service_skips_fallback_without_requiring_a_cached_ai_candidate(ai_case, monkeypatch):
    case = ai_case
    saved = case.plan.targets[0]
    plan = replace(case.plan, saved=frozenset({saved}))
    inputs = case.inputs.model_copy(update={"committed_fallbacks": frozenset({(1, str(saved.source_question_id))})})
    monkeypatch.setattr(case.service.validator, "validate", AsyncMock(return_value=ValidationReport()))
    deliver = AsyncMock()

    batch = await execute(case, plan=plan, inputs=inputs, callback=deliver)

    assert batch.status == "generated"
    assert [result.version_index for result in batch.results] == [2]
    assert case.store.count == len(case.calls) == 1
    assert deliver.await_args.args[0].target == plan.targets[1]


@pytest.mark.asyncio
async def test_worker_source_failure_survives_batch_task_group(ai_case):
    case = ai_case
    plan = replace(case.plan, targets=case.plan.targets[:1])
    case.responses[:] = ["not JSON"] * 3
    error = IncompleteGenerationSource("Missing frozen data")
    with pytest.raises(IncompleteGenerationSource) as exc:
        await execute(case, plan=plan, callback=AsyncMock(side_effect=error))
    assert exc.value is error


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", ["exception", "invalid_count"])
async def test_real_service_cannot_hide_a_fatal_quota_storage_failure(ai_case, failure):
    case = ai_case
    reserve = AsyncMock(side_effect=ConnectionError("private DB"))
    if failure == "invalid_count":
        reserve = AsyncMock(return_value=0)
    case.store.reserve_gemini_call = reserve
    with pytest.raises(GenerationJobError) as error:
        await execute(case)
    assert error.value.code == "ERR_GENERATION_STORAGE_FAILURE"
    reserve.assert_awaited_once()
    assert case.calls == [] and case.store.rows == {}


@pytest.mark.asyncio
async def test_solution_consistency_checks_remain_inside_accept_retry(ai_case):
    case = ai_case
    plan = replace(case.plan, targets=case.plan.targets[:1])
    wrong = deepcopy(case.data["candidates"][0])
    wrong["correct_key"] = "B"
    repaired = deepcopy(wrong["solution"])
    repaired.update(correct_key="B", final_answer=wrong["options"][1])
    case.responses[:] = [wrong, repaired]
    batch = await execute(case, plan=plan)
    assert batch.status == "generated" and len(case.calls) == 2
    assert case.calls[1]["config"].response_json_schema == StepByStepSolution.model_json_schema()
    candidate = batch.results[0].candidate
    assert candidate.correct_key == candidate.solution.correct_key == "B"
    assert candidate.solution.final_answer == candidate.options[1]


@pytest.mark.asyncio
@pytest.mark.parametrize("stop", ["cancel", "deadline"])
async def test_transport_interruption_never_creates_completed_rows(ai_case, stop, monkeypatch):
    case = ai_case
    entered = asyncio.Event()
    outer_timeout = None

    def timeout_at(deadline):
        nonlocal outer_timeout
        outer_timeout = asyncio.timeout_at(deadline)
        return outer_timeout

    # Capture only the adapter's real deadline context, not global asyncio.
    monkeypatch.setattr("app.services.generation.ai_batch_adapter.asyncio", SimpleNamespace(
        Lock=asyncio.Lock, timeout_at=timeout_at, CancelledError=asyncio.CancelledError,
    ))

    async def pending(**kwargs):
        entered.set()
        await asyncio.Event().wait()

    case.sdk_send.side_effect = pending
    task = asyncio.create_task(execute(case))
    try:
        await asyncio.wait_for(entered.wait(), 5)
        assert case.sdk_send.await_count == 1 and case.store.count == 1
        if stop == "cancel":
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        else:
            assert outer_timeout is not None
            outer_timeout.reschedule(asyncio.get_running_loop().time())
            with pytest.raises(TimeoutError):
                await task
        assert case.store.rows == {}
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@pytest.mark.asyncio
async def test_pretransport_expired_deadline_never_dispatches_or_saves(ai_case):
    batch = await execute(ai_case, deadline=time.monotonic() - 1)
    assert batch.status == "failed"
    assert all(result.error_code == "JOB_DEADLINE" and result.candidate is None for result in batch.results)
    assert ai_case.sdk_send.await_count == 0
    assert ai_case.store.count == 0 and ai_case.store.rows == {}


@pytest.mark.asyncio
async def test_deadline_expiring_in_preparation_never_dispatches(ai_case, monkeypatch):
    from app.services.generation import ai_batch_adapter
    original = ai_batch_adapter._check_plan_inputs

    def slow_prepare(plan, inputs):
        original(plan, inputs)
        time.sleep(0.06)  # Force expiry before transport, not a transport timeout.

    monkeypatch.setattr(ai_batch_adapter, "_check_plan_inputs", slow_prepare)
    batch = await execute(ai_case, deadline=time.monotonic() + 0.01)
    assert batch.status == "failed"
    assert all(result.error_code == "JOB_DEADLINE" and result.candidate is None for result in batch.results)
    assert ai_case.sdk_send.await_count == 0
    assert ai_case.store.count == 0 and ai_case.store.rows == {}


def test_question_identity_ignores_latex_style_and_distractors_only():
    from app.services.generation.service import question_identity

    stem = r"Giá trị lớn nhất của $f\left(x\right)=x^3-3x$ trên đoạn $\left[-2;2\right]$ bằng"
    source = question_identity("single_choice", stem, ["$-12$", "10", "15", "$-1$"], "C")
    restyled = r"Giá trị lớn nhất của $f(x) = x^3 - 3x$ trên đoạn $[-2; 2]$ bằng"
    assert question_identity("single_choice", restyled, ["$8$", "$15$", "$10$", "$-12$"], "B") == source
    assert question_identity("single_choice", restyled.replace("3x$", "5x$"), ["$8$", "$15$", "$10$", "$-12$"], "B") != source
    # Same stem, another correct statement: a different question.
    generic = "Mệnh đề nào sau đây đúng?"
    assert question_identity("single_choice", generic, ["1", "2", "3", "4"], "A") != question_identity(
        "single_choice", generic, ["1", "2", "3", "4"], "B")


def test_true_false_versions_with_the_same_stem_are_the_same_question():
    from app.services.generation.service import question_identity

    first = question_identity("true_false", "Cho phương trình $4^x - 6 = 0$.", ["a", "b", "c", "d"], "TFTF")
    assert question_identity("true_false", "Cho phương trình $4^x-6=0$.", ["a", "b1", "c1", "d"], "TTFF") == first


def test_bounds_feedback_names_the_value():
    from app.models.generation import ValidationReport
    from app.services.generation.feedback import validation_feedback
    from app.services.validator.base import CheckResult

    check = CheckResult(check_name="parameter_bounds", passed=False, status="failed",
                        detail="Parameter bounds violation: 1 error(s) found.", errors=["q = -3 is below -2"])
    assert "q = -3 is below -2" in validation_feedback(ValidationReport(checks=[check]), [], False, typed=True)[0]["message"]


def with_numbers(candidate, stem):
    return {**deepcopy(candidate), "question_text": stem}


@pytest.mark.asyncio
@pytest.mark.parametrize("second", ["new data", "same data", "invalid"])
async def test_repeated_data_gets_one_retry_and_never_loses_the_question(ai_case, second):
    """Same numbers in other words: ask once for other data, else keep the valid question."""
    case = ai_case
    source = case.inputs.sources[0]
    first, other = case.data["candidates"][:2]
    changed = with_numbers(other, other["question_text"].replace("12", "14"))
    reply = {"new data": changed, "same data": other, "invalid": {**deepcopy(changed), "options": ["1", "1", "1", "1"]}}[second]
    responses = [deepcopy(first), deepcopy(reply)]
    case.service._request_candidate = AsyncMock(side_effect=[Candidate.model_validate(r) for r in responses])
    item = case.service._prepare(source, case.inputs.blueprints[source.id], [])
    checks = [ValidationReport(), ValidationReport(checks=[
        CheckResult(check_name="no_duplicates", passed=False, status="failed")] if second == "invalid" else [])]
    case.service.validator = SimpleNamespace(validate=AsyncMock(side_effect=checks))
    used = {data_identity("single_choice", source.question_text, source.options, key) for key in "ABCD"}
    result = await case.service._generate(
        source, item, case.inputs.blueprints[source.id],
        RequestContext(asyncio.get_running_loop().time() + 30, AsyncMock()), 1, 1, ["values"], used_data=used)
    assert result.error_code is None and result.attempts == 2
    expected = {"new data": changed, "same data": other, "invalid": first}[second]
    assert result.candidate.question_text == expected["question_text"]


def test_data_identity_ignores_wording_and_names():
    def data(stem, answer="6"):
        return data_identity("short_answer", stem, [], answer)

    base = data("Có bao nhiêu số nguyên $m$ để đồ thị $y = x^3 - 3x + m$ cắt $Ox$ tại ba điểm?", "3")
    assert data("Cho hàm số $f(x)=x^3-3x+m$. Tìm số giá trị nguyên của $m$ để có ba giao điểm.", "3") == base
    assert data("Có bao nhiêu số nguyên $m$ để đồ thị $y = x^3 - 12x + m$ cắt $Ox$ tại ba điểm?", "31") != base
    assert data("Bạn An có 5 viên bi và 7 thẻ.") != data("Bạn An có 5 viên bi và 8 thẻ.")
    assert data("Hàm số nào đồng biến trên $\\mathbb{R}$?") is None


@pytest.mark.parametrize("model", [CandidatePayload, TrueFalseDraft, ShortAnswerDraft])
def test_scratch_work_is_written_first_and_never_stored(model):
    schema = model.model_json_schema()
    assert next(iter(schema["properties"])) == schema["required"][0] == "draft"
    assert "draft" not in model.model_construct(draft="nháp").model_dump(warnings=False)
