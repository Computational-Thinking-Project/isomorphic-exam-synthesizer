from app.services.ai.gateway import JsonRequest, ThinkingConfig, gemini_config
from app.services.blueprint.ai_client import Reply, reply_from_response


def test_json_request_adapter_preserves_zero_budget():
    request = JsonRequest("system", {"type": "object"}, 123, ThinkingConfig(0))
    config = gemini_config(request)
    assert config.thinking_config.thinking_budget == 0
    assert config.response_json_schema == request.response_json_schema
    assert config.max_output_tokens == 123
    reply = Reply("{}")
    assert reply_from_response(reply) is reply
