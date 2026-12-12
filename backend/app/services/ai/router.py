"""Job-local failover. Individual transports own permit acquisition."""

import logging
import time
from typing import Any

from app.services.observability.regeneration import event

from .gateway import GatewayError, JsonGateway, JsonRequest, RequestContext

logger = logging.getLogger(__name__)
TRANSIENT = {"API_RATE_LIMIT", "API_TIMEOUT", "API_TRANSPORT", "API_SERVICE_UNAVAILABLE", "API_NO_AVAILABLE_KEYS"}


class ProviderRouter:
    def __init__(self, providers: dict[str, JsonGateway]):
        self.providers = providers
        self.names = tuple(providers)
        primary = providers[self.names[0]]
        self.model = primary.model
        self.credential_count = primary.credential_count
        self.thinking_budget = getattr(providers.get("gemini"), "thinking_budget", None)
        self.cache_models = tuple(
            "|".join(f"{name}:{gateway.model}" for name, gateway in providers.items()) + f"|used={provider}"
            for provider in self.names
        )

    async def generate_content(self, *, contents: str, config: JsonRequest, context: RequestContext) -> Any:
        async def send():
            name = self.names[int(context.route.fallback)]
            gateway = self.providers[name]
            if context.priority == "review":
                event("provider", provider=name, model=gateway.model, fallback=int(context.route.fallback))
            logger.info("ai_route provider=%s model=%s priority=%s", name, gateway.model, context.priority)
            return await gateway.generate_content(contents=contents, config=config, context=context)

        try:
            return await send()
        except GatewayError as exc:
            if (context.route.fallback or len(self.names) < 2 or exc.code not in TRANSIENT
                    or time.monotonic() >= context.deadline):
                raise
            logger.warning("ai_fallback provider=%s reason=%s", self.names[1], exc.code)
            if context.priority == "review":
                event("provider_fallback", provider=self.names[1], code=exc.code)
            context.route.fallback = True
        return await send()

    async def aclose(self) -> None:
        for gateway in self.providers.values():
            await gateway.aclose()


def cache_models(gateway: JsonGateway) -> tuple[str, ...]:
    return gateway.cache_models if isinstance(gateway, ProviderRouter) else (gateway.model,)
