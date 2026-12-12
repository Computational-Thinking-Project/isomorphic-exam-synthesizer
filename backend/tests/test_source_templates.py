"""The downloadable source templates in frontend/public/templates must parse cleanly.

Step 1 tells teachers to follow these files exactly, because DOCX/TeX/MD are read by
rule-based parsers. If a parser change breaks a template, this test fails first.
"""

from pathlib import Path

import pytest

from app.services.parser import parse_docx, parse_latex, parse_markdown

TEMPLATES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "templates"

EXPECTED = [
    ("1", "B", "Rút gọn biểu thức"),
    ("2", "C", "Nghiệm của phương trình"),
    ("3", "B", "Giá trị của"),
]


def _load(name: str):
    path = TEMPLATES / name
    if name.endswith(".docx"):
        return parse_docx(path.read_bytes())
    text = path.read_text(encoding="utf-8")
    return parse_latex(text) if name.endswith(".tex") else parse_markdown(text)


@pytest.mark.skipif(
    not TEMPLATES.is_dir(),
    reason="frontend templates are not in this image; the full-checkout CI job runs this test",
)
@pytest.mark.parametrize("name", ["de-mau.docx", "de-mau.tex", "de-mau.md"])
def test_template_parses_without_errors(name: str) -> None:
    questions, errors = _load(name)

    assert errors == []
    assert [(str(q.question_no), q.correct_key) for q in questions] == [
        (no, key) for no, key, _ in EXPECTED
    ]
    for question, (_, _, stem_start) in zip(questions, EXPECTED):
        assert question.raw_content.startswith(stem_start)
        assert sorted(question.options) == ["A", "B", "C", "D"]
        assert not question.has_missing_answer
        assert not question.is_empty_stem
        assert "HƯỚNG DẪN" not in question.raw_content
        assert "đô la" not in question.raw_content
