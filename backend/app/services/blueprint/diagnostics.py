"""Bounded, application-owned production diagnostics; never provider payloads."""

import asyncio
import time
from typing import Any

from .common import ToolError

FALLBACK_CODE = "BLUEPRINT_PRODUCTION_FAILED"
ERROR_CODES = frozenset({
    FALLBACK_CODE, "PRODUCER_CANCELLED", "ITEM_TIMEOUT", "JOB_DEADLINE",
    "ITEM_INTERNAL", "ITEM_INPUT_INVALID", "IMAGE_DEPENDENCY", "BLUEPRINT_INVALID",
    "BLUEPRINT_PROFILE_INVALID", "BLUEPRINT_SOURCE_ANSWER_CONFLICT",
    "BLUEPRINT_ARTIFACT_INVALID", "SOURCE_ARTIFACT_INVALID", "SOURCE_CHANGED",
    "SOURCE_NOT_CONFIRMED", "SOURCE_OPTIONS_INVALID", "SOURCE_ANSWER_INVALID",
    "SOURCE_ANSWER_AMBIGUOUS", "INVALID_JSON", "DUPLICATE_JSON_KEY",
    "AI_OUTPUT_TOO_LARGE", "AI_BLOCKED", "AI_TRUNCATED", "API_AUTH",
    "API_MODEL", "API_REQUEST", "API_TRANSPORT", "API_CLIENT", "API_TIMEOUT",
    "API_RATE_LIMIT", "API_SERVICE_UNAVAILABLE", "API_KEY_MISSING", "API_NO_AVAILABLE_KEYS",
    "REQUEST_BUDGET_EXHAUSTED", "GATEWAY_CLOSED",
})
RULES = frozenset({
    "type", "enum", "const", "required", "additionalProperties", "minItems",
    "maxItems", "uniqueItems", "minLength", "maxLength", "pattern", "format",
    "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf",
    "anyOf", "oneOf", "allOf", "not", "dependentRequired", "minProperties",
    "maxProperties", "table_width", "duplicate_id", "unknown_option",
    "source_changed", "invalid_reference", "domain_bounds",
    "allowed_value_outside_bounds", "invariant_without_required_rule",
    "reasoning_cycle", "option_counts", "supplied_answer_count",
    "computed_answer_count", "unverified_evidence", "source_language",
    "context_subject", "descriptive_language", "request_timeout",
}) | ERROR_CODES


def safe_code(value: Any) -> str:
    return value if isinstance(value, str) and value in ERROR_CODES else FALLBACK_CODE


def safe_rules(details: Any) -> list[dict[str, str]]:
    if not isinstance(details, list):
        return []
    rules = []
    for detail in details[:32]:
        if isinstance(detail, dict):
            rule = detail.get("rule")
            if isinstance(rule, str) and rule in RULES and rule not in rules:
                rules.append(rule)
    return [{"rule": rule} for rule in rules[:8]]


def failure_diagnostic(
    exc: BaseException, *, deadline: float | None = None,
) -> tuple[str, list[dict[str, str]]]:
    if isinstance(exc, asyncio.CancelledError):
        return "PRODUCER_CANCELLED", []
    if isinstance(exc, TimeoutError):
        return ("JOB_DEADLINE" if deadline is not None and time.monotonic() >= deadline
                else "ITEM_TIMEOUT"), []
    code = FALLBACK_CODE
    details: list[dict[str, str]] = []
    current: BaseException | None = exc
    seen: set[int] = set()
    # Artifact validation wraps ToolError; retain only known inner codes/rules.
    for _ in range(8):
        if not isinstance(current, ToolError) or id(current) in seen:
            break
        seen.add(id(current))
        candidate = safe_code(current.code)
        if candidate != FALLBACK_CODE:
            code = candidate
        details = (details + safe_rules(current.details))[:8]
        current = current.__cause__
    return code, details
