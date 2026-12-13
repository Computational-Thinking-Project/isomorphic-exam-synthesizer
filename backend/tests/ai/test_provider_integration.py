"""Exercise web runtime to HTTP, offline and independent of developer credentials."""

import asyncio
import json
import time
from pathlib import Path
from unittest.mock import Mock

import httpx
import pytest

from app.core.config import Settings
from app.models.generation import CandidatePayload
from app.services.ai import runtime
from app.services.ai.gateway import GatewayError, JsonRequest, RequestBudget, RequestContext
from app.services.ai.openai_gateway import OpenAIGateway
from app.services.blueprint.common import load_json
from app.services.blueprint.schema_adapter import generation_payload
from app.services.blueprint.service import source_fingerprint

FIXTURES = Path(__file__).parents[1] / "fixtures"


def completed(value):
    return httpx.Response(200, json={"status": "completed", "model": "gpt-6-luna", "output": [
        {"type": "message", "content": [{"type": "output_text", "text": json.dumps(value)}]},
    ]})


@pytest.mark.asyncio
async def test_runtime_blueprint_candidate_repair_and_batch(monkeypatch):
    example = load_json(FIXTURES / "blueprint_math.json")
    candidate = load_json(FIXTURES / "ai_pipeline.json")["candidates"][0]
    item = {"source": example["requirement"]["source"], "context": {"subject": "mathematics", "language": "vi"}}
    batch = {"variants": [{"version_index": 1, "candidate": candidate}]}
    responses = [generation_payload(example), candidate, candidate["solution"], batch]
    budget = RequestBudget(4)

    def respond(request):
        assert budget.used == 5 - len(responses)
        assert json.loads(request.content)["text"]["format"]["strict"]
        return completed(responses.pop(0))

    monkeypatch.setattr(runtime, "GeminiGateway", Mock(side_effect=AssertionError("Gemini disabled")))
    monkeypatch.setattr(runtime, "OpenAIGateway", lambda settings: OpenAIGateway(
        settings, transport=httpx.MockTransport(respond)))
    services = runtime.AIRuntime(Settings(_env_file=None, AI_PRIMARY_PROVIDER="openai",
                                          AI_FALLBACK_PROVIDER="", OPENAI_API_KEY="fixture"))
    assert runtime.ai_available(services)
    ctx = RequestContext(time.monotonic() + 30, budget.reserve)
    try:
        results, _ = await services.blueprints.extract_confirmed(
            [item], confirmed_source_hash=source_fingerprint([item]), context=ctx,
        )
        assert results[0]["error"] is None
        generated = await services.generation._request_candidate("question", ctx, None)
        assert generated == CandidatePayload.model_validate(candidate)
        assert await services.generation._request_candidate("repair", ctx, generated) == generated
        assert await services.generation._request_versions(example, [], {1: 7}, ctx) == {1: generated}
        assert budget.used == 4
    finally:
        await services.aclose()


@pytest.mark.asyncio
async def test_cancellation_and_deadline_cannot_resend():
    entered = asyncio.Event()

    async def slow(request):
        entered.set()
        await asyncio.Event().wait()

    gateway = OpenAIGateway(Settings(_env_file=None, OPENAI_API_KEY="fixture"),
                            transport=httpx.MockTransport(slow))
    budget = RequestBudget(2)

    async def call(deadline):
        return await gateway.generate_content(contents="fixture", config=JsonRequest("system", {}, 100),
                                              context=RequestContext(deadline, budget.reserve))

    try:
        with pytest.raises(GatewayError, match="JOB_DEADLINE"):
            await call(time.monotonic() - 1)
        task = asyncio.create_task(call(time.monotonic() + 5))
        await asyncio.wait_for(entered.wait(), 2)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert budget.used == 1
    finally:
        await gateway.aclose()


@pytest.mark.asyncio
async def test_gemini_legacy_runtime_never_constructs_openai(monkeypatch):
    monkeypatch.setattr(runtime, "OpenAIGateway", Mock(side_effect=AssertionError("OpenAI disabled")))
    settings = Settings(_env_file=None, AI_PRIMARY_PROVIDER="gemini", AI_FALLBACK_PROVIDER="",
                        GEMINI_API_KEY="fixture", OPENAI_API_KEY="")
    services = runtime.AIRuntime(settings)
    try:
        assert runtime.ai_available(services)
        assert services.gateway is services.pdf_gateway
    finally:
        await services.aclose()
