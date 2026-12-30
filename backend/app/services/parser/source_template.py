"""Blank source files with the number of questions a teacher chose for each part.

Answers stay empty on purpose: the parser then points at every question that was not
filled in, instead of accepting placeholder text as an exam.
"""

from collections.abc import Mapping
from io import BytesIO
from typing import Literal

from docx import Document

from app.models.question_type import PART_NUMERALS, PARTS, QuestionType

TemplateFormat = Literal["docx", "tex", "md"]
PART_TITLES: dict[QuestionType, str] = {
    "single_choice": "Câu trắc nghiệm nhiều phương án lựa chọn",
    "true_false": "Câu trắc nghiệm đúng sai",
    "short_answer": "Câu trắc nghiệm trả lời ngắn",
}
GUIDE = (
    "HƯỚNG DẪN (giữ hoặc xóa đoạn này đều được, hệ thống bỏ qua)",
    "- Thay phần chữ mẫu của từng câu bằng nội dung thật và điền mọi đáp án ở cuối đề.",
    "- Phần I ghi A, B, C hoặc D. Phần II ghi Đúng hoặc Sai sau mỗi ý.",
    "- Phần III ghi đáp số tối đa 4 ký tự, tính cả dấu âm và dấu phẩy, ví dụ -1,5.",
    "- Công thức toán đặt giữa hai dấu đô la, ví dụ $x^2 + 1$. Chưa hỗ trợ hình vẽ.",
)
_ROWS: dict[QuestionType, tuple[tuple[str, str], ...]] = {
    "single_choice": tuple((f"{label}.", f"Phương án {label}") for label in "ABCD"),
    "true_false": tuple((f"{label})", f"Mệnh đề {label}") for label in "abcd"),
    "short_answer": (),
}
_BLANK_ANSWER: dict[QuestionType, str] = {
    "single_choice": "", "true_false": "a) b) c) d)", "short_answer": "",
}


def render_source_template(counts: Mapping[QuestionType, int], fmt: TemplateFormat) -> bytes:
    parts = [(kind, counts[kind]) for kind in PARTS if counts[kind]]
    if fmt == "docx":
        return _docx(parts)
    return (_latex(parts) if fmt == "tex" else _markdown(parts)).encode("utf-8")


def _markdown(parts: list[tuple[QuestionType, int]]) -> str:
    out = ["# Đề mẫu Exam Mirror", "", *(f"> {line}" for line in GUIDE)]
    for kind, count in parts:
        out += ["", f"## PHẦN {PART_NUMERALS[kind]}. {PART_TITLES[kind]}"]
        for number in range(1, count + 1):
            out += ["", f"Câu {number}: Nội dung câu hỏi", *(" ".join(row) for row in _ROWS[kind])]
    out += ["", "## Đáp án"]
    for kind, count in parts:
        out += ["", f"PHẦN {PART_NUMERALS[kind]}"]
        out += [f"{number}. {_BLANK_ANSWER[kind]}".rstrip() for number in range(1, count + 1)]
    return "\n".join(out) + "\n"


def _latex(parts: list[tuple[QuestionType, int]]) -> str:
    out = [
        "% Đề mẫu Exam Mirror", r"\documentclass[12pt]{article}", r"\usepackage[utf8]{vietnam}",
        r"\usepackage{amsmath}", r"\begin{document}", *(f"% {line}" for line in GUIDE),
    ]
    for kind, count in parts:
        out += ["", rf"\section*{{PHẦN {PART_NUMERALS[kind]}. {PART_TITLES[kind]}}}"]
        for number in range(1, count + 1):
            out += ["", rf"\textbf{{Câu {number}:}} Nội dung câu hỏi"]
            if rows := _ROWS[kind]:
                out += [r"\begin{enumerate}", *(rf"  \item[{label}] {text}" for label, text in rows),
                        r"\end{enumerate}"]
    out += ["", r"\section*{Đáp án}"]
    for kind, count in parts:
        out += ["", rf"\textbf{{PHẦN {PART_NUMERALS[kind]}}}"]
        for number in range(1, count + 1):
            out += ["", f"{number}. {_BLANK_ANSWER[kind]}".rstrip()]
    return "\n".join([*out, "", r"\end{document}"]) + "\n"


def _docx(parts: list[tuple[QuestionType, int]]) -> bytes:
    document = Document()

    def line(text: str, bold: bool = False) -> None:
        document.add_paragraph().add_run(text).bold = bold

    line("Đề mẫu Exam Mirror", True)
    for text in GUIDE:
        line(text)
    for kind, count in parts:
        line(f"PHẦN {PART_NUMERALS[kind]}. {PART_TITLES[kind]}", True)
        for number in range(1, count + 1):
            paragraph = document.add_paragraph()
            paragraph.add_run(f"Câu {number}: ").bold = True
            paragraph.add_run("Nội dung câu hỏi")
            for row in _ROWS[kind]:
                line(" ".join(row))
    line("Đáp án", True)
    for kind, count in parts:
        line(f"PHẦN {PART_NUMERALS[kind]}", True)
        for number in range(1, count + 1):
            line(f"{number}. {_BLANK_ANSWER[kind]}".rstrip())
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
