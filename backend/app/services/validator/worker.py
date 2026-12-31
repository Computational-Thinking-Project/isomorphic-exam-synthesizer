"""Process entrypoint without API, model-client or blueprint initialization."""

import time
from typing import Any

from .aggregator import validate_question
from .answer_solver import judge_answer
from .base import ValidationReport as AggregateReport
from .sympy_evaluator import validator_process_context
from .typed_questions import check_worked_solution, validate_typed_question


def _validate_four_tiers(
    question_text: str,
    options: list[str],
    correct_key: str,
    blueprint: dict[str, Any] | None,
    timeout: float,
    formulas: list[str] | None = None,
) -> AggregateReport:
    """Run all four tiers inside one reclaimable process, including CAS."""
    started = time.monotonic()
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
        # The process budget is `timeout` plus overhead: extra checks must not turn into a timeout.
        if formulas and time.monotonic() - started < timeout / 2:
            arithmetic = check_worked_solution(formulas, time.monotonic() + timeout / 2)
            if arithmetic is not None:
                report.checks.append(arithmetic)
                report.passed = False
                report.status = "failed"
                report.errors.append(arithmetic.detail or "Wrong calculation in the solution.")
        return report


def _validate_typed(
    question_text: str, options: list[str], correct_key: str, final_answer: str, blueprint: dict[str, Any] | None,
    steps: list[str], formulas: list[str],
) -> AggregateReport:
    """True/false and short-answer checks in the same reclaimable process."""
    with validator_process_context():
        return validate_typed_question(question_text, options, correct_key, final_answer, blueprint, steps, formulas)
