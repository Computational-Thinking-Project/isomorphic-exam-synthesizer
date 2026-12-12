import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.services.ai.gateway import GatewayError, JsonRequest, RequestBudget, RequestContext
from app.services.ai.router import ProviderRouter


def adapter(error=None):
    async def send(*, contents, config, context):
        await context.reserve_request()
        if error:
            raise GatewayError(error)
        return "{}"

    return SimpleNamespace(model="fixture", credential_count=1, generate_content=AsyncMock(side_effect=send))


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["API_AUTH", "API_BILLING", "API_REQUEST", "AI_BLOCKED", "REVIEW_PERMIT_UNCERTAIN"])
async def test_no_fallback_for_terminal_errors(code):
    fallback = adapter()
    router = ProviderRouter({"openai": adapter(code), "gemini": fallback})
    ctx = RequestContext(time.monotonic() + 5, RequestBudget(4).reserve)
    with pytest.raises(GatewayError, match=code):
        await router.generate_content(contents="a", config=JsonRequest("", {}, 100), context=ctx)
    fallback.generate_content.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize("limit", [1, 3])
async def test_failover_is_sticky_and_cannot_exceed_permits(limit):
    primary = adapter("API_RATE_LIMIT")
    router = ProviderRouter({"openai": primary, "gemini": adapter()})
    budget = RequestBudget(limit)
    ctx = RequestContext(time.monotonic() + 5, budget.reserve, "review")
    if limit == 1:
        with pytest.raises(GatewayError, match="REQUEST_BUDGET_EXHAUSTED"):
            await router.generate_content(contents="a", config=JsonRequest("", {}, 100), context=ctx)
    else:
        for _ in range(2):
            assert await router.generate_content(contents="a", config=JsonRequest("", {}, 100), context=ctx) == "{}"
    assert budget.used == limit
    primary.generate_content.assert_awaited_once()
    assert router.cache_models[0] != router.cache_models[1]
