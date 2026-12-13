"""Responses API transport. The caller owns retries and logical permits."""

import asyncio
import logging
import time
from typing import Any

import httpx

from app.core.config import Settings
from app.services.blueprint.ai_client import Reply
from app.services.observability.regeneration import event

from .gateway import GatewayError, JsonRequest, RequestContext

logger = logging.getLogger(__name__)


def strict_schema(node: dict[str, Any]) -> dict[str, Any]:
    # Application contracts remain authoritative for lengths and defaults.
    result = {k: v for k, v in node.items() if k not in {"default", "title", "minLength", "maxLength"}}
    for key in ("properties", "$defs"):
        if key in node:
            result[key] = {k: strict_schema(v) for k, v in node[key].items()}
    if "properties" in node:
        result.update(type="object", required=list(node["properties"]), additionalProperties=False)
    if "enum" in node and "type" not in node:
        if not all(isinstance(value, str) for value in node["enum"]):
            raise GatewayError("API_REQUEST")
        result["type"] = "string"
    if "items" in node:
        result["items"] = strict_schema(node["items"])
    if "anyOf" in node:
        result["anyOf"] = [strict_schema(v) for v in node["anyOf"]]
    return result


def decode_reply(response: httpx.Response) -> Reply:
    try:
        data = response.json()
    except ValueError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    status = response.status_code
    error = data.get("error")
    if status == 429:
        if isinstance(error, dict) and error.get("code") in {"insufficient_quota", "billing_hard_limit_reached"}:
            raise GatewayError("API_BILLING")
        raise GatewayError("API_RATE_LIMIT", retryable=True)
    if status in {401, 403}:
        raise GatewayError("API_AUTH")
    if status >= 500 or status == 408:
        raise GatewayError("API_SERVICE_UNAVAILABLE", retryable=True)
    if not response.is_success:
        raise GatewayError("API_REQUEST")
    if data.get("status") == "incomplete":
        details = data.get("incomplete_details")
        if isinstance(details, dict) and details.get("reason") == "max_output_tokens":
            raise GatewayError("AI_TRUNCATED", retryable=True)
        raise GatewayError("AI_BLOCKED")
    if data.get("status") != "completed" or not isinstance(data.get("output"), list):
        raise GatewayError("API_RESPONSE")
    texts = []
    for item in data["output"]:
        if not isinstance(item, dict) or item.get("type") != "message":
            continue
        if not isinstance(item.get("content"), list):
            raise GatewayError("API_RESPONSE")
        for part in item["content"]:
            if not isinstance(part, dict):
                raise GatewayError("API_RESPONSE")
            if part.get("type") == "refusal":
                raise GatewayError("AI_BLOCKED")
            if part.get("type") == "output_text" and isinstance(part.get("text"), str):
                texts.append(part["text"])
    if len(texts) != 1 or not texts[0].strip():
        raise GatewayError("API_RESPONSE")
    usage = data.get("usage") or {}
    tokens = {k: usage[k] for k in ("input_tokens", "output_tokens", "total_tokens")
              if isinstance(usage, dict) and isinstance(usage.get(k), int)}
    return Reply(texts[0], data.get("model"), tokens)


class OpenAIGateway:
    credential_count = 1

    def __init__(self, settings: Settings, *, transport: httpx.AsyncBaseTransport | None = None):
        key = settings.OPENAI_API_KEY.get_secret_value().strip()
        if not key:
            raise GatewayError("API_KEY_MISSING")
        self.model = settings.OPENAI_MODEL
        self._slots = asyncio.Semaphore(settings.OPENAI_MAX_CONCURRENCY)
        self._timeout = settings.OPENAI_REQUEST_TIMEOUT_SECONDS
        self._client = httpx.AsyncClient(
            headers={"Authorization": "Bearer " + key}, transport=transport, timeout=self._timeout,
        )

    async def generate_content(self, *, contents: str, config: JsonRequest, context: RequestContext) -> Reply:
        if self._client.is_closed:
            raise GatewayError("GATEWAY_CLOSED")
        body = {
            "model": self.model, "input": contents, "instructions": config.system_instruction,
            "store": False, "max_output_tokens": config.max_output_tokens,
            "text": {"format": {"type": "json_schema", "name": "exam_output", "strict": True,
                                "schema": strict_schema(config.response_json_schema)}},
        }
        try:
            async with asyncio.timeout_at(context.deadline):
                async with self._slots:
                    if time.monotonic() >= context.deadline:
                        raise GatewayError("JOB_DEADLINE")
                    await context.reserve_request()
                    if time.monotonic() >= context.deadline:
                        raise GatewayError("JOB_DEADLINE")
                    return await self._dispatch(body, context.priority)
        except TimeoutError:
            raise GatewayError("JOB_DEADLINE") from None

    async def _dispatch(self, body: dict[str, Any], priority: str) -> Reply:
        start = time.monotonic()
        outcome = "cancelled"
        tokens = None
        try:
            try:
                async with asyncio.timeout(self._timeout):
                    response = await self._client.post("https://api.openai.com/v1/responses", json=body)
            except (TimeoutError, httpx.TimeoutException):
                raise GatewayError("API_TIMEOUT", retryable=True) from None
            except httpx.TransportError:
                raise GatewayError("API_TRANSPORT", retryable=True) from None
            reply = decode_reply(response)
            outcome = "success"
            tokens = reply.tokens.get("total_tokens")
            return reply
        except GatewayError as exc:
            outcome = exc.code
            raise
        finally:
            if priority == "review":
                event("dispatch", provider="openai", model=self.model, outcome=outcome,
                      elapsed_ms=round((time.monotonic() - start) * 1000), tokens=tokens or 0)
            logger.info("ai_dispatch provider=openai model=%s priority=%s outcome=%s elapsed_ms=%d tokens=%s",
                        self.model, priority, outcome, round((time.monotonic() - start) * 1000), tokens)

    async def aclose(self) -> None:
        await self._client.aclose()
