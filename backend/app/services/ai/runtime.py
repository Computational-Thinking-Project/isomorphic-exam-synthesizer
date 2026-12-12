"""Lazy app-scoped services. Starting the app does not call or require Gemini."""

import logging

from app.core.config import Settings
from app.services.blueprint.service import BlueprintService
from app.services.generation.service import GenerationService

from .gateway import GeminiAttemptObserver, GeminiGateway, JsonGateway
from .openai_gateway import OpenAIGateway
from .router import ProviderRouter

logger = logging.getLogger(__name__)


def ai_available(runtime) -> bool:
    config = getattr(runtime, "settings", None)
    if isinstance(config, Settings):
        return bool(config.ai_providers())
    keys = getattr(config, "get_gemini_api_keys", None)
    return callable(keys) and bool(keys())


class AIRuntime:
    def __init__(
        self, settings: Settings, *, attempt_observer: GeminiAttemptObserver | None = None
    ):
        self.settings = settings
        self._attempt_observer = attempt_observer
        self._gateway: JsonGateway | None = None
        self._gemini: GeminiGateway | None = None
        self._blueprints: BlueprintService | None = None
        self._generation: GenerationService | None = None

    @property
    def pdf_gateway(self) -> GeminiGateway:
        if self._gemini is None:
            self._gemini = GeminiGateway(self.settings, attempt_observer=self._attempt_observer)
        return self._gemini

    @property
    def gateway(self) -> JsonGateway:
        if self._gateway is None:
            names = self.settings.ai_providers()
            if names and names[0] != self.settings.AI_PRIMARY_PROVIDER:
                logger.warning("Primary AI key missing, using %s", names[0])
            elif self.settings.AI_FALLBACK_PROVIDER and len(names) == 1:
                logger.warning("AI fallback unavailable, using only %s", names[0])
            if "openai" in names:
                self._gateway = ProviderRouter({
                    name: self.pdf_gateway if name == "gemini" else OpenAIGateway(self.settings)
                    for name in names
                })
            else:
                self._gateway = self.pdf_gateway
        return self._gateway

    @property
    def blueprints(self) -> BlueprintService:
        if self._blueprints is None:
            self._blueprints = BlueprintService(self.gateway)
        return self._blueprints

    @property
    def generation(self) -> GenerationService:
        if self._generation is None:
            self._generation = GenerationService(self.gateway)
            self._generation.interval_warnings = self.settings.AI_REVIEW_INTERVAL_WARNINGS
        return self._generation

    async def aclose(self) -> None:
        if self._generation is not None:
            if not await self._generation.validator.aclose(timeout_seconds=10):
                logger.error("Validator workers exceeded the shutdown cleanup budget.")
        if self._gateway is not None:
            await self._gateway.aclose()
        if self._gemini is not None and self._gateway is not self._gemini and (
            not isinstance(self._gateway, ProviderRouter) or "gemini" not in self._gateway.providers
        ):
            await self._gemini.aclose()
