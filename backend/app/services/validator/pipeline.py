"""Async adapters for existing checkers; unsupported math never becomes a pass."""

import asyncio
import threading
import time
from typing import Any

from app.models.generation import CandidatePayload, ValidationReport, render_solution
from app.services.blueprint.adapters import normalized_text
from app.services.observability.regeneration import event

from .answer_consistency import check_answer_consistency
from .answer_recompute import check_answer_recomputed
from .base import CheckResult
from .base import ValidationReport as AggregateReport
from .process_runner import IsolatedWorkerPool, ProcessResult, run_with_timeout
from .syntax_checker import (
    check_generated_math_delimiters,
    check_latex_delimiters,
    normalize_solution_latex,
)
from .worker import _validate_four_tiers

_DEFAULT_RUN_WITH_TIMEOUT = run_with_timeout


def validate_solution(candidate: CandidatePayload) -> list[CheckResult]:
    solution = candidate.solution
    key_matches = solution.correct_key == candidate.correct_key
    answer_matches = normalized_text(solution.final_answer) == normalized_text(
        candidate.options["ABCD".index(candidate.correct_key)]
    )
    solution_md = render_solution(solution)
    latex = check_latex_delimiters(solution_md, "solution")
    if latex.passed:
        latex = check_generated_math_delimiters(solution_md, "solution")
    latex.check_name = "solution_latex"
    for index, step in enumerate(solution.steps):
        try:
            if normalize_solution_latex(step.latex) != step.latex:
                raise ValueError("step.latex must be normalized before validation.")
        except ValueError as exc:
            detail = f"solution.steps[{index}].latex: {exc}"
            latex = CheckResult(check_name="solution_latex", passed=False, status="failed",
                                detail=detail, errors=[detail])
            break
    # Key checks: the model writes correct_key and final_answer itself, so also
    # compare the key with what the solution derives and with a recomputation.
    key_checks = [
        check for check in (check_answer_consistency(candidate), check_answer_recomputed(candidate))
        if check is not None
    ]
    return [
        *key_checks,
        CheckResult(
            check_name="solution_consistency",
            passed=key_matches and answer_matches,
            status="verified" if key_matches and answer_matches else "failed",
            detail="Solution key and final_answer must match the designated option content.",
        ),
        latex,
    ]



class ValidationTimeoutError(TimeoutError):
    """The isolated validation worker expired while the job deadline remains live."""


class CandidateValidator:
    # `timeout` was the CAS budget before F02. Allow bounded startup and the
    # other three tiers to finish without silently extending CAS's own limit.
    _OVERALL_OVERHEAD_SECONDS = 5.0

    def __init__(self, timeout: float = 5):
        self.timeout = timeout
        self._semaphore = asyncio.Semaphore(3)
        self._pool = IsolatedWorkerPool(max_workers=3, start_method="spawn")
        self._workers: set[asyncio.Task[ProcessResult]] = set()
        self._cancel_signals: dict[asyncio.Task[ProcessResult], threading.Event] = {}
        self._closing = False

    def _worker_done(self, worker: asyncio.Task[ProcessResult]) -> None:
        self._workers.discard(worker)
        self._cancel_signals.pop(worker, None)
        self._semaphore.release()
        # A second cancellation can detach the caller; retrieve its exception.
        if not worker.cancelled():
            worker.exception()

    async def aclose(self, timeout_seconds: float = 10) -> bool:
        """Stop outstanding calculations before app shutdown closes its runtime."""
        self._closing = True
        deadline = time.monotonic() + max(0.0, timeout_seconds)
        for signal in tuple(self._cancel_signals.values()):
            signal.set()
        workers_done = True
        if self._workers:
            try:
                await asyncio.wait_for(
                    asyncio.gather(
                        *(asyncio.shield(worker) for worker in tuple(self._workers)),
                        return_exceptions=True,
                    ),
                    timeout=max(0.1, deadline - time.monotonic()),
                )
            except TimeoutError:
                workers_done = False
        pool_reaped = await asyncio.to_thread(
            self._pool.close,
            timeout_seconds=max(0.05, deadline - time.monotonic()),
            force=True,
        )
        if not workers_done and self._workers:
            try:
                await asyncio.wait_for(
                    asyncio.gather(
                        *(asyncio.shield(worker) for worker in tuple(self._workers)),
                        return_exceptions=True,
                    ),
                    timeout=0.2,
                )
            except TimeoutError:
                pass
            workers_done = not self._workers
        return workers_done and pool_reaped

    async def validate(
        self,
        candidate: CandidatePayload,
        *,
        deadline: float,
        blueprint: dict[str, Any] | None = None,
    ) -> ValidationReport:
        if self._closing:
            raise RuntimeError("Validator is shutting down.")
        async with asyncio.timeout_at(deadline):
            started = time.monotonic()
            await self._semaphore.acquire()
            acquired = time.monotonic()
            worker: asyncio.Task[ProcessResult] | None = None
            try:
                if self._closing:
                    raise RuntimeError("Validator is shutting down.")
                remaining = deadline - asyncio.get_running_loop().time()
                if remaining <= 0:
                    raise TimeoutError
                cas_timeout = min(self.timeout, remaining)
                process_timeout = min(self.timeout + self._OVERALL_OVERHEAD_SECONDS, remaining)
                event("validation_start", queue_ms=round((acquired - started) * 1000),
                      remaining_ms=round(remaining * 1000), budget_ms=round(process_timeout * 1000))
                solution_checks = validate_solution(candidate)
                fields = [
                    ("question_text", candidate.question_text),
                    *[(f"option_{key}", value) for key, value in zip("ABCD", candidate.options, strict=True)],
                ]
                format_failures = {
                    field: check for field, value in fields
                    if not (check := check_generated_math_delimiters(value, field)).passed
                }
                event("precheck", elapsed_ms=round((time.monotonic() - acquired) * 1000),
                      format_failures=len(format_failures),
                      issues=",".join(f"{k}:{v._format_issue}" for k, v in format_failures.items()) or "-")
                if format_failures:
                    for field, failure in format_failures.items():
                        failure._format_field = field
                    return ValidationReport(checks=[*format_failures.values(), *solution_checks])
                cancel_signal = threading.Event()
                worker_args = (
                    candidate.question_text,
                    candidate.options,
                    candidate.correct_key,
                    blueprint,
                    cas_timeout,
                )
                if run_with_timeout is _DEFAULT_RUN_WITH_TIMEOUT:
                    worker = asyncio.create_task(
                        asyncio.to_thread(
                            self._pool.run,
                            _validate_four_tiers,
                            args=worker_args,
                            timeout=process_timeout,
                            cancel_signal=cancel_signal,
                        )
                    )
                else:
                    worker = asyncio.create_task(
                        asyncio.to_thread(
                            run_with_timeout,
                            _validate_four_tiers,
                            args=worker_args,
                            timeout=process_timeout,
                            start_method="spawn",
                            cancel_signal=cancel_signal,
                        )
                    )
                self._workers.add(worker)
                self._cancel_signals[worker] = cancel_signal
                worker.add_done_callback(self._worker_done)
                try:
                    result = await asyncio.shield(worker)
                except BaseException:
                    cancel_signal.set()
                    # Keep the real slot occupied until process termination. A
                    # second cancellation may detach this await, but the done
                    # callback still owns and releases the slot exactly once.
                    try:
                        await asyncio.shield(worker)
                    except BaseException:
                        pass
                    raise
                event("worker", warning=result.timed_out, timed_out=int(result.timed_out),
                      worker_ms=round(result.duration_sec * 1000), **result.metadata.get("timing", {}))
                if result.timed_out:
                    if asyncio.get_running_loop().time() >= deadline:
                        raise TimeoutError("Generation job exceeded its deadline.")
                    raise ValidationTimeoutError("Four-tier validation exceeded its worker budget.")
                if not result.success or not isinstance(result.data, AggregateReport):
                    raise RuntimeError("Four-tier validation worker failed.")
                aggregate = result.data
                checks = [
                    check.model_copy(update={"check_name": "answer_verified"})
                    if check.check_name == "sympy_evaluator"
                    else check
                    for check in aggregate.checks
                ]
                if not aggregate.passed and not any(
                    not check.passed
                    and check.status not in {"unknown", "unsupported", "inconclusive", "timeout"}
                    for check in checks
                ):
                    reasons = "; ".join(aggregate.errors[:3]) if aggregate.errors else ""
                    detail = (
                        f"The four-tier validator rejected this candidate: {reasons[:500]}"
                        if reasons
                        else "The four-tier validator rejected this candidate."
                    )
                    checks.append(
                        CheckResult(
                            check_name="validation_aggregate",
                            passed=False,
                            status="failed",
                            detail=detail,
                        )
                    )
                return ValidationReport(checks=[*checks, *solution_checks])
            finally:
                if worker is None:
                    self._semaphore.release()
                event("validation_end", elapsed_ms=round((time.monotonic() - started) * 1000))
