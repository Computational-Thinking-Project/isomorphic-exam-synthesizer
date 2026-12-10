"""Failure attribution across extraction, artifact validation and durable settlement."""

import asyncio
import copy
import json
import logging
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest

from app.models.schemas import SourceQuestion
from app.services.ai.gateway import RequestBudget, RequestContext
from app.services.blueprint.adapters import source_to_item
from app.services.blueprint.artifacts import prepare_source_artifacts
from app.services.blueprint.common import ToolError
from app.services.blueprint.diagnostics import failure_diagnostic
from app.services.blueprint.producer import (
    ConfirmedArtifactProducer,
    SourceArtifact,
    SourceConfirmation,
)


@pytest.fixture
def production_case():
    fixture = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))
    source = fixture["source"]
    sid = str(uuid4())
    artifacts = prepare_source_artifacts(sid, [{
        "id": source["id"], "session_id": sid, "raw_content": source["question_text"],
        "options": source["options"], "correct_key": source["correct_answer"], "solution_md": None,
    }])
    confirmation = SourceConfirmation(
        confirmation_id=uuid4(), session_id=UUID(sid), actor_id=uuid4(),
        confirmed_at="2026-12-09T10:00:00Z", status="blueprinted",
        total_questions=1, total_blueprints=0, replayed=False, sources=artifacts,
    )
    repository = SimpleNamespace(
        claim=AsyncMock(return_value=SimpleNamespace(status="claimed")),
        fail=AsyncMock(return_value={"settled": True}),
        publish=AsyncMock(return_value=SimpleNamespace(published=True)),
    )
    service = SimpleNamespace(extract_confirmed=AsyncMock(), request_budget_per_item=6)
    context = RequestContext(time.monotonic() + 30, RequestBudget(3).reserve)
    return SimpleNamespace(
        producer=ConfirmedArtifactProducer(repository, service), repository=repository,
        service=service, confirmation=confirmation, context=context,
        blueprint=copy.deepcopy(fixture["blueprint"]),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["API_TIMEOUT", "API_AUTH", "AI_TRUNCATED", "ITEM_TIMEOUT", "BLUEPRINT_INVALID", "API_SERVICE_UNAVAILABLE"])
async def test_extractor_failure_retains_code_without_logging_payload(production_case, caplog, code):
    p = production_case
    secret = "PRIVATE_SENTINEL_do_not_log"
    p.service.extract_confirmed.return_value = ([{"error": {
        "code": code, "message": secret,
        "details": [{"rule": "invalid_reference", "reference": secret, "pointer": secret, "locations": [secret]},
                    {"rule": secret}],
    }, "blueprint": None}], [])
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError) as caught:
        await p.producer.produce(p.confirmation, p.context)
    assert secret not in json.dumps(caught.value.details)
    assert p.repository.fail.await_args.args[-1] == code
    assert f"code={code}" in caplog.text and "stage=extract" in caplog.text
    assert "invalid_reference" in caplog.text
    assert secret not in caplog.text
    p.repository.publish.assert_not_awaited()
    p.service.extract_confirmed.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize("result", [[], [{"error": "secret"}], [{"error": {"code": "SECRET_API_KEY"}}],
                                   [{"blueprint": None}], [{}, {}]])
async def test_unknown_or_malformed_results_fail_closed(production_case, caplog, result):
    p = production_case
    p.service.extract_confirmed.return_value = (result, [])
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError):
        await p.producer.produce(p.confirmation, p.context)
    assert p.repository.fail.await_args.args[-1] == "BLUEPRINT_PRODUCTION_FAILED"
    p.repository.publish.assert_not_awaited()
    assert "SECRET_API_KEY" not in caplog.text


@pytest.mark.asyncio
async def test_artifact_answer_conflict_keeps_root_cause_and_rejects_publication(production_case, caplog):
    p = production_case
    source = p.blueprint["requirement"]["source"]
    p.blueprint["constraint"]["source_check"]["computed_answer"] = {
        "option_ids": [source["options"][1]["id"]], "value": None, "explanation": None,
    }
    p.service.extract_confirmed.return_value = ([{"blueprint": p.blueprint, "error": None}], [])
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError):
        await p.producer.produce(p.confirmation, p.context)
    assert p.repository.fail.await_args.args[-1] == "BLUEPRINT_SOURCE_ANSWER_CONFLICT"
    assert "stage=artifact" in caplog.text
    p.repository.publish.assert_not_awaited()


@pytest.mark.asyncio
async def test_cancelled_producer_still_settles_original_job(production_case):
    p = production_case
    p.service.extract_confirmed.side_effect = asyncio.CancelledError()
    with pytest.raises(asyncio.CancelledError):
        await p.producer.produce(p.confirmation, p.context)
    assert p.repository.fail.await_args.args[-1] == "PRODUCER_CANCELLED"
    p.repository.publish.assert_not_awaited()


@pytest.mark.asyncio
async def test_failure_settlement_uncertainty_does_not_hide_original_cause(production_case, caplog):
    p = production_case
    p.service.extract_confirmed.side_effect = ToolError("API_TIMEOUT", "PRIVATE_SENTINEL")
    p.repository.fail.side_effect = RuntimeError("PRIVATE_DATABASE_SENTINEL")
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError) as caught:
        await p.producer.produce(p.confirmation, p.context)
    assert caught.value.code == "API_TIMEOUT"
    assert "settlement unavailable code=API_TIMEOUT" in caplog.text
    assert "PRIVATE_" not in caplog.text


def test_diagnostics_do_not_follow_arbitrary_exception_messages_or_cycles():
    inner = ToolError("API_AUTH", "PRIVATE_PROVIDER_URL")
    outer = ToolError("BLUEPRINT_ARTIFACT_INVALID", "PRIVATE_SOURCE_TEXT")
    outer.__cause__ = inner
    inner.__cause__ = outer
    code, details = failure_diagnostic(outer)
    assert code in {"API_AUTH", "BLUEPRINT_ARTIFACT_INVALID"} and details == []
    assert failure_diagnostic(RuntimeError("API_AUTH PRIVATE")) == ("BLUEPRINT_PRODUCTION_FAILED", [])


@pytest.mark.asyncio
@pytest.mark.parametrize("expired,code", [(False, "ITEM_TIMEOUT"), (True, "JOB_DEADLINE")])
async def test_timeout_code_matches_per_source_and_background_summary(production_case, expired, code):
    p = production_case
    if expired:
        p.context = RequestContext(time.monotonic() - 1, RequestBudget(3).reserve)
    p.service.extract_confirmed.side_effect = TimeoutError()
    with pytest.raises(TimeoutError) as caught:
        await p.producer.produce(p.confirmation, p.context)
    assert p.repository.fail.await_args.args[-1] == code
    assert failure_diagnostic(caught.value, deadline=p.context.deadline)[0] == code


@pytest.mark.asyncio
async def test_failed_source_does_not_discard_sibling_publication(production_case):
    p = production_case
    original = p.confirmation.sources[0]
    source = original.confirmed_input
    other_id = uuid4()
    other = prepare_source_artifacts(str(p.confirmation.session_id), [{
        "id": str(other_id), "session_id": str(p.confirmation.session_id),
        "raw_content": source["question_text"], "options": source["options"],
        "correct_key": source["correct_answer"], "solution_md": None,
    }])[0]
    p.confirmation.sources.append(SourceArtifact.model_validate(other))
    p.confirmation.total_questions = 2
    identity = source_to_item(SourceQuestion.model_validate(source))["source"]["question_id"]

    async def extract(items, **kwargs):
        if items[0]["source"]["question_id"] == identity:
            return [{"blueprint": p.blueprint, "error": None}], []
        return [{"blueprint": None, "error": {"code": "API_RATE_LIMIT"}}], []

    p.service.extract_confirmed.side_effect = extract
    with pytest.raises(ToolError):
        await p.producer.produce(p.confirmation, p.context)
    p.repository.publish.assert_awaited_once()
    p.repository.fail.assert_awaited_once()
    args = p.repository.fail.await_args.args
    assert args[0] == p.confirmation.session_id
    assert args[1] == UUID(other["source_revision_id"])
    assert args[1] != original.source_revision_id
    assert args[-1] == "API_RATE_LIMIT"


@pytest.mark.asyncio
async def test_background_summary_does_not_reclassify_timeout_after_slow_settlement(
    production_case, monkeypatch, caplog,
):
    from app.api.routes import source_artifacts
    from app.services.blueprint import diagnostics

    p = production_case
    clock = [0.0]
    monkeypatch.setattr(diagnostics, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    p.service.extract_confirmed.side_effect = TimeoutError()

    async def settle(*args):
        clock[0] = p.context.deadline + 1

    p.repository.fail.side_effect = settle

    async def resume(session_id, context):
        p.context = context
        clock[0] = context.deadline - 1
        return await p.producer.produce(p.confirmation, context)

    monkeypatch.setattr(source_artifacts, "SourceArtifactRepository", lambda worker: p.repository)
    monkeypatch.setattr(source_artifacts, "ConfirmedArtifactProducer", lambda *args: SimpleNamespace(resume=resume))
    with caplog.at_level(logging.WARNING):
        await source_artifacts.run_producer(None, p.service, str(p.confirmation.session_id), 1)
    assert p.repository.fail.await_args.args[-1] == "ITEM_TIMEOUT"
    assert "stage=extract code=ITEM_TIMEOUT" in caplog.text
    assert "see per-source diagnostics" in caplog.text
    assert "JOB_DEADLINE" not in caplog.text
