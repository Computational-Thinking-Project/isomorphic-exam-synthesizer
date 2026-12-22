"""Grade recognized marks against the approved exam in printed order."""

from collections import Counter
from decimal import Decimal
from fractions import Fraction
from typing import Annotated, Any, ClassVar, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SerializerFunctionWrapHandler,
    model_serializer,
    model_validator,
)

from app.models.question_type import PARTS, QuestionType
from app.services.exporter.bundle_models import (
    ApprovedExportSnapshot,
    DisplayQuestion,
    DisplayVersion,
    is_valid_public_exam_code,
)
from app.services.exporter.omr_parts_sheet import (
    OMR_PARTS_TEMPLATE_VERSION,
    PART_CAPACITY,
    part_counts,
)
from app.services.exporter.omr_sheet import MAX_QUESTIONS, OMR_TEMPLATE_VERSION

MAX_PAGES = 100
MAX_ANSWERS = max(MAX_QUESTIONS, sum(PART_CAPACITY.values()))
# Points of the national exam: 0.25 per Part I question, 0.5 per Part III question,
# and for a Part II question by the number of correct statements.
CHOICE_POINTS = Decimal("0.25")
SHORT_POINTS = Decimal("0.5")
STATEMENT_POINTS = tuple(Decimal(value) for value in ("0", "0.1", "0.25", "0.5", "1"))
MAX_POINTS: dict[QuestionType, Decimal] = {
    "single_choice": CHOICE_POINTS, "true_false": STATEMENT_POINTS[4], "short_answer": SHORT_POINTS,
}
Choice = Literal["A", "B", "C", "D"]
MarkStatus = Literal["SINGLE_MARK", "BLANK", "MULTIPLE_MARKS", "AMBIGUOUS", "INVALID"]
IssueCode = Literal[
    "INVALID_STUDENT_ID", "DUPLICATE_STUDENT_ID", "UNKNOWN_EXAM_CODE",
    "INVALID_QUESTION_NUMBERS", "UNRESOLVED_MARK",
]


class GradingInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class RecognizedAnswer(GradingInput):
    """One question. ``choice`` is for Part I, ``statements`` for Part II, ``value`` for Part III.

    ``statements`` has one character for each of a) to d): T, F, ``-`` for no mark
    and ``*`` for both bubbles marked.
    """

    question_no: int = Field(ge=1, le=MAX_ANSWERS)
    status: MarkStatus
    choice: Choice | None = None
    statements: str | None = Field(default=None, pattern=r"^[TF*-]{4}$")
    value: str | None = Field(default=None, max_length=4, pattern=r"^-?[0-9]+(,[0-9]+)?$")

    @model_validator(mode="after")
    def validate_choice(self) -> "RecognizedAnswer":
        given = sum(item is not None for item in (self.choice, self.statements, self.value))
        if given != (self.status == "SINGLE_MARK"):
            raise ValueError("Only SINGLE_MARK requires one answer")
        return self


class RecognizedPage(GradingInput):
    page: int = Field(ge=1, le=MAX_PAGES)
    student_id: str | None = Field(default=None, max_length=32)
    exam_code: str | None = Field(default=None, max_length=32)
    answers: list[RecognizedAnswer] = Field(max_length=MAX_ANSWERS)


class GradingBatch(GradingInput):
    revision: str = Field(min_length=1, max_length=128)
    template_version: str = Field(min_length=1, max_length=64)
    pages: Annotated[list[RecognizedPage], Field(min_length=1, max_length=MAX_PAGES)]

    @model_validator(mode="after")
    def unique_pages(self) -> "GradingBatch":
        if len({page.page for page in self.pages}) != len(self.pages):
            raise ValueError("Page numbers must be unique")
        return self


class _MultiPartFields(BaseModel):
    """Leaves unset fields out, so a multiple-choice exam keeps its original response."""

    _optional: ClassVar[frozenset[str]] = frozenset()

    @model_serializer(mode="wrap")
    def omit_unset(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        data = handler(self)
        return {k: v for k, v in data.items() if v is not None or k not in self._optional}


class PartCounts(BaseModel):
    single_choice: int
    true_false: int
    short_answer: int


class GradingVersion(_MultiPartFields):
    _optional = frozenset({"parts"})

    code: str
    question_count: int
    # Only for an exam that has true/false or short-answer questions.
    parts: PartCounts | None = None


class GradingSession(BaseModel):
    title: str
    revision: str
    versions: list[GradingVersion]


class GradingIssue(BaseModel):
    code: IssueCode
    question_no: int | None = None


class PageResult(_MultiPartFields):
    _optional = frozenset({"part_scores", "score", "max_score"})

    page: int
    correct_count: int | None
    issues: list[GradingIssue]
    # Points of Parts I, II and III; only for a graded multi-part exam.
    part_scores: list[float] | None = None
    score: float | None = None
    max_score: float | None = None


class GradingResult(BaseModel):
    revision: str
    can_export: bool
    pages: list[PageResult]


def multi_part_counts(version: DisplayVersion) -> PartCounts | None:
    counts = part_counts([question.kind for question in version.questions])
    if not counts["true_false"] and not counts["short_answer"]:
        return None
    return PartCounts(**counts)


def _fits(answer: RecognizedAnswer, question: DisplayQuestion) -> bool:
    given = {
        "single_choice": answer.choice, "true_false": answer.statements, "short_answer": answer.value,
    }[question.kind]
    return answer.status != "SINGLE_MARK" or given is not None


def points(answer: RecognizedAnswer, question: DisplayQuestion) -> Decimal:
    """A blank or double mark scores nothing, for a statement as for a question."""
    if answer.status != "SINGLE_MARK":
        return Decimal(0)
    if question.kind == "true_false":
        pairs = zip(answer.statements or "", question.correct_key, strict=True)
        return STATEMENT_POINTS[sum(mark == key for mark, key in pairs)]
    if question.kind == "short_answer":
        # Compare numbers, so "0,50" earns the same as "0,5".
        given, key = (Fraction(v.replace(",", ".")) for v in (answer.value or "", question.correct_key))
        return SHORT_POINTS if given == key else Decimal(0)
    return CHOICE_POINTS if answer.choice == question.correct_key else Decimal(0)


def grade_pages(snapshot: ApprovedExportSnapshot, batch: GradingBatch) -> GradingResult:
    keys = {
        version.code: {question.question_no: question for question in version.questions}
        for version in snapshot.versions
        if is_valid_public_exam_code(version.code)
    }
    student_ids = Counter(page.student_id for page in batch.pages if page.student_id)
    results: list[PageResult] = []
    for page in batch.pages:
        issues: list[GradingIssue] = []
        student_id = page.student_id or ""
        if (
            not student_id.isascii()
            or not student_id.isdecimal()
            or (batch.template_version in {OMR_TEMPLATE_VERSION, OMR_PARTS_TEMPLATE_VERSION}
                and len(student_id) != 6)
        ):
            issues.append(GradingIssue(code="INVALID_STUDENT_ID"))
        if student_ids[student_id] > 1:
            issues.append(GradingIssue(code="DUPLICATE_STUDENT_ID"))

        exam_code = page.exam_code or ""
        key = keys.get(exam_code) if is_valid_public_exam_code(exam_code) else None
        answers = {answer.question_no: answer for answer in page.answers}
        if key is None:
            issues.append(GradingIssue(code="UNKNOWN_EXAM_CODE"))
        elif (
            answers.keys() != key.keys()
            or len(answers) != len(page.answers)
            or not all(_fits(answer, key[number]) for number, answer in answers.items())
        ):
            issues.append(GradingIssue(code="INVALID_QUESTION_NUMBERS"))
        issues.extend(
            GradingIssue(code="UNRESOLVED_MARK", question_no=answer.question_no)
            for answer in page.answers
            if answer.status in {"AMBIGUOUS", "INVALID"}
        )
        result = PageResult(page=page.page, correct_count=None, issues=issues)
        if not issues and key is not None:
            earned = {number: points(answer, key[number]) for number, answer in answers.items()}
            result.correct_count = sum(
                earned[number] == MAX_POINTS[question.kind] for number, question in key.items()
            )
            if any(question.kind != "single_choice" for question in key.values()):
                result.part_scores = [
                    float(sum(earned[n] for n, question in key.items() if question.kind == kind))
                    for kind in PARTS
                ]
                result.score = float(sum(earned.values()))
                result.max_score = float(sum(MAX_POINTS[q.kind] for q in key.values()))
        results.append(result)

    return GradingResult(
        revision=snapshot.revision,
        can_export=any(result.correct_count is not None for result in results),
        pages=results,
    )
