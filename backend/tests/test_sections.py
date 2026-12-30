"""Multi-part exams: Part I multiple choice, Part II true/false, Part III short answer."""

import io
from pathlib import Path

import docx
import pytest

from app.core.config import settings
from app.services.parser import parse_docx, parse_latex, parse_markdown
from app.services.parser.sections import read_answers, read_truths
from app.services.parser.validator import validate_exam_integrity

TEMPLATES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "templates"


@pytest.fixture(autouse=True)
def enabled(monkeypatch):
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", True)


def exam(answers="PHẦN I\n1. B\n\nPHẦN II\n1. ĐSSĐ\n\nPHẦN III\n1. 7,35", two=None, three="Câu 1: Tính $x$."):
    two = two or "Câu 1: Cho $f(x)=x$.\na) Ý một\nb) Ý hai\nc) Ý ba\nd) Ý bốn"
    return (
        "PHẦN I: Thí sinh trả lời từ câu 1 đến câu 12.\nCâu 1: Chọn.\nA. $1$\nB. $2$\nC. $3$\nD. $4$\n\n"
        "PHẦN II: Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.\n"
        f"{two}\n\nPHẦN III: Thí sinh trả lời từ câu 1 đến câu 6.\n{three}\n\nĐÁP ÁN\n{answers}\n"
    )


def keys(result):
    questions, errors = result
    assert [e.message for e in errors] == []
    assert validate_exam_integrity(questions, errors) == []
    return [(q.question_no, q.question_type, q.correct_key) for q in questions]


GOOD = [(1, "single_choice", "B"), (2, "true_false", "TFFT"), (3, "short_answer", "7,35")]


@pytest.mark.skipif(not TEMPLATES.is_dir(), reason="frontend templates are not in this image")
@pytest.mark.parametrize("name", ["md", "tex", "docx"])
def test_three_part_templates(name):
    path = TEMPLATES / f"de-mau-ba-phan.{name}"
    result = (parse_docx(path.read_bytes()) if name == "docx" else
              (parse_latex if name == "tex" else parse_markdown)(path.read_text(encoding="utf-8")))
    assert keys(result) == [
        (1, "single_choice", "C"), (2, "single_choice", "B"), (3, "true_false", "TTFT"),
        (4, "short_answer", "-1,5"), (5, "short_answer", "5"),
    ]
    questions = result[0]
    assert questions[2].raw_content == "Cho hàm số $f(x) = x^3 - 3x + 1$."
    assert questions[2].options["D"] == "Giá trị cực đại của hàm số bằng $3$."
    assert questions[4].options == {} and "enumerate" not in questions[4].raw_content


def test_official_headings_without_type_names():
    assert keys(parse_markdown(exam())) == GOOD


def test_a_sentence_about_a_part_is_not_a_heading():
    assert keys(parse_markdown("Phần I là trắc nghiệm, phần II là đúng sai.\nPhần II là đúng sai.\n" + exam())) == GOOD


def test_disabled_flag_keeps_the_original_parser(monkeypatch):
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", False)
    questions, errors = parse_markdown(exam())
    assert errors and all(q.question_type == "single_choice" for q in questions)


@pytest.mark.parametrize("enabled_flag", [True, False])
def test_topic_parts_with_ordinary_options_stay_single_choice(monkeypatch, enabled_flag):
    text = ("PHẦN I. ĐẠI SỐ\nCâu 1: Chọn.\nA. 1\nB. 2\nC. 3\nD. 4\nPHẦN II. GIẢI TÍCH\n"
            "Câu 2: Chọn.\nA. 1\nB. 2\nC. 3\nD. 4\n\nĐáp án:\n1. A\n2. D")
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", enabled_flag)
    assert keys(parse_markdown(text)) == [(1, "single_choice", "A"), (2, "single_choice", "D")]


@pytest.mark.parametrize("answers", [
    "PHẦN I\n| Câu | 1 |\n|---|---|\n| Đáp án | B |\n\nPHẦN II\n| Câu | a | b | c | d |\n|---|---|---|---|---|\n| 1 | Đ | S | S | Đ |\n\n"
    "PHẦN III\n| Câu | 1 |\n|---|---|\n| Đáp án | 7,35 |",
    "**Phần I.** \n1-B\n\n**Phần II.**\n| Câu | 1 |\n| a) | Đúng |\n| b) | Sai |\n| c) | Sai |\n| d) | Đúng |\n\n**Phần III.**\nCâu 1: 7.35",
    "PHẦN I\nCâu 1: B\nPHẦN II\nCâu 1:\na) Đúng\nb) Sai\nc) Sai\nd) Đúng\nPHẦN III\n1) $7{,}35$",
])
def test_answer_layouts(answers):
    assert keys(parse_markdown(exam(answers))) == GOOD


@pytest.mark.parametrize(("kind", "lines", "expected"), [
    ("short_answer", ["1. 7,35  2. -5   3. 12"], [(1, "7,35"), (2, "-5"), (3, "12")]),
    ("short_answer", ["1. 7,35 2. -5; 3. 12"], [(1, "7,35"), (2, "-5"), (3, "12")]),
    ("short_answer", ["|Câu|1|2|", "|Đáp án|7|9|"], [(1, "7"), (2, "9")]),
    # Word turns " - " into " – "; the dash separates, it is not a minus sign.
    ("short_answer", ["1 – 3", "Câu 2 – 1,5", "3 — 7", "4–8"], [(1, "3"), (2, "1,5"), (3, "7"), (4, "8")]),
    ("short_answer", ["1: –3", "2 – -4"], [(1, "–3"), (2, "-4")]),
    ("single_choice", ["1 – A", "2–B"], [(1, "A"), (2, "B")]),
    # Without a header this could be "1 -> 2, 7 -> 9" or "1 -> 7, 2 -> 9".
    ("short_answer", ["|1|2|", "|7|9|"], []),
    ("true_false", ["1. ĐSĐS  2. SSĐĐ"], [(1, "ĐSĐS"), (2, "SSĐĐ")]),
    ("true_false", ["|1|ĐSĐS|2|SSĐĐ|"], [(1, "ĐSĐS"), (2, "SSĐĐ")]),
    ("true_false", ["|Câu|1|2|", "|a|Đ|S|", "|b|S|S|", "|c|Đ|Đ|", "|d|S|Đ|"], [(1, "TFTF"), (2, "FFTT")]),
])
def test_read_answers(kind, lines, expected):
    assert read_answers(lines, kind) == expected


@pytest.mark.parametrize(("answer", "expected"), [("1 – 3", "3"), ("Câu 1 – 3", "3"), ("1: –3", "-3")])
def test_dash_after_the_number_is_not_a_sign(answer, expected):
    questions, errors = parse_markdown(exam(f"PHẦN I\n1. B\n\nPHẦN II\n1. ĐSSĐ\n\nPHẦN III\n{answer}"))
    assert errors == [] and questions[2].correct_key == expected


@pytest.mark.parametrize("answer", ["1 -3", "Câu 1 –3"])
def test_unclear_sign_is_reported(answer):
    questions, errors = parse_markdown(exam(f"PHẦN I\n1. B\n\nPHẦN II\n1. ĐSSĐ\n\nPHẦN III\n{answer}"))
    assert questions[2].correct_key == "" and [e.error_type for e in errors] == ["MISSING_ANSWER"]


@pytest.mark.parametrize(("text", "expected"), [
    ("a) Đúng, b) Sai, c) Đ; d) S", "TFTF"), ("Đ-S-S-Đ", "TFFT"), ("a) Đúng c) Sai", None), ("Đúng vì x", None),
])
def test_read_truths(text, expected):
    assert read_truths(text) == expected


@pytest.mark.parametrize(("text", "code", "location"), [
    (exam("PHẦN I\n1. B\nPHẦN II\n1. ĐSSĐ\nPHẦN III\n1. 1/3"), "MISSING_ANSWER", "Phần III, câu 1"),
    (exam("PHẦN I\n1. B\nPHẦN II\n1. ĐSS\nPHẦN III\n1. 5"), "MISSING_ANSWER", "Phần II, câu 1"),
    (exam("PHẦN I\n1. B\nPHẦN II\n1. ĐSSĐ\nPHẦN III\n1. 5\n1. 6"), "CONFLICTING_ANSWER_KEY", "Phần III, câu 1"),
    (exam("PHẦN I\n1. B\nPHẦN II\n1. ĐSSĐ\nPHẦN III\n1. 5\n2. 6"), "SURPLUS_ANSWER_KEY", "Phần III, câu 2"),
    (exam(two="Câu 1: Cho $f$.\na) Một\nb) Hai\nc) Ba"), "INVALID_FORMAT", "Phần II, câu 1"),
    (exam(three="Câu 1: Chọn.\nA. 1\nB. 2\nC. 3\nD. 4").replace("từ câu 1 đến câu 6", "trả lời ngắn"), "INVALID_FORMAT", "Phần III, câu 1"),
    (exam(three="Câu 1: Tính $x$.\nCâu 3: Tính $y$.", answers="PHẦN I\n1. B\nPHẦN II\n1. ĐSSĐ\nPHẦN III\n1. 5\n3. 6"),
     "INVALID_QUESTION_NO", "Phần III, câu 3"),
    (exam("1. B\n2. ĐSSĐ\n3. 5"), "AMBIGUOUS_FORMAT", None),
    (exam("PHẦN I\nPHẦN II\n1. ĐSSĐ\nPHẦN III\n1. 5"), "MISSING_ANSWER", "Phần I, câu 1"),
])
def test_errors_name_the_printed_location(text, code, location):
    questions, errors = parse_markdown(text)
    assert (code, location) in [(e.error_type, e.location) for e in validate_exam_integrity(questions, errors)]


def test_inline_answers_and_solutions():
    three = "Câu 1: Tính $x$.\nĐáp số: 12,5.\nLời giải: Ta có $x=12{,}5$."
    questions, errors = parse_markdown(exam("PHẦN I\n1. B\nPHẦN II\n1. ĐSSĐ", three=three))
    assert errors == []
    assert (questions[2].raw_content, questions[2].correct_key) == ("Tính $x$.", "12,5")
    assert questions[2].solution_md == "Ta có $x=12{,}5$."


def test_word_tables_soft_breaks_and_pictures():
    document = docx.Document()
    document.add_paragraph("PHẦN II. Câu trắc nghiệm đúng sai")
    document.add_paragraph("Câu 1. Cho $f$.\na) Một\nb) Hai\nc) Ba\nd) Bốn")
    document.add_paragraph("BẢNG ĐÁP ÁN")
    table = document.add_table(rows=2, cols=5)
    for row, values in zip(table.rows, (["Câu", "a", "b", "c", "d"], ["1", "Đ", "S", "S", "Đ"]), strict=True):
        for cell, value in zip(row.cells, values, strict=True):
            cell.text = value
    buffer = io.BytesIO()
    document.save(buffer)
    assert keys(parse_docx(buffer.getvalue())) == [(1, "true_false", "TFFT")]
