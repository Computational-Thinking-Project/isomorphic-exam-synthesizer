import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from app.models.generation import ValidationReport
from app.models.schemas import ReviewReasonCode, SourceQuestion
from app.models.targeted import RegeneratedVariantResult
from app.services.ai.gateway import GatewayError
from app.services.blueprint.adapters import prepare_sources
from app.services.blueprint.common import canonical
from app.services.blueprint.service import source_fingerprint
from app.services.generation.attempts import AttemptPermit
from app.services.generation.service import GenerationService
from app.services.generation.targeted_service import (
    TargetedGenerationError,
    TargetedRegenerator,
    mock_regenerate_question_variant,
)
from app.services.observability.regeneration import operation_scope
from app.services.review.validation import validate_candidate
from app.services.validator.base import CheckResult
from app.services.validator.pipeline import (
    CandidateValidator,
    ValidationTimeoutError,
    validate_solution,
)


@pytest.fixture
def handoff():
    data = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))
    source = SourceQuestion.model_validate(data["source"])
    responses = [data["candidates"][1]]

    async def generate(**kwargs):
        await kwargs["context"].reserve_request()
        value = responses.pop(0)
        return SimpleNamespace(text=value if isinstance(value, str) else canonical(value),
                               candidates=[SimpleNamespace(finish_reason="STOP")],
                               model_version="offline", usage_metadata=None)

    async def validate(candidate, **kwargs):
        return ValidationReport(checks=[*validate_solution(candidate), CheckResult(
            check_name="answer_verified", passed=False, status="unsupported", detail="Teacher review required",
        )])

    gateway = SimpleNamespace(model="offline", generate_content=AsyncMock(side_effect=generate))
    validator = SimpleNamespace(validate=AsyncMock(side_effect=validate))
    question_id = str(uuid4())
    grants = []

    async def acquire(operation_id, attempt_id):
        grants.append(attempt_id)
        return AttemptPermit(operation_id=operation_id, attempt_id=attempt_id,
                             dispatch_permitted=True, calls_used=len(grants),
                             remaining_calls=30-len(grants), replayed=False)

    args = dict(
        operation_id=uuid4(), acquire_attempt=acquire,
        session_id=str(uuid4()), question_id=question_id,
        source_snapshot={**source.model_dump(), "content_hash": source_fingerprint(prepare_sources([source]))},
        blueprint=data["blueprint"], current_variant={
            "id": question_id, "source_question_id": source.id,
            "content": data["candidates"][0]["question_text"], "options": data["candidates"][0]["options"],
        }, peer_variants=[],
    )
    return SimpleNamespace(args=args, responses=responses, data=data, gateway=gateway, validator=validator, grants=grants,
                           adapter=TargetedRegenerator(GenerationService(gateway, validator)))


@pytest.mark.asyncio
@pytest.mark.parametrize("enabled", [False, True])
async def test_mixed_notation_requires_review_flag_and_targeted_retry(handoff, enabled):
    candidate = copy.deepcopy(handoff.data["candidates"][1])
    candidate.update(options=["$0<x<1$", "$[0;1)$", "$x<0$", "$(1;2)$"], correct_key="A")
    candidate["solution"].update(correct_key="A", final_answer="$0<x<1$")
    handoff.responses[:] = [candidate] * 4
    blocker = CheckResult(check_name="no_duplicates", passed=False, status="inconclusive")
    blocker._pair_reasons = ["relation"]
    blocker._blocks_aggregate = True
    handoff.validator.validate = AsyncMock(return_value=ValidationReport(checks=[
        blocker, CheckResult(check_name="validation_aggregate", passed=False, status="failed"),
    ]))
    handoff.adapter.service.interval_warnings = enabled
    if enabled:
        result = await handoff.adapter(**handoff.args)
        assert result["api_calls_count"] == 2
        report = result["validation_report"]
        assert report["requires_teacher_review"] and not report["math_verified"]
        assert "đầu mút" in report["warnings"][0]
    else:
        with pytest.raises(TargetedGenerationError, match="VALIDATION_FAILED"):
            await handoff.adapter(**handoff.args)
        assert len(handoff.grants) == 4


@pytest.mark.asyncio
async def test_review_payload_matches_key_and_keeps_unknown_honest(handoff):
    h = handoff
    before = copy.deepcopy(h.args)
    result = await h.adapter(**h.args)
    assert result["content"] == result["stem_latex"] == h.data["candidates"][1]["question_text"]
    assert result["api_calls_count"] == 1
    assert result["correct_key"] == h.data["candidates"][1]["correct_key"]
    assert result["validation_report"]["is_valid"]
    assert not result["validation_report"]["math_verified"]
    assert result["validation_report"]["requires_teacher_review"]
    assert result["validation_report"]["warnings"]
    assert h.args == before


@pytest.mark.asyncio
@pytest.mark.parametrize("mutation", ["hash", "blueprint", "source_id", "question_id"])
async def test_invalid_snapshots_fail_before_quota(handoff, mutation):
    h = handoff
    if mutation == "hash":
        h.args["source_snapshot"].pop("content_hash")
    elif mutation == "blueprint":
        h.args["blueprint"] = {"variables": {"a": 3}}
    elif mutation == "source_id":
        h.args["current_variant"]["source_question_id"] = "other"
    else:
        h.args["current_variant"]["id"] = str(uuid4())
    with pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert exc.value.api_calls_count == 0
    assert h.gateway.generate_content.await_count == 0


@pytest.mark.asyncio
async def test_peer_and_rejected_question_are_excluded_including_display_labels(handoff, caplog):
    h = handoff
    candidate = h.data["candidates"][1]
    h.args["peer_variants"] = [{"source_question_id": h.args["source_snapshot"]["id"],
                               "content": candidate["question_text"],
                               "options": [f"{k}. {v}" for k, v in zip("ABCD", candidate["options"], strict=True)]}]
    h.responses[:] = [h.data["candidates"][0], candidate, candidate, candidate]
    with operation_scope(h.args["operation_id"]), pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert caplog.text.count("duplicate=1") == 4
    assert exc.value.code == "DUPLICATE_CANDIDATE"
    assert exc.value.api_calls_count == 4


@pytest.mark.asyncio
async def test_reserved_budget_cannot_be_exceeded_and_failure_keeps_count(handoff):
    h = handoff
    h.responses[:] = ["broken json"] * 4
    h.adapter.max_api_calls = 2
    with pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert exc.value.api_calls_count == 2
    # The transport stub calls reserve before dispatch, as GeminiGateway does.
    assert len(h.responses) == 2


@pytest.mark.asyncio
async def test_aggregate_trace_excludes_warnings_and_payload(handoff, caplog):
    h = handoff
    h.responses[:] = [h.data["candidates"][1]] * 4
    blocker = CheckResult(check_name="no_duplicates", passed=False, status="inconclusive")
    blocker._blocks_aggregate = True
    blocker._pair_reasons = ["malformed", "PRIVATE_MARKER"]
    blocker._unparsed_pairs = ["PRIVATE_MARKER"]
    assert "PRIVATE_MARKER" not in blocker.model_dump_json()
    h.validator.validate = AsyncMock(return_value=ValidationReport(checks=[
        blocker,
        CheckResult(check_name="answer_verified", passed=False, status="unsupported"),
        CheckResult(check_name="validation_aggregate", passed=False, status="failed", detail="PRIVATE_MARKER"),
    ]))
    with operation_scope(h.args["operation_id"]), pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert exc.value.code == "VALIDATION_FAILED"
    assert caplog.text.count("blockers=no_duplicates:inconclusive inconclusive_pairs=2 reasons=malformed") == 4
    assert "PRIVATE_MARKER" not in caplog.text
    assert "answer_verified" not in caplog.text


@pytest.mark.asyncio
async def test_worker_aggregate_retries_and_recovery(handoff, caplog):
    h = handoff
    validator = CandidateValidator(timeout=20)
    adapter = TargetedRegenerator(GenerationService(h.gateway, validator))

    def candidate(options):
        item = copy.deepcopy(h.data["candidates"][1])
        item.update(question_text="Tìm tập nghiệm của bất phương trình $x-1>0$ trên tập số thực.",
                    options=options, correct_key="A")
        item["solution"].update(
            correct_key="A", final_answer=options[0],
            steps=[{"explanation": "Cộng một vào cả hai vế.", "latex": "x>1"}],
        )
        return item

    try:
        relations = candidate(["$x>1$", "$x<1$", "$x>2$", "$x<2$"])
        ambiguous = copy.deepcopy(relations)
        ambiguous["question_text"] = "Tìm tập nghiệm của bất phương trình $x-1>0$."
        h.responses[:] = [ambiguous]
        with operation_scope(h.args["operation_id"]):
            review = await adapter(**h.args)
        report = validate_candidate(review)["validation_report"]
        assert review["api_calls_count"] == len(h.grants) == 1
        assert report["is_valid"] and report["requires_teacher_review"] and not report["math_verified"]
        assert any("kiểm tra từng phương án" in warning for warning in report["warnings"])
        assert not any(c["check_name"] == "validation_aggregate" for c in report["checks"])
        assert any(c["check_name"] == "no_duplicates" and not c["passed"] and c["status"] == "inconclusive"
                   for c in report["checks"])
        assert "event=validation_warning attempt=1 check=no_duplicates reason=relation" in caplog.text

        h.args["operation_id"] = uuid4()
        h.grants.clear()
        h.gateway.generate_content.reset_mock()
        equivalent = candidate(["$x>1$", "$1<x$", "$x>2$", "$x<2$"])
        equivalent["question_text"] = ambiguous["question_text"]
        h.responses[:] = [equivalent] * 4
        with operation_scope(h.args["operation_id"]), pytest.raises(TargetedGenerationError) as exc:
            await adapter(**h.args)
        assert exc.value.code == "VALIDATION_FAILED"
        assert exc.value.api_calls_count == len(h.grants) == 4
        assert caplog.text.count("blockers=no_duplicates:inconclusive inconclusive_pairs=6 reasons=relation") == 4
        assert caplog.text.count("checks=validation_aggregate:failed") == 4
        assert "$x>1$" not in caplog.text
        retry = h.gateway.generate_content.await_args_list[1].kwargs["contents"]
        feedback = json.loads(retry.split("\nINPUT_JSON:\n", 1)[1])["feedback"]
        assert any(f["check"] == "validation_aggregate" and "uniqueness" in f["message"] for f in feedback)

        h.args["operation_id"] = uuid4()
        h.grants.clear()
        h.responses[:] = [
            candidate(["$x=1$", "$y=1$", "2", "3"]),
            candidate(["$x>1$", "$1<x$", "$x>2$", "$x<2$"]),
            relations,
        ]
        with operation_scope(h.args["operation_id"]):
            result = await adapter(**h.args)
        assert result["api_calls_count"] == len(h.grants) == 3
        assert "inconclusive_pairs=1 reasons=equation" in caplog.text
        assert "checks=no_duplicates:failed" in caplog.text
        assert result["options"] == relations["options"]
        assert not result["validation_report"]["math_verified"]
        assert result["validation_report"]["requires_teacher_review"]
    finally:
        assert await validator.aclose()


@pytest.mark.asyncio
async def test_worker_traces_format_and_unparsed_pairs_before_numeric_recovery(handoff, caplog):
    h = handoff
    validator = CandidateValidator(timeout=20)
    adapter = TargetedRegenerator(GenerationService(h.gateway, validator))

    def candidate(last):
        item = copy.deepcopy(h.data["candidates"][1])
        item.update(question_text="Giải phương trình $x-1=0$.", options=["1", "3", "4", last], correct_key="A")
        item["solution"].update(
            correct_key="A", final_answer="1",
            steps=[{"explanation": "Cộng một vào cả hai vế.", "latex": "x=1"}],
        )
        return item

    try:
        h.responses[:] = [
            candidate("$PRIVATE_MARKER"),
            candidate(r"$2\%$"),
            candidate(r"$−\frac{1}{2}$"),
        ]
        with operation_scope(h.args["operation_id"]):
            result = await adapter(**h.args)
        assert result["api_calls_count"] == len(h.grants) == 3
        assert "format_failures=1 issues=option_D:unclosed" in caplog.text
        retries = [json.loads(call.kwargs["contents"].split("\nINPUT_JSON:\n", 1)[1])["feedback"]
                   for call in h.gateway.generate_content.await_args_list[1:]]
        assert any(row.get("field") == "option_D" and row["issue"] == "unclosed" for row in retries[0])
        assert any(row.get("pairs") == "AD,BD,CD" and row["suspected_option"] == "D" for row in retries[1])
        assert "inconclusive_pairs=3 reasons=unparsed unparsed_pairs=AD,BD,CD" in caplog.text
        assert "PRIVATE_MARKER" not in caplog.text
        assert result["options"][-1] == r"$−\frac{1}{2}$"
    finally:
        assert await validator.aclose()


@pytest.mark.asyncio
async def test_two_math_retries_within_total_attempt_cap(handoff, caplog):
    h = handoff
    h.responses[:] = [h.data["candidates"][1]] * 4
    h.validator.validate = AsyncMock(return_value=ValidationReport(checks=[CheckResult(
        check_name="answer_verified", passed=False, status="failed", detail="Wrong answer",
    )]))
    with operation_scope(h.args["operation_id"]), pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert exc.value.code == "MATH_RETRIES_EXHAUSTED"
    assert caplog.text.count("checks=answer_verified:failed") == 3
    assert "event=attempt attempt=3 mode=new code=MATH_RETRIES_EXHAUSTED" in caplog.text
    assert "event=generation attempts=3 code=MATH_RETRIES_EXHAUSTED" in caplog.text
    assert "event=budget permits=3" in caplog.text
    assert "Wrong answer" not in caplog.text
    assert exc.value.api_calls_count == 3


@pytest.mark.asyncio
async def test_explicit_mock_never_claims_calls_or_math_verification(handoff):
    result = await mock_regenerate_question_variant(**handoff.args)
    assert result["api_calls_count"] == 0
    assert not result["validation_report"]["math_verified"]
    assert "MOCK" in result["content"]
    result.pop("content")
    RegeneratedVariantResult.model_validate(result)


def test_result_schema_rejects_bad_key_or_duplicate_options():
    from pydantic import ValidationError

    fields = dict(stem_latex="Question", options=["1", "2", "3", "4"], correct_key="E",
                  solution_md="Solution", validation_report={"is_valid": True}, api_calls_count=1)
    with pytest.raises(ValidationError):
        RegeneratedVariantResult(**fields)
    fields.update(correct_key="A", options=["1", " 1 ", "3", "4"])
    with pytest.raises(ValidationError):
        RegeneratedVariantResult(**fields)


@pytest.mark.asyncio
async def test_live_adapter_requires_permit_dependency_before_dispatch(handoff):
    handoff.args.pop("acquire_attempt")
    with pytest.raises(TargetedGenerationError) as exc:
        await handoff.adapter(**handoff.args)
    assert exc.value.code == "REVIEW_PERMIT_REQUIRED"
    assert exc.value.api_calls_count == 0
    handoff.gateway.generate_content.assert_not_awaited()


@pytest.mark.asyncio
async def test_denied_permit_does_not_consume_candidate_or_retry(handoff):
    async def deny(op, attempt):
        return AttemptPermit(operation_id=op, attempt_id=attempt,
                             dispatch_permitted=False, calls_used=30,
                             remaining_calls=0, replayed=False)
    handoff.args["acquire_attempt"] = AsyncMock(side_effect=deny)
    with pytest.raises(TargetedGenerationError) as exc:
        await handoff.adapter(**handoff.args)
    assert exc.value.code == "REVIEW_QUOTA_EXHAUSTED"
    assert exc.value.api_calls_count == 0
    assert len(handoff.responses) == 1
    handoff.args["acquire_attempt"].assert_awaited_once()


@pytest.mark.asyncio
async def test_teacher_feedback_survives_schema_and_duplicate_retries(handoff):
    h = handoff
    h.responses[:] = ["broken json", h.data["candidates"][0], h.data["candidates"][1]]
    await h.adapter(**h.args, teacher_reasons=(ReviewReasonCode.INCORRECT_ANSWER,))
    prompts = [json.loads(call.kwargs["contents"].split("\nINPUT_JSON:\n", 1)[1]) for call in h.gateway.generate_content.await_args_list]
    assert len(prompts) == 3
    for prompt in prompts:
        assert prompt["feedback"][0]["code"] == "INCORRECT_ANSWER"
    assert len(prompts[0]["feedback"]) == 1
    assert all(len(prompt["feedback"]) > 1 for prompt in prompts[1:])

@pytest.mark.asyncio
async def test_teacher_feedback_survives_solution_only_repair(handoff, caplog):
    h = handoff
    candidate = h.data["candidates"][1]
    broken = copy.deepcopy(candidate)
    broken["solution"]["correct_key"] = next(key for key in "ABCD" if key != candidate["correct_key"])
    h.responses[:] = [broken, candidate["solution"]]
    with operation_scope(h.args["operation_id"]):
        result = await h.adapter(**h.args, teacher_reasons=(ReviewReasonCode.INCORRECT_SOLUTION,))
    assert "checks=solution_consistency:failed duplicate=0 decision=repair_solution" in caplog.text
    assert "attempt=2 mode=repair_solution code=VALID" in caplog.text
    assert "INCORRECT_SOLUTION" not in caplog.text
    assert result["api_calls_count"] == 2
    repair = json.loads(h.gateway.generate_content.await_args_list[1].kwargs["contents"].split("\nINPUT_JSON:\n", 1)[1])
    assert repair["feedback"][0]["code"] == "INCORRECT_SOLUTION"
    assert repair["previous"]["question_text"] == candidate["question_text"]


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["VALIDATION_TIMEOUT", "JOB_DEADLINE", "API_RATE_LIMIT", "VALIDATION_FAILED"])
async def test_terminal_trace_is_safe(handoff, caplog, code):
    h = handoff
    if code == "API_RATE_LIMIT":
        h.gateway.generate_content.side_effect = GatewayError(code)
    elif code == "VALIDATION_FAILED":
        h.responses *= 4
        h.validator.validate = AsyncMock(return_value=ValidationReport(checks=[
            CheckResult(check_name="one_correct", passed=False, status="failed", detail="PRIVATE_MARKER"),
            CheckResult(check_name="PRIVATE_MARKER", passed=False, status="PRIVATE_MARKER"),
        ]))
    else:
        error = ValidationTimeoutError if code == "VALIDATION_TIMEOUT" else TimeoutError
        h.validator.validate.side_effect = error("PRIVATE_MARKER")
    with operation_scope(h.args["operation_id"]), pytest.raises(TargetedGenerationError) as exc:
        await h.adapter(**h.args)
    assert exc.value.code == code
    assert "PRIVATE_MARKER" not in caplog.text
    assert sum("event=attempt" in msg and f"code={code}" in msg and "decision=stop" in msg
               for msg in caplog.messages) == 1
    if code == "VALIDATION_FAILED":
        assert caplog.text.count("checks=one_correct:failed,unknown:unknown") == 4


@pytest.mark.skipif(os.getenv("RUN_EXT01_LIVE_AI") != "1", reason="opt-in Gemini smoke")
@pytest.mark.asyncio
async def test_live_teacher_feedback_with_synthetic_source(handoff):
    from app.core.config import settings
    from app.services.ai.gateway import GeminiGateway

    if not settings.get_gemini_api_keys():
        pytest.skip("Gemini credentials unavailable")
    async with GeminiGateway(settings) as gateway:
        adapter = TargetedRegenerator(GenerationService(gateway))
        result = await adapter(**handoff.args, teacher_reasons=(ReviewReasonCode.INCORRECT_SOLUTION,))
    assert 1 <= result["api_calls_count"] == len(handoff.grants) <= 4
    assert result["validation_report"]["is_valid"] and result["solution_md"]


@pytest.mark.asyncio
async def test_frozen_variation_modes_reach_targeted_prompt(handoff):
    await handoff.adapter(**handoff.args, variation_modes=["values", "context"])
    prompt = handoff.gateway.generate_content.await_args.kwargs["contents"]
    assert json.loads(prompt.split("INPUT_JSON:\n", 1)[1])["variation_modes"] == ["values", "context"]


@pytest.mark.asyncio
@pytest.mark.parametrize("persistent_503", [False, True])
async def test_targeted_regeneration_503_failover_consumes_single_permit(handoff, monkeypatch, persistent_503):
    from google.genai import errors

    from app.core.config import Settings
    from app.services.ai import gateway as gateway_module
    from app.services.ai.gateway import GeminiGateway

    h = handoff
    clients = []
    valid_text = canonical(h.data["candidates"][1])

    def make_response():
        return SimpleNamespace(
            text=valid_text,
            candidates=[SimpleNamespace(finish_reason="STOP")],
            model_version="offline",
            usage_metadata=None,
        )

    def create(**kwargs):
        idx = len(clients)
        if persistent_503:
            side_effect = errors.ServerError(503, {})
        else:
            side_effect = [errors.ServerError(503, {}), make_response()] if idx == 0 else errors.ServerError(503, {})
        client = SimpleNamespace(
            aio=SimpleNamespace(
                models=SimpleNamespace(generate_content=AsyncMock(side_effect=side_effect)),
                aclose=AsyncMock(),
            ),
            close=lambda: None,
        )
        clients.append(client)
        return client

    monkeypatch.setattr(gateway_module.genai, "Client", create)
    cfg = Settings(
        _env_file=None,
        GEMINI_API_KEY="k0",
        GEMINI_API_KEY_1="k1",
        GEMINI_API_KEY_2="k2",
        GEMINI_API_KEY_3="k3",
        GEMINI_API_KEY_4="k4",
        GEMINI_KEY_COOLDOWN_SECONDS=5,
    )
    async with GeminiGateway(cfg) as gw:
        gw._sleep = AsyncMock()
        adapter = TargetedRegenerator(GenerationService(gw, h.validator))
        if persistent_503:
            with pytest.raises(TargetedGenerationError) as exc:
                await adapter(**h.args)
            assert exc.value.code == "API_SERVICE_UNAVAILABLE"
            assert exc.value.api_calls_count == len(h.grants) == 1
        else:
            result = await adapter(**h.args)
            assert result["api_calls_count"] == len(h.grants) == 1
            assert sum(c.aio.models.generate_content.await_count for c in clients) == 6
