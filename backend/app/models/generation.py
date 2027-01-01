"""Contracts for the async Blueprint pipeline; legacy schemas remain compatible."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, model_validator

from app.models.question_type import (
    STATEMENT_LABELS,
    AnyAnswerKey,
    QuestionType,
    display_key,
    normalize_short_answer,
    question_type,
)
from app.models.schemas import GeneratedVariant
from app.models.solution_format import is_formula_in_explanation
from app.services.validator.base import CheckResult

AnswerKey = Literal["A", "B", "C", "D"]


class SolutionStep(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    explanation: str = Field(min_length=1, max_length=6000)
    latex: str | None = Field(default=None, max_length=4000)


class Solution(BaseModel):
    """Worked solution of any question type."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    steps: list[SolutionStep] = Field(min_length=1, max_length=20)
    final_answer: str = Field(min_length=1, max_length=4000)
    correct_key: AnyAnswerKey


class StepByStepSolution(Solution):
    __doc__ = None

    # Field order is generation order: Gemini writes JSON keys in schema order, so the
    # steps come first and the key is chosen only after the answer has been worked out.
    steps: list[SolutionStep] = Field(min_length=1, max_length=20)
    final_answer: str = Field(
        min_length=1, max_length=4000,
        description="Copy the selected option text exactly; do not return only its A/B/C/D label.",
    )
    correct_key: AnswerKey


class Candidate(BaseModel):
    """A question of any type; options and key determine which one."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question_text: str = Field(min_length=1, max_length=12000)
    options: list[Annotated[str, Field(min_length=1, max_length=4000)]] = Field(max_length=4)
    solution: StepByStepSolution | Solution
    correct_key: AnyAnswerKey

    @model_validator(mode="after")
    def _answer_fits_options(self) -> "Candidate":
        question_type(self.options, self.correct_key)
        return self

    @property
    def kind(self) -> QuestionType:
        return question_type(self.options, self.correct_key)


def _draft_first(schema: dict[str, Any]) -> None:
    """Gemini writes keys in schema order: the scratch field must come before the question."""
    properties = schema["properties"]
    schema["properties"] = {"draft": properties.pop("draft"), **properties}
    schema["required"] = ["draft", *(name for name in schema["required"] if name != "draft")]


def _draft_field() -> Any:
    # Without a place to think, the model corrected itself inside question_text (benchmark 2026-12-31).
    return Field(
        default="", exclude=True, repr=False,
        description=(
            "Scratch work in at most four short sentences, never shown to anyone: choose the data, check them against "
            "the Blueprint limits, solve quickly, change the data here if needed. All other fields hold final text only."
        ),
    )


class CandidatePayload(Candidate):
    """Only model-owned content is requested from Gemini."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, json_schema_extra=_draft_first)

    draft: str = _draft_field()

    question_text: str = Field(min_length=1, max_length=12000)
    options: list[Annotated[str, Field(min_length=1, max_length=4000)]] = Field(
        min_length=4, max_length=4,
        description="Four nonempty option strings in A, B, C, D order, without label prefixes. Natural language and LaTeX are allowed.",
    )
    solution: StepByStepSolution
    correct_key: AnswerKey = Field(description="A maps to options[0], B to options[1], C to options[2], D to options[3].")


class VersionCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version_index: int = Field(ge=1, le=4)
    candidate: CandidatePayload


class QuestionCandidates(BaseModel):
    model_config = ConfigDict(extra="forbid")
    variants: list[VersionCandidate] = Field(min_length=1, max_length=4)


def _omit_max_items(schema: dict[str, Any]) -> None:
    """Gemini rejects the batch schema when this nested limit is sent; Pydantic still applies it."""
    schema.pop("maxItems", None)


class TrueFalseStatement(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # The model solves first and then writes the claim both ways; code picks one. A model that is
    # told which value a statement must have bends its own solution to fit (benchmark 2026-12-22).
    steps: list[SolutionStep] = Field(
        min_length=1, max_length=5, description="One to four short steps.",
        json_schema_extra=_omit_max_items,
    )
    true_text: str = Field(
        min_length=1, max_length=4000,
        description="Correct statement with the result of the steps, without the a)/b)/c)/d) label.",
    )
    false_text: str = Field(
        min_length=1, max_length=4000,
        description="Same claim with a wrong result from a common mistake; must be false.",
    )
    why_false: str = Field(min_length=1, max_length=2000, description="One sentence: why false_text is false.")


class TrueFalseDraft(BaseModel):
    """Model output for a true/false question. Code picks the versions and builds the key."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, json_schema_extra=_draft_first)

    draft: str = _draft_field()
    question_text: str = Field(min_length=1, max_length=12000)
    statements: list[TrueFalseStatement] = Field(min_length=4, max_length=4)

    def to_candidate(self, key: str) -> Candidate:
        steps = []
        options = []
        for label, statement, truth in zip(STATEMENT_LABELS, self.statements, key, strict=True):
            first, *rest = statement.steps
            is_true = truth == "T"
            options.append(statement.true_text if is_true else statement.false_text)
            own = [
                SolutionStep(
                    explanation=f"Ý {label}) ({'Đúng' if is_true else 'Sai'}) {first.explanation}"[:6000],
                    latex=first.latex,
                ),
                *rest,
            ]
            if not is_true:
                last = own[-1]
                own[-1] = last.model_copy(update={"explanation": f"{last.explanation} {statement.why_false}"[:6000]})
            steps += own
        return Candidate(
            question_text=self.question_text, options=options,
            solution=Solution(steps=steps, final_answer=display_key(key), correct_key=key),
            correct_key=key,
        )


class ShortAnswerDraft(BaseModel):
    """Model output for a short-answer question."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, json_schema_extra=_draft_first)

    draft: str = _draft_field()
    question_text: str = Field(min_length=1, max_length=12000)
    steps: list[SolutionStep] = Field(min_length=1, max_length=20)
    exact_value: str = Field(
        min_length=1, max_length=400,
        description="Exact result before rounding, as raw LaTeX without $ and without a unit or 'x ='.",
    )
    answer: str = Field(
        min_length=1, max_length=20,
        description="Decimal answer written on the sheet, comma as decimal separator, at most four characters.",
    )

    def to_candidate(self) -> Candidate:
        key = normalize_short_answer(self.answer)
        if not key:
            raise ValueError("The answer does not fit the four-cell answer grid.")
        return Candidate(
            question_text=self.question_text, options=[],
            solution=Solution(
                steps=self.steps, final_answer=f"${self.exact_value.strip().strip('$').strip()}$", correct_key=key,
            ),
            correct_key=key,
        )


class VersionTrueFalse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version_index: int = Field(ge=1, le=4)
    candidate: TrueFalseDraft


class TrueFalseCandidates(BaseModel):
    model_config = ConfigDict(extra="forbid")
    variants: list[VersionTrueFalse] = Field(min_length=1, max_length=4)


class VersionShortAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version_index: int = Field(ge=1, le=4)
    candidate: ShortAnswerDraft


class ShortAnswerCandidates(BaseModel):
    model_config = ConfigDict(extra="forbid")
    variants: list[VersionShortAnswer] = Field(min_length=1, max_length=4)


def render_solution(solution: Solution) -> str:
    paragraphs = []
    for index, step in enumerate(solution.steps, 1):
        text = f"{index}. {step.explanation}"
        if step.latex and not is_formula_in_explanation(step.explanation, step.latex):
            text += f"\n\n   $${step.latex}$$"
        paragraphs.append(text)
    key = solution.correct_key
    if key in ("A", "B", "C", "D"):
        paragraphs.append(f"Đáp án {key}: {solution.final_answer}")
    elif set(key) <= {"T", "F"}:
        paragraphs.append(f"Đáp án: {solution.final_answer}")
    else:
        exact = solution.final_answer.replace("$", "").replace("{,}", ",").strip()
        paragraphs.append(f"Đáp số: {key}" + ("" if exact == key else f" (giá trị chính xác: {solution.final_answer})"))
    return "\n\n".join(paragraphs)


class ValidationReport(BaseModel):
    checks: list[CheckResult] = Field(default_factory=list)
    requires_teacher_review: bool = True

    @property
    def failures(self) -> list[CheckResult]:
        unknown = {"unknown", "unsupported", "inconclusive", "timeout"}
        return [check for check in self.checks if not check.passed and check.status not in unknown]

    @property
    def has_warning(self) -> bool:
        return any(not check.passed for check in self.checks)


class GeneratedQuestion(Candidate):
    variant_id: str
    source_question_id: str
    blueprint_fingerprint: str
    seed: int
    solution_md: str
    has_warning: bool
    requires_teacher_review: bool = True

    def to_legacy(self) -> GeneratedVariant:
        return GeneratedVariant(
            variant_id=self.variant_id,
            source_question_id=self.source_question_id,
            question_text=self.question_text,
            options=self.options,
            correct_answer=(
                self.options["ABCD".index(self.correct_key)] if self.kind == "single_choice" else self.correct_key
            ),
            solution_steps=self.solution_md,
            seed=self.seed,
        )


class QuestionResult(BaseModel):
    _exhausted_attempts: bool = PrivateAttr(default=False)

    version_index: int = Field(ge=1, le=4)
    source_question_id: str
    request_fingerprint: str
    candidate: GeneratedQuestion | None = None
    validation: ValidationReport | None = None
    error_code: str | None = None
    attempts: int = 0

    @property
    def exhausted_attempts(self) -> bool:
        return self._exhausted_attempts


class BatchResult(BaseModel):
    results: list[QuestionResult]
    status: Literal["generated", "partial_generated", "failed"]
