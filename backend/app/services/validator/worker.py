"""Process entrypoint without API, model-client or blueprint initialization."""

from typing import Any

from .aggregator import validate_question
from .answer_solver import judge_answer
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
        report = validate_question(
            question_text,
            options,
            correct_key,
            blueprint=blueprint,
            parameters=None,
            timeout=timeout,
            treat_fallback_as_warning=True,
        )
        # Recompute the answer for families the CAS tier routes to rule fallback.
        recomputed = judge_answer(question_text, options, correct_key)
        if recomputed is not None:
            report.checks.append(recomputed)
            if not recomputed.passed:
                report.passed = False
                report.status = "failed"
                report.errors.append(recomputed.detail or "Recomputed answer differs from correct_key.")
        return report
