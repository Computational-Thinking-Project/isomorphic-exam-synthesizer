"""Async generation from a fixed Blueprint, with bounded retries and shared quota."""

import asyncio
import hashlib
import logging
import re
import secrets
import time
import uuid
from collections.abc import Awaitable, Callable, Sequence
from copy import deepcopy
from typing import Any, Literal

from pydantic import BaseModel

from app.models.generation import (
    BatchResult,
    Candidate,
    CandidatePayload,
    GeneratedQuestion,
    QuestionCandidates,
    QuestionResult,
    ShortAnswerCandidates,
    ShortAnswerDraft,
    StepByStepSolution,
    TrueFalseCandidates,
    TrueFalseDraft,
    ValidationReport,
    render_solution,
)
from app.models.question_type import QuestionType
from app.models.schemas import SourceQuestion
from app.services.ai.gateway import (
    GatewayError,
    JsonGateway,
    JsonRequest,
    RequestContext,
    ThinkingConfig,
)
from app.services.ai.router import cache_models
from app.services.ai.structured_output import parse_model_output
from app.services.blueprint.adapters import (
    item_type,
    normalized_text,
    prepare_sources,
    source_to_item,
    validate_math_blueprint,
)
from app.services.blueprint.ai_client import ProviderError, reply_from_response
from app.services.blueprint.common import ToolError, canonical, load_json
from app.services.blueprint.config import Config
from app.services.blueprint.input_adapter import Contracts
from app.services.blueprint.service import source_fingerprint
from app.services.observability.regeneration import event, safe_code
from app.services.validator.base import CheckResult
from app.services.validator.pipeline import CandidateValidator, ValidationTimeoutError
from app.services.validator.review_relations import (
    INTERVAL_WARNING,
    reviewable_intervals,
    reviewable_relations,
    with_review_warning,
)
from app.services.validator.syntax_checker import (
    math_regions,
    normalize_solution_latex,
    strip_math,
    wrap_bare_math,
)

from .feedback import schema_feedback, validation_feedback
from .prompts import (
    BLUEPRINT_PROMPT_VERSION,
    PROMPT_VERSION,
    TYPED_PROMPT_VERSION,
    build_prompt,
    system_prompt,
    true_false_key,
)

ResultCallback = Callable[[QuestionResult], Awaitable[None]]
AcceptCandidate = Callable[[Candidate], Awaitable[bool]]

_CHECKS = {
    "answer_consistency", "answer_recomputed", "answer_rounding", "answer_unverified", "answer_verified", "distractor_reasonableness", "four_options", "generated_math_delimiters",
    "latex_syntax", "logic_valid", "mathematical_invariants", "no_duplicates", "one_correct",
    "parameter_bounds", "rule_fallback", "solution_arithmetic", "solution_consistency", "solution_latex", "solution_notes",
    "sympy_evaluator", "syntax_valid", "validation_aggregate",
}


def _failed_checks(failures: list[CheckResult]) -> str:
    pairs = []
    for check in failures[:16]:
        name = check.check_name if check.check_name in _CHECKS else "unknown"
        status = check.status or "failed"
        if status not in {"failed", "domain_error", "error", "invalid", "verified",
                          "inconclusive", "unsupported", "timeout"}:
            status = "unknown"
        pairs.append(f"{name}:{status}")
    return ",".join(pairs) or "-"


def _trace_aggregate(report: ValidationReport, attempt: int) -> None:
    blockers = [check for check in report.checks if check._blocks_aggregate]
    reasons = [reason for check in blockers for reason in check._pair_reasons]
    categories = {"equation", "malformed", "relation", "unparsed", "symbolic"}
    unparsed = {pair for check in blockers for pair in check._unparsed_pairs}
    event(
        "aggregate_rejected", attempt=attempt,
        blockers=_failed_checks(blockers) if blockers else "unknown",
        inconclusive_pairs=len(reasons),
        reasons=",".join(sorted(categories.intersection(reasons))) or "unknown",
        unparsed_pairs=",".join(sorted(unparsed & {"AB", "AC", "AD", "BC", "BD", "CD"})) or "-",
    )


def fingerprint(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def candidate_identity(candidate: Candidate) -> str:
    # Option shuffling or a different solution alone does not create a new question.
    if candidate.kind == "short_answer":
        # No options tell two versions apart, so LaTeX spacing must not either.
        return fingerprint(["".join(normalized_text(candidate.question_text).split())])
    return fingerprint([
        normalized_text(candidate.question_text),
        sorted(normalized_text(option) for option in candidate.options),
    ])


_COSMETIC = re.compile(r"\\left(?![a-z])|\\right(?![a-z])|\\[,;!]|[$\s]")


def question_identity(kind: QuestionType, question_text: str, options: Sequence[str], correct_key: str) -> str:
    """Same question for a student: LaTeX spacing and new distractors do not make another one."""
    def bare(text: str) -> str:
        return _COSMETIC.sub("", normalized_text(text))

    if kind == "single_choice":
        return fingerprint([bare(question_text), bare(options["ABCD".index(correct_key)])])
    # The true or false wording of each statement differs per version, so compare the stem.
    return fingerprint([bare(question_text)])


_NAMED = re.compile(r"^(?:[A-Za-z]=)?[A-Za-z](?:\([a-z]\))?=")
_FIELD_NAME = re.compile(r"\b(?:false|true)_text\b")  # schema names the model repeats to readers
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


def data_identity(kind: QuestionType, question_text: str, options: Sequence[str], correct_key: str) -> str | None:
    """The mathematical data of a question, whatever its wording; None when the stem has no numbers.

    Three versions that ask about the same function in other words share one answer, so they
    are one question for students who compare papers.
    """
    def bare(text: str) -> str:
        return _NAMED.sub("", _COSMETIC.sub("", normalized_text(text)))

    formulas = {bare(formula) for formula in math_regions(question_text)}
    data = sorted(formula for formula in formulas if _NUMBER.search(formula))
    prose = sorted(_NUMBER.findall(strip_math(question_text)))
    if not data and not prose:
        return None
    answer = bare(options["ABCD".index(correct_key)]) if kind == "single_choice" else correct_key
    return fingerprint(["data", data, prose, None if kind == "true_false" else answer])


def _identity(candidate: Candidate) -> str:
    return question_identity(candidate.kind, candidate.question_text, candidate.options, candidate.correct_key)


def _data(candidate: Candidate) -> str | None:
    return data_identity(candidate.kind, candidate.question_text, candidate.options, candidate.correct_key)


def _source_keys(source: SourceQuestion, item: dict[str, Any]) -> list[str]:
    """The source carries no resolved key: with any of its options as the answer it is still a copy."""
    return list("ABCD") if item_type(item) == "single_choice" else [source.correct_answer]


def current_prompt_version(kind: QuestionType, mapping_version: str) -> str:
    if kind != "single_choice":
        return f"{kind}-{TYPED_PROMPT_VERSION}"
    return BLUEPRINT_PROMPT_VERSION if mapping_version == "1.3" else PROMPT_VERSION


class GenerationService:
    MAX_ATTEMPTS = 4  # Initial call + at most three further calls, including repair.

    def __init__(self, gateway: JsonGateway, validator: CandidateValidator | None = None):
        self.gateway = gateway
        self.interval_warnings = False
        self.validator = validator or CandidateValidator()
        self.schema = load_json(Config().schema_path)
        self.contracts = Contracts(self.schema)

    def _prepare(
        self, source: SourceQuestion, blueprint: dict[str, Any], variation_modes: list[str],
        *, mapping_version: str = "1.2",
    ) -> dict[str, Any]:
        item = source_to_item(source)
        validate_math_blueprint(blueprint, item, self.contracts, self.schema)
        supported = {
            transform["dimension"]
            for transform in blueprint["requirement"]["variation_policy"]["allowed_transformations"]
        }
        # Profile 1.3 derives AI dimensions strictly from Blueprint (excluding option_order).
        from .mode_mapper import BLUEPRINT_MAPPING_VERSION, question_policy
        if mapping_version not in {"1.0", "1.1", "1.2", "1.3"}:
            raise ToolError("ERR_CONFIG_CONFLICT", "Unknown generation mapping version.")
        if mapping_version == BLUEPRINT_MAPPING_VERSION:
            supported = set(question_policy(blueprint, mapping_version)["canonical_dimensions"])
        if not set(variation_modes) <= supported:
            raise ToolError("ERR_CONFIG_CONFLICT", "Chế độ biến thể không được Blueprint hỗ trợ.")
        return item

    def _request_fingerprint(
        self, item: dict[str, Any], blueprint: dict[str, Any], seed: int, variation_modes: list[str],
        *, mapping_version: str = "1.2", prompt_version: str | None = None,
        fallback: bool = False,
    ) -> str:
        return fingerprint({
            "source": item, "blueprint": blueprint, "seed": seed,
            "variation_modes": sorted(set(variation_modes)),
            "model": cache_models(self.gateway)[int(fallback)],
            "prompt_version": prompt_version or current_prompt_version(item_type(item), mapping_version),
        })

    def _generation_config(
        self,
        *,
        system_instruction: str,
        response_json_schema: dict[str, Any],
        max_output_tokens: int,
    ) -> JsonRequest:
        kwargs: dict[str, Any] = {
            "system_instruction": system_instruction,
            "response_mime_type": "application/json",
            "response_json_schema": response_json_schema,
            "max_output_tokens": max_output_tokens,
        }
        thinking_budget = getattr(self.gateway, "thinking_budget", None)
        if thinking_budget is not None:
            kwargs["thinking_config"] = ThinkingConfig(thinking_budget=thinking_budget)
        return JsonRequest(**kwargs)

    async def _request_candidate(
        self, prompt: str, context: RequestContext, repair: Candidate | None,
        *, mapping_version: str = "1.2", kind: QuestionType = "single_choice", seed: int = 0,
    ) -> Candidate:
        # Only single-choice questions use the solution-only repair.
        schema: type[BaseModel] = (
            StepByStepSolution if repair else CandidatePayload if kind == "single_choice"
            else TrueFalseDraft if kind == "true_false" else ShortAnswerDraft
        )
        response = await self.gateway.generate_content(
            contents=prompt,
            config=self._generation_config(
                system_instruction=system_prompt(kind, mapping_version),
                response_json_schema=schema.model_json_schema(),
                max_output_tokens=16384,
            ),
            context=context,
        )
        text = reply_from_response(response).text
        if repair:
            return repair.model_copy(update={"solution": parse_model_output(text, StepByStepSolution)})
        if kind == "single_choice":
            return parse_model_output(text, CandidatePayload)
        if kind == "true_false":
            return parse_model_output(text, TrueFalseDraft).to_candidate(true_false_key(seed))
        try:
            return parse_model_output(text, ShortAnswerDraft).to_candidate()
        except ValueError:
            raise ToolError("ANSWER_FORMAT_INVALID", "Đáp số không vừa bốn ô của phiếu trả lời.") from None

    async def _request_versions(
        self, blueprint: dict[str, Any], modes: list[str], seeds: dict[int, int],
        context: RequestContext,
        *, feedback: list[dict[str, str]] | None = None, mapping_version: str = "1.2",
        kind: QuestionType = "single_choice",
    ) -> dict[int, Candidate]:
        prompt = build_prompt(
            blueprint=blueprint, seed=next(iter(seeds.values())), variation_modes=modes,
            feedback=feedback,
        )
        prompt += (
            "\nSinh các biến thể khác nhau cho cùng câu nguồn trong MỘT JSON variants. "
            "Mỗi phần tử gồm version_index và candidate theo schema. "
            "Trả đúng các version_index được yêu cầu, không trùng mã. "
            "Mỗi candidate tuân thủ đầy đủ quy tắc câu hỏi, đáp án và lời giải.\n"
            + canonical({"versions": [{"version_index": v, "seed": seed} for v, seed in seeds.items()],
                         })
        )
        if kind != "single_choice":
            prompt += "\nMỗi version_index dùng dữ kiện (số liệu, hàm số hoặc tình huống) khác nhau trong question_text."
        schema: type[QuestionCandidates | TrueFalseCandidates | ShortAnswerCandidates] = (
            TrueFalseCandidates if kind == "true_false"
            else ShortAnswerCandidates if kind == "short_answer" else QuestionCandidates
        )
        response = await self.gateway.generate_content(
            contents=prompt, context=context,
            config=self._generation_config(
                system_instruction=system_prompt(kind, mapping_version),
                response_json_schema=schema.model_json_schema(),
                max_output_tokens=32768,
            ),
        )
        batch = parse_model_output(reply_from_response(response).text, schema)
        indices = [entry.version_index for entry in batch.variants]
        if len(indices) != len(set(indices)) or set(indices) != set(seeds):
            raise ToolError("GENERATION_INVALID", "Batch không khớp các mã đề được yêu cầu.")
        candidates: dict[int, Candidate] = {}
        for entry in batch.variants:
            draft = entry.candidate
            if isinstance(draft, CandidatePayload):
                candidates[entry.version_index] = draft
                continue
            if isinstance(draft, TrueFalseDraft):
                candidates[entry.version_index] = draft.to_candidate(true_false_key(seeds[entry.version_index]))
                continue
            try:
                candidates[entry.version_index] = draft.to_candidate()
            except ValueError:
                # This version alone is requested again by _generate.
                continue
        return candidates

    async def generate_question(
        self, source: SourceQuestion, blueprint: dict[str, Any], *,
        confirmed_source_hash: str, context: RequestContext, seed: int = 100,
        version_index: int = 1, variation_modes: list[str] | None = None,
    ) -> QuestionResult:
        source = source.model_copy(deep=True)
        blueprint = deepcopy(blueprint)
        modes = list(variation_modes or [])
        item = self._prepare(source, blueprint, modes)
        if not confirmed_source_hash or source_fingerprint([item]) != confirmed_source_hash:
            raise ToolError("SOURCE_NOT_CONFIRMED", "Nguồn chưa được xác nhận hoặc đã thay đổi.")
        return await self._generate(source, item, blueprint, context, seed, version_index, modes)

    @staticmethod
    def _normalize_candidate(candidate: Candidate) -> Candidate:
        # Normalize only new provider output, including batch and solution repair.
        # Invalid expressions stay intact so solution_latex can request repair.
        normalized = candidate.model_copy(deep=True)
        for step in normalized.solution.steps:
            try:
                step.latex = normalize_solution_latex(step.latex)
            except ValueError:
                pass
            step.explanation = wrap_bare_math(_FIELD_NAME.sub("mệnh đề", step.explanation))
        return normalized

    async def _generate(
        self, source: SourceQuestion, item: dict[str, Any], blueprint: dict[str, Any],
        context: RequestContext, seed: int, version_index: int, variation_modes: list[str],
        previous: GeneratedQuestion | None = None, accept: AcceptCandidate | None = None,
        excluded_identities: set[str] | None = None, max_math_retries: int | None = None,
        initial_candidate: Candidate | None = None,
        initial_attempt: int = 1,
        initial_validation: Any = None,
        allow_relation_warning: bool = False,
        mapping_version: str = "1.2",
        teacher_feedback: list[dict[str, str]] | None = None,
        used_data: set[str] | None = None,
    ) -> QuestionResult:
        result = QuestionResult(
            version_index=version_index, source_question_id=source.id,
            request_fingerprint=self._request_fingerprint(
                item, blueprint, seed, variation_modes, mapping_version=mapping_version,
            ),
        )
        excluded = {
            question_identity(item_type(item), source.question_text, source.options, key)
            for key in _source_keys(source, item)
        } | (excluded_identities or set())
        if previous:
            excluded.add(_identity(previous))
        feedback: list[dict[str, str]] = []
        previous_payload: Any = previous.model_dump() if previous else None
        repair_candidate: Candidate | None = None
        kind = item_type(item)
        request_options: dict[str, Any] = {"mapping_version": mapping_version} if mapping_version == "1.3" else {}
        if kind != "single_choice":
            request_options.update(kind=kind, seed=seed)
        solution_repairs = schema_failures = math_failures = 0
        last_code = "GENERATION_INVALID"
        started = time.monotonic()
        mode = "new"
        # A valid question that only repeats the data of another version: kept while one more
        # request tries other data, because some problems allow no other numbers.
        spare: tuple[int, Candidate, ValidationReport] | None = None

        def finish(candidate: Candidate, validation: ValidationReport) -> QuestionResult:
            result.validation = validation
            result.candidate = GeneratedQuestion(
                **candidate.model_dump(), variant_id="var_" + uuid.uuid4().hex,
                source_question_id=source.id, blueprint_fingerprint=fingerprint(blueprint),
                seed=seed, solution_md=render_solution(candidate.solution),
                has_warning=validation.has_warning,
            )
            if context.route.fallback:
                result.request_fingerprint = self._request_fingerprint(
                    item, blueprint, seed, variation_modes, mapping_version=mapping_version, fallback=True,
                )
            result._exhausted_attempts = False
            record_attempt("VALID", "accept")
            return result

        def record_attempt(
            code: str, decision: str, failed: list[CheckResult] | None = None, duplicate: bool = False,
        ) -> None:
            if context.priority != "review":
                return
            event(
                "attempt", warning=decision == "stop", attempt=result.attempts,
                mode=mode, code=safe_code(code), checks=_failed_checks(failed or []),
                duplicate=int(duplicate), decision=decision,
                elapsed_ms=int((time.monotonic() - started) * 1000),
            )

        try:
            async with asyncio.timeout_at(context.deadline):
                for attempt in range(initial_attempt, self.MAX_ATTEMPTS + 1):
                    if spare is not None and attempt > spare[0] + 1:
                        break
                    result.attempts = attempt
                    started = time.monotonic()
                    mode = "repair_solution" if repair_candidate is not None else "new"
                    prompt = build_prompt(
                        blueprint=blueprint, seed=seed, variation_modes=variation_modes,
                        feedback=[*(teacher_feedback or []), *feedback], previous=previous_payload,
                        repair_solution=repair_candidate is not None,
                    )
                    try:
                        if attempt == initial_attempt and initial_candidate is not None:
                            candidate = initial_candidate
                        else:
                            candidate = await self._request_candidate(
                                prompt, context, repair_candidate,
                                **request_options,
                            )
                    except (GatewayError, ProviderError) as exc:
                        last_code = exc.code
                        result._exhausted_attempts = exc.retryable and attempt == self.MAX_ATTEMPTS
                        if not exc.retryable or attempt == self.MAX_ATTEMPTS:
                            record_attempt(last_code, "stop")
                            break
                        record_attempt(last_code, "retry")
                        repair_candidate = None
                        await asyncio.sleep(min(2 ** (attempt - 1), 4))
                        continue
                    except ToolError as exc:
                        last_code = exc.code
                        schema_failures += 1
                        feedback = schema_feedback(exc.code)
                        repair_candidate = None
                        result._exhausted_attempts = attempt == self.MAX_ATTEMPTS
                        if schema_failures > 2:
                            record_attempt(last_code, "stop")
                            break
                        record_attempt(last_code, "stop" if result._exhausted_attempts else "retry")
                        continue

                    if attempt == initial_attempt and initial_candidate is not None and initial_validation is not None:
                        if isinstance(initial_validation, BaseException):
                            raise initial_validation
                        result.validation = initial_validation
                    else:
                        candidate = self._normalize_candidate(candidate)
                        if context.priority == "review":
                            event("candidate_ready", attempt=attempt,
                                  elapsed_ms=round((time.monotonic() - started) * 1000))
                        result.validation = await self.validator.validate(
                            candidate, deadline=context.deadline, blueprint=blueprint
                        )
                    # Snapshots of a single regenerated question use the older identity.
                    duplicate = not excluded.isdisjoint({_identity(candidate), candidate_identity(candidate)})
                    if (allow_relation_warning and not duplicate
                            and reviewable_relations(candidate.options, result.validation)):
                        result.validation = with_review_warning(result.validation)
                        event("validation_warning", attempt=attempt, check="no_duplicates", reason="relation")
                    elif (allow_relation_warning and self.interval_warnings and not duplicate
                          and any(f.get("code") == "relation" for f in feedback)
                          and reviewable_intervals(candidate.options, result.validation)):
                        result.validation = with_review_warning(result.validation, INTERVAL_WARNING)
                        event("validation_warning", attempt=attempt, check="no_duplicates", reason="mixed_interval")
                    failures = result.validation.failures
                    if context.priority == "review" and any(c.check_name == "validation_aggregate" for c in failures):
                        _trace_aggregate(result.validation, attempt)
                    if (used_data is not None and spare is None and not failures and not duplicate
                            and attempt < self.MAX_ATTEMPTS and _data(candidate) in used_data):
                        spare = (attempt, candidate, result.validation)
                        previous_payload = candidate.model_dump()
                        feedback = validation_feedback(result.validation, [], True, typed=kind != "single_choice")
                        repair_candidate = None
                        record_attempt("DUPLICATE_CANDIDATE", "retry", duplicate=True)
                        continue
                    if not failures and not duplicate and accept is not None:
                        duplicate = not await accept(candidate)
                    if not failures and not duplicate:
                        return finish(candidate, result.validation)
                    if any(check.check_name == "answer_verified" for check in failures):
                        math_failures += 1
                        if max_math_retries is not None and math_failures > max_math_retries:
                            last_code = "MATH_RETRIES_EXHAUSTED"
                            record_attempt(last_code, "stop", failures, duplicate)
                            break
                    previous_payload = candidate.model_dump()
                    feedback = validation_feedback(
                        result.validation, feedback, duplicate, typed=kind != "single_choice",
                    )
                    last_code = "DUPLICATE_CANDIDATE" if duplicate else "VALIDATION_FAILED"
                    if context.priority != "review":
                        logging.getLogger(__name__).info(
                            "Generation validation attempt=%s code=%s checks=%s",
                            attempt, last_code, _failed_checks(failures),
                        )
                    result._exhausted_attempts = attempt == self.MAX_ATTEMPTS
                    solution_only = (
                        kind == "single_choice" and not duplicate and failures
                        and all(check.check_name in {"solution_consistency", "solution_latex"} for check in failures)
                    )
                    repair_candidate = candidate if solution_only and solution_repairs == 0 else None
                    if repair_candidate:
                        solution_repairs += 1
                    decision = "repair_solution" if repair_candidate else "retry"
                    record_attempt(last_code, "stop" if result._exhausted_attempts else decision, failures, duplicate)
        except ValidationTimeoutError:
            result._exhausted_attempts = False
            last_code = "VALIDATION_TIMEOUT"
            record_attempt(last_code, "stop")
        except TimeoutError:
            result._exhausted_attempts = False
            last_code = "JOB_DEADLINE"
            record_attempt(last_code, "stop")
        except asyncio.CancelledError:
            record_attempt("CANCELLED", "stop")
            raise
        except Exception:
            result._exhausted_attempts = False
            last_code = "GENERATION_INTERNAL"
            record_attempt(last_code, "stop")
        if spare is not None and last_code != "JOB_DEADLINE" and (accept is None or await accept(spare[1])):
            return finish(spare[1], spare[2])
        result.error_code = last_code
        return result

    async def regenerate_from_snapshots(
        self, source: SourceQuestion, blueprint: dict[str, Any], *,
        confirmed_source_hash: str, context: RequestContext,
        excluded_identities: set[str],
        teacher_feedback: list[dict[str, str]] | None = None,
        variation_modes: list[str] | None = None, mapping_version: str = "1.2",
    ) -> QuestionResult:
        """Regenerate persisted content without inventing old structured solutions."""
        source = source.model_copy(deep=True)
        blueprint = deepcopy(blueprint)
        modes = list(variation_modes or [])
        item = self._prepare(source, blueprint, modes, mapping_version=mapping_version)
        if not confirmed_source_hash or source_fingerprint([item]) != confirmed_source_hash:
            raise ToolError("SOURCE_NOT_CONFIRMED", "Nguồn chưa được xác nhận hoặc đã thay đổi.")
        result = await self._generate(
            source, item, blueprint, context, secrets.randbelow(2 ** 31), 1, modes,
            allow_relation_warning=context.priority == "review",
            excluded_identities=set(excluded_identities), max_math_retries=2, teacher_feedback=teacher_feedback, mapping_version=mapping_version,
        )
        event("generation", attempts=result.attempts, code=safe_code(result.error_code or "VALID"))
        return result

    async def regenerate_question(
        self, source: SourceQuestion, blueprint: dict[str, Any], previous: GeneratedQuestion, *,
        confirmed_source_hash: str, context: RequestContext, version_index: int = 1,
        variation_modes: list[str] | None = None,
        current_candidates: list[GeneratedQuestion] | None = None,
    ) -> QuestionResult:
        source = source.model_copy(deep=True)
        blueprint = deepcopy(blueprint)
        previous = previous.model_copy(deep=True)
        modes = list(variation_modes or [])
        item = self._prepare(source, blueprint, modes)
        if not confirmed_source_hash or source_fingerprint([item]) != confirmed_source_hash:
            raise ToolError("SOURCE_NOT_CONFIRMED", "Nguồn chưa được xác nhận hoặc đã thay đổi.")
        if previous.source_question_id != source.id or previous.blueprint_fingerprint != fingerprint(blueprint):
            raise ToolError("PREVIOUS_VARIANT_MISMATCH", "Câu cũ không thuộc nguồn và Blueprint này.")
        # BE supplies the current same-source candidates from the other versions.
        # Snapshot checks cannot replace a transaction-time uniqueness check in BE.
        peers = [candidate.model_copy(deep=True) for candidate in current_candidates or []]
        if any(
            candidate.source_question_id != source.id
            or candidate.blueprint_fingerprint != fingerprint(blueprint)
            for candidate in peers
        ):
            raise ToolError("PREVIOUS_VARIANT_MISMATCH", "Câu ở mã đề khác không thuộc nguồn và Blueprint này.")
        seed = (previous.seed + 1 + secrets.randbelow(2 ** 30)) % (2 ** 31)
        return await self._generate(
            source, item, blueprint, context, seed, version_index, modes, previous=previous,
            excluded_identities={_identity(candidate) for candidate in peers},
        )

    async def generate_exam_drafts(
        self, sources: list[SourceQuestion], blueprints: dict[str, dict[str, Any]], *,
        confirmed_source_hash: str, n_versions: int, context: RequestContext,
        base_seed: int = 100, variation_modes: list[str] | None = None,
        completed: list[QuestionResult] | None = None, on_result: ResultCallback | None = None,
        committed_fallbacks: frozenset[tuple[int, str]] = frozenset(),
        source_variation_modes: dict[str, tuple[str, ...]] | None = None,
        mapping_version: str = "1.2",
        clone_source_ids: frozenset[str] = frozenset(),
        selected_slots: frozenset[tuple[int, str]] | None = None,
        reserve_versions: Callable[[tuple[int, ...]], Awaitable[None]] | None = None,
    ) -> BatchResult:
        sources = [source.model_copy(deep=True) for source in sources]
        blueprints = deepcopy(blueprints)
        modes = list(variation_modes or [])
        per_source_modes = (
            {key: list(value) for key, value in source_variation_modes.items()}
            if source_variation_modes is not None else {source.id: modes for source in sources}
        )
        if source_variation_modes is not None:
            from app.services.generation.mode_mapper import question_policy

            expected_policies = {
                key: question_policy(value, mapping_version)["canonical_dimensions"]
                for key, value in blueprints.items()
            }
            if (
                per_source_modes != expected_policies
                or set(per_source_modes) != {source.id for source in sources}
                or clone_source_ids != {key for key, value in expected_policies.items() if not value}
            ):
                raise ToolError("BLUEPRINTS_NOT_READY", "Chính sách theo câu không khớp Blueprint đã đóng băng.")
        elif clone_source_ids:
            raise ToolError("BLUEPRINTS_NOT_READY", "Clone cần chính sách theo câu.")
        items = prepare_sources(sources)
        if not 1 <= n_versions <= 4:
            raise ToolError("VERSION_COUNT_INVALID", "Số mã đề phải từ 1 đến 4.")
        if not confirmed_source_hash or source_fingerprint(items) != confirmed_source_hash:
            raise ToolError("SOURCE_NOT_CONFIRMED", "Nguồn chưa được xác nhận hoặc đã thay đổi.")
        if set(blueprints) != {source.id for source in sources}:
            raise ToolError("BLUEPRINTS_NOT_READY", "Cần đủ Blueprint cho toàn bộ đề nguồn.")
        for source in sources:
            self._prepare(source, blueprints[source.id], per_source_modes[source.id], mapping_version=mapping_version)
        slots = [
            (version, index, source, base_seed + version * 1000 + index)
            for index, source in enumerate(sources)
            for version in range(1, n_versions + 1)
        ]
        cached = {(r.version_index, r.source_question_id): r.model_copy(deep=True) for r in completed or []}
        slot_keys = {(version, source.id) for version, _, source, _ in slots}
        if selected_slots is not None and not selected_slots <= slot_keys:
            raise ToolError("RESUME_MISMATCH", "Vị trí cần sinh không thuộc đề nguồn.")
        clone_slots = {key for key in slot_keys if key[1] in clone_source_ids}
        if (
            len(cached) != len(completed or [])
            or not (set(cached) | committed_fallbacks) <= slot_keys
            or set(cached) & committed_fallbacks
            or (set(cached) | committed_fallbacks) & clone_slots
        ):
            raise ToolError("RESUME_MISMATCH", "Kết quả lưu không khớp các vị trí cần sinh.")
        seen: dict[str, set[str]] = {source.id: set() for source in sources}
        # Exams saved before the stricter identity must still resume.
        saved_identities: dict[str, set[str]] = {source.id: set() for source in sources}
        used_data: dict[str, set[str]] = {
            source.id: {
                data for key in _source_keys(source, item)
                if (data := data_identity(item_type(item), source.question_text, source.options, key))
            }
            for source, item in zip(sources, items, strict=True)
        }
        for version, index, source, seed in slots:
            saved = cached.get((version, source.id))
            if saved:
                expected = self._request_fingerprint(items[index], blueprints[source.id], seed, per_source_modes[source.id], mapping_version=mapping_version)
                compatible = {expected}
                if len(cache_models(self.gateway)) == 2:
                    compatible.add(self._request_fingerprint(
                        items[index], blueprints[source.id], seed, per_source_modes[source.id],
                        mapping_version=mapping_version, fallback=True,
                    ))
                current_prompt = current_prompt_version(item_type(items[index]), mapping_version)
                older = {
                    "2.0.5": ("2.0.4", "2.0.3", "2.0.2", "2.0.1"),
                    "2.1.4": ("2.1.3", "2.1.2", "2.1.1", "2.1.0"),
                    "true_false-1.1.0": ("true_false-1.0.0",),
                    "short_answer-1.1.0": ("short_answer-1.0.0",),
                }
                for previous_prompt in older.get(current_prompt, ()):
                    # Allow already validated slots from the same mapping and provider.
                    compatible.add(self._request_fingerprint(
                        items[index], blueprints[source.id], seed, per_source_modes[source.id],
                        mapping_version=mapping_version, prompt_version=previous_prompt,
                    ))
                if (
                    saved.request_fingerprint not in compatible or saved.candidate is None or saved.error_code
                    or saved.candidate.source_question_id != source.id
                    or saved.candidate.seed != seed
                    or saved.candidate.blueprint_fingerprint != fingerprint(blueprints[source.id])
                    or saved.validation is None or saved.validation.failures
                ):
                    raise ToolError("RESUME_MISMATCH", "Không tái dùng kết quả cũ khác nguồn/config hoặc bị lỗi.")
                identity = candidate_identity(saved.candidate)
                if identity in saved_identities[source.id]:
                    raise ToolError("RESUME_MISMATCH", "Kết quả lưu trùng câu giữa các mã đề.")
                saved_identities[source.id].add(identity)
                seen[source.id].add(_identity(saved.candidate))
                if data := _data(saved.candidate):
                    used_data[source.id].add(data)
        # Validate cached siblings before filtering so uniqueness and seeds depend
        # on the frozen exam, including slots outside the current window.
        if selected_slots is not None:
            slots = [slot for slot in slots if (slot[0], slot[2].id) in selected_slots]
            clone_slots &= selected_slots
            committed_fallbacks &= selected_slots
        results: list[QuestionResult | None] = [None] * len(slots)

        def request_context(versions: tuple[int, ...]) -> RequestContext:
            if reserve_versions is None:
                return context

            async def reserve() -> None:
                await reserve_versions(versions)

            return RequestContext(context.deadline, reserve, priority="initial", route=context.route)

        for index, source in enumerate(sources):
            pending = [
                (position, version, seed)
                for position, (version, source_index, _, seed) in enumerate(slots)
                if source_index == index
                and (version, source.id) not in committed_fallbacks | clone_slots
                and (version, source.id) not in cached
            ]
            for position, (version, source_index, _, _) in enumerate(slots):
                if source_index == index and (version, source.id) in cached:
                    results[position] = cached[(version, source.id)]
            if not pending:
                continue
            kind = item_type(items[index])
            request_options: dict[str, Any] = {"mapping_version": mapping_version} if mapping_version == "1.3" else {}
            if kind != "single_choice":
                request_options["kind"] = kind
            initial: dict[int, Candidate] = {}
            batch_error: str | None = None
            batch_attempt = 1
            batch_exhausted = False
            schema_failures = 0
            batch_feedback: list[dict[str, str]] = []
            if len(pending) > 1:
                try:
                    async with asyncio.timeout_at(context.deadline):
                        for batch_attempt in range(1, self.MAX_ATTEMPTS + 1):
                            try:
                                initial = await self._request_versions(
                                    blueprints[source.id], per_source_modes[source.id],
                                    {version: seed for _, version, seed in pending},
                                    request_context(tuple(version for _, version, _ in pending)),
                                    feedback=batch_feedback,
                                    **request_options,
                                )
                                batch_error = None
                                break
                            except (GatewayError, ProviderError) as exc:
                                batch_error = exc.code
                                batch_exhausted = exc.retryable and batch_attempt == self.MAX_ATTEMPTS
                                if not exc.retryable or batch_attempt == self.MAX_ATTEMPTS:
                                    break
                                await asyncio.sleep(min(2 ** (batch_attempt - 1), 4))
                            except ToolError as exc:
                                batch_error = exc.code
                                schema_failures += 1
                                batch_feedback = schema_feedback(exc.code)
                                batch_exhausted = batch_attempt == self.MAX_ATTEMPTS
                                if schema_failures > 2:
                                    break
                except TimeoutError:
                    batch_error = "JOB_DEADLINE"
                    batch_exhausted = False
            async def accept(candidate: Candidate) -> bool:
                identity = _identity(candidate)
                if identity in seen[source.id]:
                    return False
                seen[source.id].add(identity)
                if data := _data(candidate):
                    used_data[source.id].add(data)
                return True

            val_tasks: dict[int, tuple[Candidate, asyncio.Task[Any]]] = {}
            if not batch_error and len(pending) > 1 and initial:
                for _, version, _ in pending:
                    if version in initial:
                        normalized = self._normalize_candidate(initial[version])
                        val_tasks[version] = (
                            normalized,
                            asyncio.create_task(
                                self.validator.validate(
                                    normalized,
                                    deadline=context.deadline,
                                    blueprint=blueprints[source.id],
                                )
                            ),
                        )

            try:
                for position, version, seed in pending:
                    if batch_error:
                        result = QuestionResult(
                            version_index=version, source_question_id=source.id,
                            request_fingerprint=self._request_fingerprint(
                                items[index], blueprints[source.id], seed, per_source_modes[source.id],
                                mapping_version=mapping_version,
                            ), error_code=batch_error, attempts=batch_attempt,
                        )
                        result._exhausted_attempts = batch_exhausted
                    else:
                        init_cand = initial.get(version)
                        init_val: Any = None
                        if version in val_tasks:
                            init_cand, task = val_tasks.pop(version)
                            try:
                                init_val = await task
                            except asyncio.CancelledError:
                                raise
                            except Exception as exc:
                                init_val = exc
                        result = await self._generate(
                            source, items[index], blueprints[source.id], request_context((version,)),
                            seed, version, per_source_modes[source.id], accept=accept,
                            initial_candidate=init_cand,
                            initial_attempt=batch_attempt,
                            initial_validation=init_val,
                            mapping_version=mapping_version,
                            # Keeping the numbers is legitimate when only context or wording may change.
                            used_data=used_data[source.id] if "values" in per_source_modes[source.id] else None,
                        )
                    if on_result:
                        await on_result(result.model_copy(deep=True))
                    results[position] = result
            finally:
                if val_tasks:
                    for _, task in val_tasks.values():
                        task.cancel()
                    await asyncio.gather(
                        *(task for _, task in val_tasks.values()),
                        return_exceptions=True,
                    )
        ordered = [result for result in results if result is not None]
        count = len(committed_fallbacks) + len(clone_slots) + sum(result.candidate is not None for result in ordered)
        status: Literal["generated", "partial_generated", "failed"] = (
            "generated" if count == len(slots) else "partial_generated" if count else "failed"
        )
        return BatchResult(results=ordered, status=status)
