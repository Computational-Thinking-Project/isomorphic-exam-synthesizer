"""Process entrypoint without API, model-client or blueprint initialization."""

from typing import Any

from .aggregator import validate_question
from .base import ValidationReport as AggregateReport
from .sympy_evaluator import validator_process_context


def _validate_four_tiers(
    question_text: str,
    options: list[str],
    correct_key: str,
    blueprint: dict[str, Any] | None,
    timeout: float,
) -> AggregateReport:
    """Run all four tiers inside one reclaimable process, including CAS."""
    with validator_process_context():
        return validate_question(
            question_text,
            options,
            correct_key,
            blueprint=blueprint,
            parameters=None,
            timeout=timeout,
            treat_fallback_as_warning=True,
        )

