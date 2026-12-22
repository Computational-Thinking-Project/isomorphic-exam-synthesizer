"""EXT-03 print options: validated config, locked metadata and the PDF header layout.

Only PDF uses the configured layout; LaTeX and Markdown keep the MVP layout
(EXT v3.1 §EXT-03 ``formats``). Nothing here reads the database or HTTP input
directly: the route parses ``config`` with :func:`parse_export_config`, and the
snapshot reader supplies the metadata locked at Approve.
"""

import json
import re
from collections import Counter
from datetime import date
from typing import Any, Literal, Mapping, Sequence

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.models.question_type import QuestionType

_TYPST_MARKUP = re.compile(r"([\\#$*_\[\]<>@`~=+/-])")
_LONG_TOKEN = re.compile(r"\S{25,}")


def _soft_wrap_long_tokens(text: str, chunk: int = 24) -> str:
    """Insert zero-width spaces into unbroken runs > 24 chars so Typst grid cells wrap."""
    return _LONG_TOKEN.sub(
        lambda m: "\u200b".join(
            m.group(0)[i : i + chunk] for i in range(0, len(m.group(0)), chunk)
        ),
        text,
    )


def _plain(text: str) -> str:
    """Escape every Typst markup character, so metadata and titles print as literal text."""
    return _TYPST_MARKUP.sub(r"\\\1", _soft_wrap_long_tokens(text.replace("\n", " ")))


METADATA_FIELDS = (
    "school",
    "subject",
    "exam_type",
    "grade",
    "semester",
    "academic_year",
    "exam_date",
    "duration_minutes",
)
STUDENT_FIELDS = ("student_name", "student_id", "student_class")
VISIBLE_FIELDS = ("title", *METADATA_FIELDS, *STUDENT_FIELDS)
FORMATS = ("pdf", "tex", "md")
DOCUMENTS = ("exam", "answer_key", "solutions")
AnswerSheet = Literal["none", "written_boxes", "omr_bubbles"]

# Closest to the MVP PDF: printed title and the student box, no answer sheet.
DEFAULT_VISIBLE_FIELDS = ("title", *STUDENT_FIELDS)
DEFAULT_ANSWER_SHEET = "none"
DEFAULT_DOCUMENTS = DOCUMENTS


class ExportConfigError(ValueError):
    """Maps to the I-EXT-05 422 error codes proposed in EXT-03 §4."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class ExportConfig(BaseModel):
    """Normalized config: field and format order is canonical, so equal configs hash equal."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    visible_fields: tuple[str, ...]
    answer_sheet: AnswerSheet
    formats: tuple[str, ...] = Field(min_length=1)
    documents: tuple[str, ...] = Field(default=DEFAULT_DOCUMENTS, min_length=1)

    def canonical_json(self) -> str:
        return json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))

    @property
    def uses_pdf_template(self) -> bool:
        return (
            self.visible_fields != DEFAULT_VISIBLE_FIELDS
            or self.answer_sheet != DEFAULT_ANSWER_SHEET
            or self.documents != DEFAULT_DOCUMENTS
        )


def _ordered(values: Any, allowed: Sequence[str]) -> tuple[str, ...]:
    if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
        raise ExportConfigError("ERR_EXPORT_CONFIG_INVALID")
    chosen = set(values)
    if not chosen <= set(allowed):
        raise ExportConfigError("ERR_EXPORT_CONFIG_INVALID")
    return tuple(name for name in allowed if name in chosen)


def parse_export_config(raw: Any, *, omr_enabled: bool | None = None) -> ExportConfig:
    """Validate the request body ``config``; every missing key takes its default.

    Unknown keys/fields, duplicate-insensitive order and empty ``formats`` are
    normalized or rejected here so the identity key never depends on client order.
    """
    if not isinstance(raw, Mapping) or not set(raw) <= {
        "visible_fields",
        "answer_sheet",
        "formats",
        "documents",
    }:
        raise ExportConfigError("ERR_EXPORT_CONFIG_INVALID")
    visible = _ordered(raw.get("visible_fields", list(DEFAULT_VISIBLE_FIELDS)), VISIBLE_FIELDS)
    formats = _ordered(raw.get("formats", list(FORMATS)), FORMATS)
    documents = _ordered(raw.get("documents", list(DEFAULT_DOCUMENTS)), DOCUMENTS)
    sheet = raw.get("answer_sheet", DEFAULT_ANSWER_SHEET)
    try:
        config = ExportConfig(
            visible_fields=visible,
            answer_sheet=sheet,
            formats=formats,
            documents=documents,
        )
    except ValidationError as error:
        raise ExportConfigError("ERR_EXPORT_CONFIG_INVALID") from error
    if config.answer_sheet == "omr_bubbles":
        if omr_enabled is None:
            from app.core.config import settings

            omr_enabled = settings.EXT03_OMR_EXPORT_ENABLED
        if not omr_enabled:
            raise ExportConfigError("ERR_EXPORT_OMR_UNAVAILABLE")
    if "pdf" not in config.formats and config.uses_pdf_template:
        raise ExportConfigError("ERR_EXPORT_CONFIG_INVALID")
    return config


DEFAULT_EXPORT_CONFIG = parse_export_config({})


class ExamMetadata(BaseModel):
    """Eight nullable fields locked at Approve (EXT v3.1 §2); null is never printed.

    The reader accepts the domain EXT-04 stores (migration 030 ``_ext04_metadata``):
    text fields have no length cap and keep their exact locked value, since Approve
    already normalized them. This model never trims or shortens what was approved.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    school: str | None = None
    subject: str | None = None
    exam_type: str | None = None
    grade: int | None = Field(default=None, ge=1, le=12, strict=True)
    semester: Literal[1, 2] | None = None
    academic_year: str | None = None
    exam_date: date | None = None
    duration_minutes: int | None = Field(default=None, gt=0, strict=True)

    @field_validator("school", "subject", "exam_type", mode="after")
    @classmethod
    def blank_is_null(cls, value: str | None) -> str | None:
        # Blank text is never printed; any other value is kept as it was locked.
        return value if value is not None and value.strip() else None

    @field_validator("academic_year")
    @classmethod
    def consecutive_years(cls, value: str | None) -> str | None:
        if value is None:
            return None
        match = re.fullmatch(r"(\d{4})-(\d{4})", value)
        if not match or int(match[2]) != int(match[1]) + 1:
            raise ValueError("academic_year must be two consecutive years YYYY-YYYY")
        return value


_LINE = "#box(width: 1fr, line(length: 100%, stroke: 0.5pt + luma(180)))"
_STUDENT_LABELS = {
    "student_name": "Họ và tên thí sinh",
    "student_id": "Số báo danh",
    "student_class": "Lớp",
}
# Column weights offset the label lengths: the name gets about half the width for
# handwriting, and the blank lines after "Số báo danh" and "Lớp" come out equal.
_STUDENT_WIDTHS = {"student_name": "2.1fr", "student_id": "1.1fr", "student_class": "0.6fr"}
_SHEET_COLUMNS = 10


def _metadata_lines(
    title: str, metadata: ExamMetadata, visible: set[str]
) -> tuple[list[str], list[str]]:
    left: list[str] = []
    right: list[str] = []
    if "school" in visible and metadata.school:
        left.append(f'#text(weight: "bold")[{_plain(metadata.school.upper())}]')
    if "exam_type" in visible and metadata.exam_type:
        left.append(f'#text(weight: "bold")[{_plain(metadata.exam_type)}]')
    period = []
    if "semester" in visible and metadata.semester:
        period.append(f"Học kỳ {metadata.semester}")
    if "academic_year" in visible and metadata.academic_year:
        period.append(f"Năm học {metadata.academic_year.replace('-', ' - ')}")
    if period:
        left.append(_plain(" · ".join(period)))
    if "title" in visible:
        right.append(f'#text(weight: "bold")[{_plain(title)}]')
    subject = []
    if "subject" in visible and metadata.subject:
        subject.append(f"Môn: {metadata.subject}")
    if "grade" in visible and metadata.grade:
        subject.append(f"Lớp {metadata.grade}")
    if subject:
        right.append(_plain(" · ".join(subject)))
    if "exam_date" in visible and metadata.exam_date:
        right.append(_plain(f"Ngày thi: {metadata.exam_date:%d/%m/%Y}"))
    if "duration_minutes" in visible and metadata.duration_minutes:
        right.append(_plain(f"Thời gian làm bài: {metadata.duration_minutes} phút"))
    return left, right


def _part_boxes(kinds: Sequence[QuestionType]) -> str:
    """Answer boxes of a multi-part exam: one table per part, numbered from 1."""
    totals = Counter(kinds)
    parts: list[str] = []

    def table(title: str, hint: str, total: int, rows: Sequence[str], columns: int) -> None:
        cells: list[str] = []
        for start in range(1, total + 1, columns):
            numbers = range(start, start + columns)
            cells.append("table.cell(fill: luma(240))[*Câu*]" if rows[0] else "")
            for n in numbers:
                cells.append(
                    f"table.cell(fill: luma(240))[*{n}*]" if n <= total
                    else "table.cell(stroke: none)[]"
                )
            for row in rows:
                if row:
                    cells.append(f"table.cell(fill: luma(240))[*{row}*]")
                for n in numbers:
                    cells.append(
                        "table.cell(inset: (y: 8pt))[]" if n <= total
                        else "table.cell(stroke: none)[]"
                    )
        widths = (["1.3fr"] if rows[0] else []) + ["1fr"] * columns
        parts.append(
            f'#text(weight: "bold")[{title}] #text(size: 9pt, style: "italic")[{hint}]\n#v(2pt)\n'
            f"#table(columns: ({', '.join(widths)}), align: center + horizon, stroke: 0.5pt,\n  "
            + ", ".join(cell for cell in cells if cell)
            + "\n)\n#v(4pt)"
        )

    if total := totals["single_choice"]:
        table("Phần I", "(Ghi A, B, C hoặc D)", total, [""], _SHEET_COLUMNS)
    if total := totals["true_false"]:
        table("Phần II", "(Mỗi ý ghi Đ hoặc S)", total, ["a)", "b)", "c)", "d)"], min(total, 8))
    if total := totals["short_answer"]:
        table("Phần III", "(Ghi đáp số, tối đa 4 ký tự)", total, [""], min(total, 6))
    return (
        '#align(center)[#text(weight: "bold")[PHIẾU TRẢ LỜI]]\n#v(3pt)\n'
        + "\n".join(parts)
        + "\n#v(4pt)"
    )


def _written_boxes(question_count: int) -> str:
    """Answer grid across the full width: tiers of ten, a numbered row above an empty row.

    The candidate writes one capital letter A–D in the box under each number, read
    left to right (tier 1: 01–10, tier 2: 11–20). Cells past the last question in the
    final tier are left without borders, so the grid keeps the same box size.
    """
    tiers = -(-question_count // _SHEET_COLUMNS)
    rows: list[str] = []
    for tier in range(tiers):
        numbers = range(tier * _SHEET_COLUMNS + 1, (tier + 1) * _SHEET_COLUMNS + 1)
        rows.append(", ".join(
            f"table.cell(fill: luma(240))[*{n:02d}*]" if n <= question_count
            else "table.cell(stroke: none)[]"
            for n in numbers
        ))
        rows.append(", ".join(
            "table.cell(inset: (y: 9.5pt))[]" if n <= question_count
            else "table.cell(stroke: none)[]"
            for n in numbers
        ))
    return (
        "#align(center)[\n"
        '  #text(weight: "bold")[PHIẾU TRẢ LỜI] '
        '#text(size: 9pt, style: "italic")[(Ghi chữ cái in hoa A, B, C hoặc D vào ô trả lời)]\n'
        "]\n#v(3pt)\n"
        f"#table(columns: ({', '.join(['1fr'] * _SHEET_COLUMNS)}), "
        "align: center + horizon, stroke: 0.5pt,\n  "
        + ",\n  ".join(rows)
        + "\n)\n#v(8pt)"
    )


def render_exam_header(
    *,
    title: str,
    version_code: str,
    question_count: int,
    metadata: ExamMetadata,
    config: ExportConfig,
    kinds: Sequence[QuestionType] = (),
) -> str:
    """Typst header for a configured exam: metadata, code/count, student box, answer sheet."""
    visible = set(config.visible_fields)
    left, right = _metadata_lines(title, metadata, visible)
    code_line = (
        f'#text(weight: "bold", size: 12pt)[MÃ ĐỀ THI: {_plain(version_code)}]'
        f" · Số câu: {question_count}"
    )
    right.append(code_line)
    newline = " \\\n    "
    left_cell, right_cell = newline.join(left), newline.join(right)
    parts: list[str] = []
    if left:
        parts.append(
            "#grid(columns: (1.2fr, 1fr), gutter: 10pt, align: (center, center),\n"
            f"  [\n    {left_cell}\n  ],\n  [\n    {right_cell}\n  ]\n)"
        )
    else:
        parts.append(f"#align(center)[\n    {right_cell}\n]")
    parts.append("#v(6pt)\n#line(length: 100%, stroke: 1pt)\n#v(4pt)")
    students = [name for name in STUDENT_FIELDS if name in visible]
    if students:
        cells = ", ".join(f"[{_STUDENT_LABELS[name]}: {_LINE}]" for name in students)
        parts.append(
            "#block(width: 100%, stroke: 0.5pt + luma(150), inset: 8pt, radius: 3pt)[\n"
            f"  #grid(columns: ({', '.join(_STUDENT_WIDTHS[name] for name in students)}), "
            f"gutter: 12pt, {cells})\n"
            "]\n#v(8pt)"
        )
    if config.answer_sheet == "written_boxes":
        multi_part = any(kind != "single_choice" for kind in kinds)
        parts.append(_part_boxes(kinds) if multi_part else _written_boxes(question_count))
    elif config.answer_sheet == "omr_bubbles":
        parts.append(
            '#align(center)[#text(style: "italic")[Thí sinh tô đáp án vào '
            "phiếu trả lời trắc nghiệm phát kèm đề.]]\n#v(6pt)"
        )
    return "\n".join(parts) + "\n#v(6pt)\n"
