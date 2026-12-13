import json
import time
from types import SimpleNamespace

import httpx
import pytest

from app.core.config import Settings
from app.models.generation import CandidatePayload, QuestionCandidates, StepByStepSolution
from app.services.ai.gateway import GatewayError, JsonRequest, RequestBudget, RequestContext
from app.services.ai.openai_gateway import OpenAIGateway, decode_reply, strict_schema
from app.services.blueprint.service import BlueprintService


def test_all_structured_output_schemas():
    blueprint = BlueprintService(SimpleNamespace(model="offline")).api_schema

    def walk(node):
        if "properties" in node:
            assert node["additionalProperties"] is False
            assert node["required"] == list(node["properties"])
        assert "type" in node or "anyOf" in node or "$ref" in node
        for key in ("properties", "$defs"):
            for child in node.get(key, {}).values():
                walk(child)
        for child in node.get("anyOf", []):
            walk(child)
        if "items" in node:
            walk(node["items"])

    for schema in [blueprint, *(m.model_json_schema() for m in (CandidatePayload, QuestionCandidates, StepByStepSolution))]:
        walk(strict_schema(schema))


@pytest.mark.asyncio
async def test_openai_dispatch(caplog):
    budget = RequestBudget(1)

    def respond(request):
        assert budget.used == 1
        assert request.url.path == "/v1/responses"
        body = json.loads(request.content)
        assert body["store"] is False and body["text"]["format"]["strict"]
        assert "thinking_config" not in body and body["model"] == "gpt-6-luna"
        assert request.headers["authorization"] == "Bearer fixture-key"
        return httpx.Response(200, json={"status": "completed", "output": [
            {"type": "reasoning"}, {"type": "message", "content": [{"type": "output_text", "text": "{}"}]},
        ]})

    gateway = OpenAIGateway(Settings(_env_file=None, OPENAI_API_KEY="fixture-key", OPENAI_MODEL="gpt-6-luna"),
                            transport=httpx.MockTransport(respond))
    try:
        reply = await gateway.generate_content(contents="PRIVATE", config=JsonRequest("system", {}, 500),
                                               context=RequestContext(time.monotonic() + 5, budget.reserve))
        assert reply.text == "{}"
        assert "fixture-key" not in caplog.text and "PRIVATE" not in caplog.text
    finally:
        await gateway.aclose()


@pytest.mark.parametrize("status,data,code", [
    (401, {}, "API_AUTH"), (403, {}, "API_AUTH"), (400, {}, "API_REQUEST"),
    (429, {"error": {"code": "insufficient_quota"}}, "API_BILLING"),
    (429, {}, "API_RATE_LIMIT"), (503, {}, "API_SERVICE_UNAVAILABLE"),
    (200, {"status": "completed", "output": [{"type": "message", "content": [{"type": "refusal"}]}]}, "AI_BLOCKED"),
    (200, {"status": "incomplete", "incomplete_details": {"reason": "max_output_tokens"}}, "AI_TRUNCATED"),
    (200, {}, "API_RESPONSE"),
])
def test_transport_classification(status, data, code):
    with pytest.raises(GatewayError, match=code):
        decode_reply(httpx.Response(status, json=data))
