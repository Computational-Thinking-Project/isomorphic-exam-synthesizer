"""EXT-03 I-EXT-04: the bubble answer sheet and its geometry for web grading (#123).

The group grades on the web: the browser renders each scanned page, finds the four
corner markers and the orientation bar, and reads the bubbles, then posts the marks to the grading API
(``docs/api/exam-grading.md``). This module owns the sheet. One set of numbers
(:func:`omr_template`) drives both the printed Typst page and the JSON template
the reader uses, so the two cannot drift apart.

Units are millimetres on an A4 page, origin top-left, y downwards. A bubble's
position is its centre. The template is versioned: any change to a coordinate
needs a new ``OMR_TEMPLATE_VERSION``.

The sheet is its own document (:func:`render_omr_document`), never a page of an
exam PDF: every exam code with the same question count shares one sheet, because
the candidate fills in the exam code.

``omr_bubbles`` stays closed in :func:`print_layout.parse_export_config` until a
printed, filled and scanned sheet is recorded under I-EXT-04.
"""

import re
from typing import Any, Iterable, Mapping

_OMR_DIGITS = re.compile(r"[0-9]{3}")

OMR_TEMPLATE_VERSION = "ext03-omr-a4-v2"
PAGE_MM = (210.0, 297.0)
MARKER_MM = 8.0
MARKERS = {
    "top_left": (14.0, 14.0),
    "top_right": (196.0, 14.0),
    "bottom_left": (14.0, 283.0),
    "bottom_right": (196.0, 283.0),
}
# The four square markers are symmetric, so on their own a sheet scanned upside down
# looks the same. One solid bar under the top-right marker (6 mm gap) fixes the
# orientation: the reader accepts the rotation that puts it there and nowhere else.
ORIENTATION_MARKER: dict[str, Any] = {"center_mm": (196.0, 30.0), "width_mm": 8.0, "height_mm": 12.0}
BUBBLE_RADIUS_MM = 2.4
STUDENT_ID_DIGITS = 6
EXAM_CODE_DIGITS = 3
MAX_QUESTIONS = 20
CHOICES = ("A", "B", "C", "D")

_DIGIT_PITCH = (7.0, 6.5)  # column, row
_DIGIT_TOP = 76.0
_STUDENT_ID_LEFT = 32.0
_EXAM_CODE_LEFT = 104.0
_ANSWER_TOP = 160.0
_ANSWER_ROW = 9.0
_CHOICE_PITCH = 8.0
_ANSWER_COLUMNS = (46.0, 136.0)  # x of choice A in column 1 (q 1-10) and 2 (q 11-20)


def omr_code_mapping(codes: Iterable[str]) -> dict[str, str]:
    """Assign bubble codes within one round, preserving every numeric public code."""
    ordered = sorted(codes)
    mapping = {code: code for code in ordered if _OMR_DIGITS.fullmatch(code)}
    available = (f"{number:03d}" for number in range(1000) if f"{number:03d}" not in mapping)
    for code in ordered:
        if code not in mapping:
            mapping[code] = next(available)
    return mapping


def _digit_grid(left: float, digits: int) -> list[list[dict[str, Any]]]:
    dx, dy = _DIGIT_PITCH
    return [
        [{"value": str(d), "center_mm": [left + col * dx, _DIGIT_TOP + d * dy]} for d in range(10)]
        for col in range(digits)
    ]


def omr_template(question_count: int) -> dict[str, Any]:
    """Geometry the web reader uses to locate every bubble on a scanned sheet."""
    if type(question_count) is not int or not 1 <= question_count <= MAX_QUESTIONS:
        raise ValueError(f"question_count must be 1-{MAX_QUESTIONS}")
    answers = []
    for number in range(1, question_count + 1):
        column, row = divmod(number - 1, 10)
        y = _ANSWER_TOP + row * _ANSWER_ROW
        x0 = _ANSWER_COLUMNS[column]
        answers.append(
            {
                "question_no": number,
                "bubbles": {
                    choice: [x0 + i * _CHOICE_PITCH, y] for i, choice in enumerate(CHOICES)
                },
            }
        )
    return {
        "template_version": OMR_TEMPLATE_VERSION,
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
        "question_count": question_count,
        # Each digit field is a list of columns, read left to right; each column
        # holds the bubbles 0-9 from top to bottom. One bubble per column.
        "student_id": {
            "digits": STUDENT_ID_DIGITS,
            "columns": _digit_grid(_STUDENT_ID_LEFT, STUDENT_ID_DIGITS),
        },
        "exam_code": {
            "digits": EXAM_CODE_DIGITS,
            "columns": _digit_grid(_EXAM_CODE_LEFT, EXAM_CODE_DIGITS),
        },
        "answers": answers,
    }


def _escape(text: str) -> str:
    return "".join(f"\\{c}" if c in '\\#$*_[]<>@`~=+/-"' else c for c in text.replace("\n", " "))


def _at(x: float, y: float, body: str) -> str:
    return f"#place(top + left, dx: {x:.2f}mm, dy: {y:.2f}mm, {body})"


def _label(x: float, y: float, text: str, *, width: float = 10.0, size: str = "8pt") -> str:
    """Text centred on (x, y)."""
    return _at(
        x - width / 2,
        y - 1.8,
        f"box(width: {width}mm, height: 3.6mm, align(center + horizon, text(size: {size})[{text}]))",
    )


def _bubble(x: float, y: float, inner: str, filled: bool) -> str:
    r = BUBBLE_RADIUS_MM
    fill = "black" if filled else "white"
    mark = (
        "" if filled else f"[#align(center + horizon, text(size: 5.5pt, fill: luma(150))[{inner}])]"
    )
    return _at(
        x - r,
        y - r,
        f"circle(radius: {r}mm, stroke: 0.4pt + black, fill: {fill}, inset: 0pt){mark}",
    )


def _filled(fills: Mapping[str, Any] | None, key: str) -> Any:
    return (fills or {}).get(key)


def render_omr_sheet(
    *,
    title: str,
    question_count: int,
    fills: Mapping[str, Any] | None = None,
    code_mapping: Mapping[str, str] | None = None,
) -> str:
    """One A4 page of Typst: markers, student ID, exam code and answer bubbles.

    ``fills`` is only for specimens and tests: ``{"student_id": "001001",
    "exam_code": "102", "answers": {1: "B", 3: "AD"}}`` prints those bubbles filled.
    """
    template = omr_template(question_count)
    parts: list[str] = []
    half = MARKER_MM / 2
    for x, y in MARKERS.values():
        parts.append(
            _at(
                x - half,
                y - half,
                f"rect(width: {MARKER_MM}mm, height: {MARKER_MM}mm, fill: black)",
            )
        )
    orientation = template["orientation_marker"]
    (ox, oy), ow, oh = orientation["center_mm"], orientation["width_mm"], orientation["height_mm"]
    parts.append(_at(ox - ow / 2, oy - oh / 2, f"rect(width: {ow}mm, height: {oh}mm, fill: black)"))

    parts.append(
        _label(
            105,
            24,
            '#text(weight: "bold", size: 14pt)[PHIẾU TRẢ LỜI TRẮC NGHIỆM]',
            width=150,
            size="14pt",
        )
    )
    parts.append(_label(105, 31, _escape(title), width=150, size="10pt"))
    parts.append(
        _label(
            105,
            37,
            '#text(style: "italic")[Dùng bút chì tô kín một ô cho mỗi câu. '
            "Ghi và tô đủ số báo danh, mã đề. Không gấp, không làm bẩn phiếu.]",
            width=170,
            size="8.5pt",
        )
    )
    line = "#box(width: 1fr, line(length: 100%, stroke: 0.5pt + luma(150)))"
    parts.append(
        _at(
            26,
            44,
            f"box(width: 158mm)[#text(size: 10pt)[Họ và tên: {line} #h(4mm) Lớp: #box(width: 25mm, line(length: 100%, stroke: 0.5pt + luma(150)))]]",
        )
    )

    def digit_field(field: str, label: str, digits: int) -> None:
        columns = template[field]["columns"]
        left = columns[0][0]["center_mm"][0]
        right = columns[-1][0]["center_mm"][0]
        parts.append(
            _label((left + right) / 2, 56, f'#text(weight: "bold")[{label}]', width=60, size="9pt")
        )
        value = str(_filled(fills, field) or "")
        for index, column in enumerate(columns):
            x = column[0]["center_mm"][0]
            parts.append(_at(x - 3, 61, "rect(width: 6mm, height: 7mm, stroke: 0.5pt + black)"))
            for bubble in column:
                bx, by = bubble["center_mm"]
                chosen = index < len(value) and value[index] == bubble["value"]
                parts.append(_bubble(bx, by, bubble["value"], chosen))

    digit_field("student_id", "SỐ BÁO DANH", STUDENT_ID_DIGITS)
    aliases = [(code, digits) for code, digits in (code_mapping or {}).items() if code != digits]
    digit_field("exam_code", "MÃ TÔ" if aliases else "MÃ ĐỀ", EXAM_CODE_DIGITS)
    if aliases:
        parts.append(_label(158, 57, "Mã đề → Mã tô", width=64, size="9pt"))
        parts.append(_label(158, 64, "Mã khác: tô theo mã in trên đề", width=64, size="8pt"))
        for index, (code, digits) in enumerate(aliases):
            parts.append(_label(158, 74 + 7 * index, _escape(f"{code} → {digits}"), width=64, size="8pt"))

    answer_fills = _filled(fills, "answers") or {}
    for column_index, x0 in enumerate(_ANSWER_COLUMNS):
        if column_index * 10 >= question_count:
            break
        for i, choice in enumerate(CHOICES):
            parts.append(
                _label(
                    x0 + i * _CHOICE_PITCH,
                    _ANSWER_TOP - 7,
                    f'#text(weight: "bold")[{choice}]',
                    width=6,
                    size="9pt",
                )
            )
    for answer in template["answers"]:
        number = answer["question_no"]
        marked = str(answer_fills.get(number, ""))
        first_x, y = answer["bubbles"]["A"]
        parts.append(
            _label(first_x - 9, y, f'#text(weight: "bold")[{number:02d}]', width=8, size="9pt")
        )
        for choice, (x, y) in answer["bubbles"].items():
            parts.append(_bubble(x, y, choice, choice in marked))

    parts.append(
        _label(
            105,
            268,
            f"Mẫu phiếu {OMR_TEMPLATE_VERSION} · {question_count} câu",
            width=120,
            size="7pt",
        )
    )
    body = "\n  ".join(parts)
    return f'#page(paper: "a4", margin: 0pt, header: none, footer: none)[\n  {body}\n]\n'


def render_omr_document(
    *,
    title: str,
    question_count: int,
    fills: Mapping[str, Any] | None = None,
    code_mapping: Mapping[str, str] | None = None,
) -> str:
    """Standalone Typst document of exactly one sheet, shared by every exam code."""
    string = title.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")
    return (
        f'#set document(title: "{string}", author: "Isomorphic Exam Synthesizer")\n'
        '#set text(font: ("Liberation Serif", "Times New Roman", "DejaVu Serif"), lang: "vi")\n'
        + render_omr_sheet(title=title, question_count=question_count, fills=fills, code_mapping=code_mapping)
    )


def iter_bubbles(template: Mapping[str, Any]) -> Iterable[tuple[str, tuple[float, float]]]:
    """Every bubble as ``(key, centre)``; keys like ``student_id:2:7``, ``answer:5:C``."""
    for field in ("student_id", "exam_code"):
        for index, column in enumerate(template[field]["columns"]):
            for bubble in column:
                yield f"{field}:{index}:{bubble['value']}", tuple(bubble["center_mm"])
    for answer in template["answers"]:
        for choice, center in answer["bubbles"].items():
            yield f"answer:{answer['question_no']}:{choice}", tuple(center)
