"""Question types, derived from the stored answer shape.

There is no question_type column: options and key already determine the type, so
older rows, fingerprints and snapshots keep their exact value. Migration 043
(`_question_answer_valid`) applies the same rules in SQL.

    single_choice  four options             key "A".."D"
    true_false     four statements a) to d) key of four T/F letters, e.g. "TTFT"
    short_answer   no options               number of at most four characters, "-1,5"
"""

import re
from collections.abc import Mapping, Sequence
from fractions import Fraction
from typing import Annotated, Any, Literal

from pydantic import AfterValidator

QuestionType = Literal["single_choice", "true_false", "short_answer"]
LABELS = "ABCD"
STATEMENT_LABELS = "abcd"
# Exam order: Part I, Part II, Part III.
PARTS: tuple[QuestionType, ...] = ("single_choice", "true_false", "short_answer")
PART_NUMERALS: dict[QuestionType, str] = {
    "single_choice": "I", "true_false": "II", "short_answer": "III",
}
# Room on the three-part answer sheet. The official mathematics exam uses 12/4/6.
PART_CAPACITY: dict[QuestionType, int] = {"single_choice": 24, "true_false": 8, "short_answer": 6}
MAX_QUESTIONS = sum(PART_CAPACITY.values())  # 38, also checked by migration 044
MAX_VERSIONS = 4
# One generation job writes every question of every version.
MAX_JOB_TARGETS = MAX_QUESTIONS * MAX_VERSIONS
# An exam with only single choice keeps the original two-column sheet.
MAX_SINGLE_CHOICE_ONLY = 20
# The official answer grid has four cells, including the minus sign and the comma.
SHORT_ANSWER_MAX_LENGTH = 4

_SHORT = re.compile(r"-?(?:0|[1-9][0-9]*)(?:,[0-9]+)?", re.ASCII)
_TRUE_FALSE = re.compile(r"[TF]{4}")
_TRUE_WORDS = {"đ", "đúng", "t", "true"}
_FALSE_WORDS = {"s", "sai", "f", "false"}


def is_short_answer(key: str) -> bool:
    return (
        len(key) <= SHORT_ANSWER_MAX_LENGTH
        and _SHORT.fullmatch(key) is not None
        and not (key.startswith("-") and short_answer_value(key) == 0)
    )


def short_answer_value(key: str) -> Fraction:
    """Numeric value of a key; "0,50" and "0,5" are the same answer."""
    if _SHORT.fullmatch(key) is None:
        raise ValueError("Not a short answer.")
    return Fraction(key.replace(",", "."))


def normalize_short_answer(text: str) -> str:
    """Accept the usual ways to type a number; return "" when it cannot be a key.

    Nothing is rounded: a value that does not fit the grid is the author's to fix.
    """
    value = text.strip().strip("$").strip()
    value = value.replace("{,}", ",").replace("−", "-").replace("–", "-")
    value = re.sub(r"\s+", "", value).rstrip(".")
    if value.count(".") == 1 and "," not in value:
        value = value.replace(".", ",")
    return value if is_short_answer(value) else ""


def normalize_truth(text: str) -> str:
    """One statement: "Đúng"/"Đ" -> "T", "Sai"/"S" -> "F", anything else ""."""
    word = text.strip().strip("*_.()[]$").strip().lower()
    return "T" if word in _TRUE_WORDS else "F" if word in _FALSE_WORDS else ""


def option_list(options: Any) -> list[str]:
    """Normalize stored options (labelled object or array) to display order."""
    if isinstance(options, Mapping):
        if not options:
            return []
        if set(options) != set(LABELS):
            raise ValueError("Options must be labelled A, B, C and D.")
        values = [options[label] for label in LABELS]
    elif isinstance(options, Sequence) and not isinstance(options, (str, bytes)):
        values = list(options)
    else:
        raise ValueError("Options must be an object or an array.")
    if len(values) not in (0, 4) or any(not isinstance(v, str) or not v.strip() for v in values):
        raise ValueError("Expected no options or four nonblank options.")
    return values


def option_map(options: Sequence[str]) -> dict[str, str]:
    return dict(zip(LABELS, options, strict=True)) if options else {}


def question_type(options: Any, key: Any) -> QuestionType:
    """Classify a stored question; raise ValueError when the answer does not fit."""
    values = option_list(options)
    if isinstance(key, str):
        if values and len(key) == 1 and key in LABELS:
            return "single_choice"
        if values and _TRUE_FALSE.fullmatch(key):
            return "true_false"
        if not values and is_short_answer(key):
            return "short_answer"
    raise ValueError("The answer key does not match the options.")


def is_valid_answer(options: Any, key: Any) -> bool:
    try:
        question_type(options, key)
    except ValueError:
        return False
    return True


def is_answer_key(key: Any) -> bool:
    """A valid key of any type, for places that have no options to check against."""
    return isinstance(key, str) and (
        (len(key) == 1 and key in LABELS) or _TRUE_FALSE.fullmatch(key) is not None or is_short_answer(key)
    )


def _check_key(key: str) -> str:
    if not is_answer_key(key):
        raise ValueError("Invalid answer key.")
    return key


# Any valid key. Use question_type() to check it against the options.
AnyAnswerKey = Annotated[str, AfterValidator(_check_key)]


def display_key(key: str) -> str:
    """Key as shown to a Vietnamese reader."""
    if _TRUE_FALSE.fullmatch(key):
        return ", ".join(
            f"{label}) {'Đúng' if value == 'T' else 'Sai'}"
            for label, value in zip(STATEMENT_LABELS, key, strict=True)
        )
    return key


def compact_key(key: str) -> str:
    """Key for a table cell: "Đ S Đ Đ" for statements a) to d)."""
    if _TRUE_FALSE.fullmatch(key):
        return " ".join("Đ" if value == "T" else "S" for value in key)
    return key


def part_numbers(types: Sequence[QuestionType]) -> list[int]:
    """Number questions from 1 inside each part, as the printed exam does."""
    counts: dict[QuestionType, int] = {}
    result = []
    for kind in types:
        counts[kind] = counts.get(kind, 0) + 1
        result.append(counts[kind])
    return result
