"""Bubble sheet for exams with multiple-choice, true/false and short-answer parts.

Same page, markers and orientation bar as ``omr_sheet`` (template v2), so the web
reader aligns both the same way. Exams with only multiple choice keep v2.

The parts follow the national answer sheet: Part II has a true and a false bubble
for each statement a) to d); Part III has four character columns, where the minus
sign exists only in the first and the comma only in the second and third.

Units are millimetres, origin top-left; a bubble's position is its centre. Any
change to a coordinate needs a new ``OMR_PARTS_TEMPLATE_VERSION`` and a new
``frontend/src/features/grading/omrTemplate.v3.json``
(``python -m app.services.exporter.omr_parts_sheet > ...``).
"""

import json
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from typing import Any

from app.models.question_type import PARTS, STATEMENT_LABELS, QuestionType
from app.services.exporter.omr_sheet import (
    CHOICES,
    EXAM_CODE_DIGITS,
    MARKER_MM,
    MARKERS,
    ORIENTATION_MARKER,
    PAGE_MM,
    STUDENT_ID_DIGITS,
    _at,
    _bubble,
    _escape,
    _label,
)

OMR_PARTS_TEMPLATE_VERSION = "ext03-omr-a4-v3"
PART_CAPACITY: dict[QuestionType, int] = {"single_choice": 24, "true_false": 8, "short_answer": 6}
# The reader looks for white paper out to 1.45 radii, so centres stay 2.45 radii apart.
BUBBLE_RADIUS_MM = 2.1

_DIGIT_TOP, _DIGIT_PITCH = 64.0, (6.5, 5.4)
_STUDENT_ID_LEFT, _EXAM_CODE_LEFT = 40.0, 124.0
_CHOICE_TOP, _CHOICE_ROW, _CHOICE_ROWS = 130.0, 5.6, 6
_CHOICE_LEFT, _CHOICE_COLUMN, _CHOICE_PITCH = 36.0, 42.0, 6.2
_TF_TOP, _TF_ROW, _TF_LEFT, _TF_BLOCK, _TF_PITCH = 180.0, 5.4, 33.0, 20.0, 6.0
_SHORT_TOP, _SHORT_ROW, _SHORT_LEFT, _SHORT_BLOCK, _SHORT_PITCH = 218.0, 5.25, 28.0, 27.4, 5.4
_SHORT_ROWS = ("-", ",", *"0123456789")


def part_counts(kinds: Sequence[QuestionType]) -> dict[QuestionType, int]:
    counts = Counter(kinds)
    return {kind: counts[kind] for kind in PARTS}


def fits_sheet(counts: Mapping[QuestionType, int]) -> bool:
    return sum(counts.values()) > 0 and all(
        0 <= counts[kind] <= PART_CAPACITY[kind] for kind in PARTS
    )


def _digits(left: float, digits: int) -> list[list[dict[str, Any]]]:
    dx, dy = _DIGIT_PITCH
    return [
        [
            {"value": str(d), "center_mm": [round(left + col * dx, 2), round(_DIGIT_TOP + d * dy, 2)]}
            for d in range(10)
        ]
        for col in range(digits)
    ]


def _choice_bubbles(index: int) -> dict[str, list[float]]:
    column, row = divmod(index, _CHOICE_ROWS)
    x0, y = _CHOICE_LEFT + column * _CHOICE_COLUMN, _CHOICE_TOP + row * _CHOICE_ROW
    return {c: [round(x0 + i * _CHOICE_PITCH, 2), round(y, 2)] for i, c in enumerate(CHOICES)}


def _true_false_rows(index: int) -> list[dict[str, Any]]:
    x0 = _TF_LEFT + index * _TF_BLOCK
    return [
        {
            "label": label,
            "bubbles": {
                "T": [x0, round(_TF_TOP + row * _TF_ROW, 2)],
                "F": [x0 + _TF_PITCH, round(_TF_TOP + row * _TF_ROW, 2)],
            },
        }
        for row, label in enumerate(STATEMENT_LABELS)
    ]


def _short_columns(index: int) -> list[list[dict[str, Any]]]:
    x0 = _SHORT_LEFT + index * _SHORT_BLOCK
    columns = []
    for column in range(4):
        columns.append([
            {
                "value": value,
                "center_mm": [round(x0 + column * _SHORT_PITCH, 2), round(_SHORT_TOP + row * _SHORT_ROW, 2)],
            }
            for row, value in enumerate(_SHORT_ROWS)
            if (value != "-" or column == 0) and (value != "," or column in (1, 2))
        ])
    return columns


def omr_parts_template(counts: Mapping[QuestionType, int]) -> dict[str, Any]:
    """Geometry of every bubble; ``question_no`` is the position in the whole exam."""
    if not fits_sheet(counts):
        raise ValueError("The exam does not fit the three-part sheet")
    answers: list[dict[str, Any]] = []
    builders: tuple[tuple[QuestionType, str, Callable[[int], Any]], ...] = (
        ("single_choice", "bubbles", _choice_bubbles),
        ("true_false", "rows", _true_false_rows),
        ("short_answer", "columns", _short_columns),
    )
    for kind, field, build in builders:
        for index in range(counts[kind]):
            answers.append({
                "question_no": len(answers) + 1, "type": kind, "number": index + 1,
                field: build(index),
            })
    return {
        "template_version": OMR_PARTS_TEMPLATE_VERSION,
        "units": "mm",
        "origin": "top_left",
        "page_mm": list(PAGE_MM),
        "markers": {
            "size_mm": MARKER_MM,
            "centers_mm": {name: list(center) for name, center in MARKERS.items()},
        },
        "orientation_marker": {
            "center_mm": list(ORIENTATION_MARKER["center_mm"]),
            "width_mm": ORIENTATION_MARKER["width_mm"],
            "height_mm": ORIENTATION_MARKER["height_mm"],
        },
        "bubble_radius_mm": BUBBLE_RADIUS_MM,
        "question_count": len(answers),
        "parts": {kind: counts[kind] for kind in PARTS},
        "student_id": {"digits": STUDENT_ID_DIGITS, "columns": _digits(_STUDENT_ID_LEFT, STUDENT_ID_DIGITS)},
        "exam_code": {"digits": EXAM_CODE_DIGITS, "columns": _digits(_EXAM_CODE_LEFT, EXAM_CODE_DIGITS)},
        "answers": answers,
    }


def answer_bubbles(answer: Mapping[str, Any]) -> list[tuple[str, tuple[float, float]]]:
    """Bubbles of one question as ``(mark, centre)``: "B", "a:T" or "2:7"."""
    if answer["type"] == "single_choice":
        return [(choice, tuple(center)) for choice, center in answer["bubbles"].items()]
    if answer["type"] == "true_false":
        return [
            (f"{row['label']}:{value}", tuple(center))
            for row in answer["rows"] for value, center in row["bubbles"].items()
        ]
    return [
        (f"{index}:{bubble['value']}", tuple(bubble["center_mm"]))
        for index, column in enumerate(answer["columns"]) for bubble in column
    ]


def _marks(answer: Mapping[str, Any], fill: str) -> set[str]:
    """Bubbles for a specimen answer written as a key: "B", "TF-T" or "-1,5"."""
    if answer["type"] == "single_choice":
        return set(fill)
    if answer["type"] == "true_false":
        return {f"{label}:{value}" for label, value in zip(STATEMENT_LABELS, fill, strict=False)}
    return {f"{index}:{char}" for index, char in enumerate(fill)}


def _bold(text: str) -> str:
    return f'#text(weight: "bold")[{text}]'


def render_omr_parts_document(
    *, title: str, counts: Mapping[QuestionType, int], fills: Mapping[str, Any] | None = None,
) -> str:
    """Standalone one-page Typst document. ``fills`` is only for specimens and tests."""
    template = omr_parts_template(counts)
    fills = fills or {}
    half = MARKER_MM / 2
    parts = [
        _at(x - half, y - half, f"rect(width: {MARKER_MM}mm, height: {MARKER_MM}mm, fill: black)")
        for x, y in MARKERS.values()
    ]
    bar = template["orientation_marker"]
    (ox, oy), ow, oh = bar["center_mm"], bar["width_mm"], bar["height_mm"]
    parts.append(_at(ox - ow / 2, oy - oh / 2, f"rect(width: {ow}mm, height: {oh}mm, fill: black)"))

    def bubble(x: float, y: float, inner: str, filled: bool) -> None:
        parts.append(_bubble(x, y, inner, filled, BUBBLE_RADIUS_MM))

    def heading(y: float, text: str) -> None:
        parts.append(_at(24, y, f"box(width: 160mm)[#text(size: 8.5pt)[{text}]]"))

    parts.append(_label(105, 20, _bold("PHIẾU TRẢ LỜI TRẮC NGHIỆM"), width=150, size="13pt", height=6))
    parts.append(_label(105, 27, _escape(title), width=150, size="10pt", height=7.5, clip=True))
    parts.append(_label(
        105, 33,
        '#text(style: "italic")[Dùng bút chì tô kín ô được chọn. Ghi và tô đủ số báo danh, mã đề. '
        "Không gấp, không làm bẩn phiếu.]",
        width=165, size="8.5pt",
    ))
    line = "line(length: 100%, stroke: 0.5pt + luma(150))"
    parts.append(_at(
        26, 39,
        f"box(width: 158mm)[#text(size: 10pt)[Họ và tên: #box(width: 1fr, {line}) "
        f"#h(4mm) Lớp: #box(width: 25mm, {line})]]",
    ))
    for field, label in (("student_id", "SỐ BÁO DANH"), ("exam_code", "MÃ ĐỀ")):
        columns = template[field]["columns"]
        middle = (columns[0][0]["center_mm"][0] + columns[-1][0]["center_mm"][0]) / 2
        parts.append(_label(middle, 49, _bold(label), width=60, size="9pt"))
        value = str(fills.get(field) or "")
        for index, column in enumerate(columns):
            parts.append(_at(
                column[0]["center_mm"][0] - 2.8, 52.5,
                "rect(width: 5.6mm, height: 6mm, stroke: 0.5pt + black)",
            ))
            for item in column:
                x, y = item["center_mm"]
                bubble(x, y, item["value"], value[index:index + 1] == item["value"])

    if counts["single_choice"]:
        heading(118.5, f"{_bold('PHẦN I.')} Mỗi câu tô một ô A, B, C hoặc D.")
    if counts["true_false"]:
        heading(166, f"{_bold('PHẦN II.')} Mỗi ý a), b), c), d) tô một ô: Đúng (Đ) hoặc Sai (S).")
    if counts["short_answer"]:
        heading(202, (
            f"{_bold('PHẦN III.')} Ghi đáp số vào ô rồi tô ký tự tương ứng, từ trái sang phải. "
            "Dấu âm chỉ ở cột 1, dấu phẩy ở cột 2 hoặc 3."
        ))
    answer_fills = fills.get("answers") or {}
    for answer in template["answers"]:
        number, marked = answer["number"], _marks(answer, str(answer_fills.get(answer["question_no"], "")))
        centers = dict(answer_bubbles(answer))
        if answer["type"] == "single_choice":
            x, y = centers["A"]
            parts.append(_label(x - 7, y, _bold(f"{number:02d}"), width=8, size="8.5pt"))
            if (number - 1) % _CHOICE_ROWS == 0:
                parts.extend(
                    _label(centers[c][0], _CHOICE_TOP - 5, _bold(c), width=6, size="8.5pt") for c in CHOICES
                )
        elif answer["type"] == "true_false":
            x, y = centers["a:T"]
            parts.append(_label(x + _TF_PITCH / 2, y - 9, _bold(f"Câu {number}"), width=18, size="8.5pt"))
            parts.append(_label(x, y - 5, _bold("Đ"), width=6, size="8.5pt"))
            parts.append(_label(x + _TF_PITCH, y - 5, _bold("S"), width=6, size="8.5pt"))
            for label in STATEMENT_LABELS:
                parts.append(_label(x - 5, centers[f"{label}:T"][1], f"{label})", width=6, size="8.5pt"))
        else:
            x = centers["0:-"][0]
            parts.append(_label(x + 1.5 * _SHORT_PITCH, 208, _bold(f"Câu {number}"), width=20, size="8.5pt"))
            for column in range(4):
                parts.append(_at(
                    x + column * _SHORT_PITCH - 2.6, 210,
                    "rect(width: 5.2mm, height: 5mm, stroke: 0.5pt + black)",
                ))
        for mark, (x, y) in centers.items():
            inner = {"T": "Đ", "F": "S"}.get(mark[-1], mark[-1]) if ":" in mark else mark
            bubble(x, y, _escape(inner), mark in marked)
    parts.append(_label(
        105, 285.5,
        f"Mẫu phiếu {OMR_PARTS_TEMPLATE_VERSION} · {' / '.join(str(counts[kind]) for kind in PARTS)} câu",
        width=120, size="7pt",
    ))
    string = title.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")
    body = "\n  ".join(parts)
    return (
        f'#set document(title: "{string}", author: "Isomorphic Exam Synthesizer")\n'
        '#set text(font: ("Liberation Serif", "Times New Roman", "DejaVu Serif"), lang: "vi")\n'
        f'#page(paper: "a4", margin: 0pt, header: none, footer: none)[\n  {body}\n]\n'
    )


if __name__ == "__main__":
    print(json.dumps(omr_parts_template(PART_CAPACITY), separators=(",", ":")), end="")
