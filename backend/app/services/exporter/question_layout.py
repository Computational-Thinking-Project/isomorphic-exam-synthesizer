"""Printed position of each question: part heading, number and labels.

An exam with only multiple choice keeps one sequence, "Câu 1" to "Câu n". When it
has other question types it is printed like the national exam: every part has a
heading and numbers its questions from 1.
"""

from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.models.question_type import PART_NUMERALS, QuestionType, part_numbers, question_type

_HEADINGS: dict[QuestionType, str] = {
    "single_choice": (
        "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn. {range} "
        "Mỗi câu hỏi thí sinh chỉ chọn một phương án."
    ),
    "true_false": (
        "PHẦN II. Câu trắc nghiệm đúng sai. {range} "
        "Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai."
    ),
    "short_answer": "PHẦN III. Câu trắc nghiệm trả lời ngắn. {range}",
}
_OPTION_LABELS: dict[QuestionType, tuple[str, ...]] = {
    "single_choice": ("A.", "B.", "C.", "D."),
    "true_false": ("a)", "b)", "c)", "d)"),
    "short_answer": (),
}


@dataclass(frozen=True)
class QuestionSlot:
    kind: QuestionType
    number: int
    # Set on the first question of each part of a multi-part exam.
    heading: str | None
    multi_part: bool

    @property
    def label(self) -> str:
        if self.multi_part:
            return f"Phần {PART_NUMERALS[self.kind]}, câu {self.number}"
        return f"Câu {self.number}"

    @property
    def short_label(self) -> int | str:
        return f"{PART_NUMERALS[self.kind]}.{self.number}" if self.multi_part else self.number

    @property
    def table_label(self) -> str:
        return str(self.short_label) if self.multi_part else f"Câu {self.number}"

    @property
    def option_labels(self) -> tuple[str, ...]:
        return _OPTION_LABELS[self.kind]


def _get(question: Any, name: str) -> Any:
    return question.get(name) if isinstance(question, Mapping) else getattr(question, name, None)


def question_options(question: Any) -> list[str]:
    for name in ("options", "canonical_options"):
        value = _get(question, name)
        if value is not None:
            return list(value)
    return ["", "", "", ""]


def question_key(question: Any) -> str:
    for name in ("display_correct_key", "correct_key", "canonical_correct_key"):
        if value := _get(question, name):
            return str(value)
    return "A"


def _kind(question: Any) -> QuestionType:
    try:
        return question_type(question_options(question), question_key(question))
    except ValueError:
        return "single_choice"  # Unvalidated legacy callers print as they always did.


def layout_questions(questions: Sequence[Any]) -> list[QuestionSlot]:
    kinds = [_kind(question) for question in questions]
    if all(kind == "single_choice" for kind in kinds):
        return [
            QuestionSlot(
                "single_choice",
                next(
                    (n for name in ("display_no", "question_no", "display_order")
                     if (n := _get(question, name))),
                    index,
                ),
                None,
                False,
            )
            for index, question in enumerate(questions, 1)
        ]
    totals = Counter(kinds)
    slots = []
    for kind, number in zip(kinds, part_numbers(kinds), strict=True):
        total = totals[kind]
        span = (
            f"Thí sinh trả lời từ câu 1 đến câu {total}." if total > 1 else "Thí sinh trả lời câu 1."
        )
        heading = _HEADINGS[kind].format(range=span) if number == 1 else None
        slots.append(QuestionSlot(kind, number, heading, True))
    return slots
