"""Grade recognized marks against the approved exam in printed order."""

from collections import Counter
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.services.exporter.bundle_models import ApprovedExportSnapshot, is_valid_public_exam_code
from app.services.exporter.omr_sheet import MAX_QUESTIONS, OMR_TEMPLATE_VERSION

MAX_PAGES = 100
Choice = Literal["A", "B", "C", "D"]
MarkStatus = Literal["SINGLE_MARK", "BLANK", "MULTIPLE_MARKS", "AMBIGUOUS", "INVALID"]
IssueCode = Literal[
    "INVALID_STUDENT_ID", "DUPLICATE_STUDENT_ID", "UNKNOWN_EXAM_CODE",
    "INVALID_QUESTION_NUMBERS", "UNRESOLVED_MARK",
]


class GradingInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class RecognizedAnswer(GradingInput):
    question_no: int = Field(ge=1, le=MAX_QUESTIONS)
    status: MarkStatus
    choice: Choice | None = None

    @model_validator(mode="after")
    def validate_choice(self) -> "RecognizedAnswer":
        if (self.status == "SINGLE_MARK") != (self.choice is not None):
            raise ValueError("Only SINGLE_MARK requires a choice")
        return self


class RecognizedPage(GradingInput):
    page: int = Field(ge=1, le=MAX_PAGES)
    student_id: str | None = Field(default=None, max_length=32)
    exam_code: str | None = Field(default=None, max_length=32)
    answers: list[RecognizedAnswer] = Field(max_length=MAX_QUESTIONS)


class GradingBatch(GradingInput):
    revision: str = Field(min_length=1, max_length=128)
    template_version: str = Field(min_length=1, max_length=64)
    pages: Annotated[list[RecognizedPage], Field(min_length=1, max_length=MAX_PAGES)]

    @model_validator(mode="after")
    def unique_pages(self) -> "GradingBatch":
        if len({page.page for page in self.pages}) != len(self.pages):
            raise ValueError("Page numbers must be unique")
        return self


class GradingVersion(BaseModel):
    code: str
    question_count: int


class GradingSession(BaseModel):
    title: str
    revision: str
    versions: list[GradingVersion]


class GradingIssue(BaseModel):
    code: IssueCode
    question_no: int | None = None


class PageResult(BaseModel):
    page: int
    correct_count: int | None
    issues: list[GradingIssue]


class GradingResult(BaseModel):
    revision: str
    can_export: bool
    pages: list[PageResult]


def grade_pages(snapshot: ApprovedExportSnapshot, batch: GradingBatch) -> GradingResult:
    keys = {
        version.code: {question.question_no: question.correct_key for question in version.questions}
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
            or (batch.template_version == OMR_TEMPLATE_VERSION and len(student_id) != 6)
        ):
            issues.append(GradingIssue(code="INVALID_STUDENT_ID"))
        if student_ids[student_id] > 1:
            issues.append(GradingIssue(code="DUPLICATE_STUDENT_ID"))

        exam_code = page.exam_code or ""
        key = keys.get(exam_code) if is_valid_public_exam_code(exam_code) else None
        answers = {answer.question_no: answer for answer in page.answers}
        if key is None:
            issues.append(GradingIssue(code="UNKNOWN_EXAM_CODE"))
        elif answers.keys() != key.keys() or len(answers) != len(page.answers):
            issues.append(GradingIssue(code="INVALID_QUESTION_NUMBERS"))
        issues.extend(
            GradingIssue(code="UNRESOLVED_MARK", question_no=answer.question_no)
            for answer in page.answers
            if answer.status in {"AMBIGUOUS", "INVALID"}
        )
        correct_count = None
        if not issues and key is not None:
            correct_count = sum(
                answer.status == "SINGLE_MARK" and answer.choice == key[number]
                for number, answer in answers.items()
            )
        results.append(PageResult(page=page.page, correct_count=correct_count, issues=issues))

    return GradingResult(
        revision=snapshot.revision,
        can_export=any(result.correct_count is not None for result in results),
        pages=results,
    )
