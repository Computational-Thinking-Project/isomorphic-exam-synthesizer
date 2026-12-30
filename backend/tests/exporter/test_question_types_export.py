"""Export of exams with multiple-choice, true/false and short-answer parts."""

import shutil
from io import BytesIO
from uuid import UUID

import pytest
from pydantic import ValidationError

from app.services.exporter.bundle_models import ApprovedExportSnapshot, DisplayQuestion
from app.services.exporter.export_pipeline import build_compiled_bundle
from app.services.exporter.print_layout import ExamMetadata, ExportConfig
from app.services.exporter.question_layout import layout_questions
from app.services.exporter.source_renderer import render_markdown, render_tex
from app.services.exporter.typst_compiler import TypstCompiler
from app.services.exporter.typst_converter import convert_markdown_to_typst

STATEMENTS = ["$f'(x)=3x^2-3$.", "$f'(x)=0$ có hai nghiệm.", "Hàm số đồng biến trên $(-1;1)$.", "Giá trị cực tiểu bằng $-1$."]


def question(number, options, key, version=1, solution="Bước 1: $x=1$."):
    return {
        "id": UUID(int=version * 100 + number), "question_no": number,
        "content": f"Đề câu {number} với $x>0$", "options": options, "correct_key": key,
        "solution_md": solution, "status": "approved",
    }


def snapshot(versions=2):
    return ApprovedExportSnapshot.model_validate({
        "session_id": UUID(int=1), "revision": "r", "title": "Đề ba phần", "status": "approved",
        "versions": [{"code": str(100 + v), "questions": [
            question(1, ["$1$", "$2$", "$3$", "$4$"], "B", v),
            question(2, ["$5$", "$6$", "$7$", "$8$"], "D", v),
            question(3, STATEMENTS, "TTFT", v),
            question(4, [], "-1,5", v), question(5, [], "8", v),
        ]} for v in range(1, versions + 1)],
    })


def dumped(version):
    return [q.model_dump(mode="json") for q in version.questions]


@pytest.mark.parametrize("options,key", [
    ([], "B"), ([], "1/3"), ([], "-12,5"), (["1", "2", "3", "4"], "-1,5"), (["1", "2", "3", "4"], "TTF"),
    (["1", "2"], "A"), (["1", "1", "2", "3"], "TTFF"),
])
def test_answers_that_do_not_fit_are_rejected(options, key):
    with pytest.raises(ValidationError):
        DisplayQuestion.model_validate(question(1, options, key))


def test_versions_must_share_the_same_parts():
    data = snapshot().model_dump()
    data["versions"][1]["questions"][3].update(options=("1", "2", "3", "4"), correct_key="A")
    with pytest.raises(ValidationError, match="same parts"):
        ApprovedExportSnapshot.model_validate(data)


def test_parts_restart_numbering():
    slots = layout_questions(snapshot().versions[0].questions)
    assert [slot.label for slot in slots] == [
        "Phần I, câu 1", "Phần I, câu 2", "Phần II, câu 1", "Phần III, câu 1", "Phần III, câu 2"]
    assert [bool(slot.heading) for slot in slots] == [True, False, True, True, False]
    assert "từ câu 1 đến câu 2" in slots[0].heading and "trả lời câu 1." in slots[2].heading


def test_markdown_and_tex_print_three_parts():
    snap = snapshot()
    md, tex = (render(snap, snap.versions[0]) for render in (render_markdown, render_tex))
    assert md.index("# PHẦN I.") < md.index("# PHẦN II.") < md.index("# PHẦN III.")
    assert "- **a)** $f'(x)=3x^2-3$." in md and "| II.1 | Đ Đ S Đ |" in md and "| III.1 | -1,5 |" in md
    assert "## Phần II, câu 1 — Đáp án a) Đúng, b) Đúng, c) Sai, d) Đúng" in md
    assert tex.count(r"\begin{enumerate}") == tex.count(r"\end{enumerate}") == 3
    assert r"label=\alph*)" in tex and r"II.1 & Đ Đ S Đ \\" in tex
    assert "TTFT" not in md + tex


def test_typst_documents_never_show_stored_keys():
    snap = snapshot()
    compiler = TypstCompiler()
    config = ExportConfig(answer_sheet="written_boxes", visible_fields=["title"], formats=["pdf"])
    source = compiler.render_configured_document(
        "101", dumped(snap.versions[0]), exam_title=snap.title, metadata=ExamMetadata(), config=config)
    assert "TTFT" not in source and "PHẦN III" in source and "Mỗi ý ghi Đ hoặc S" in source
    assert "[*a)* " in source


def test_multiple_choice_only_exam_keeps_its_layout():
    questions = [question(n, ["1", "2", "3", "4"], "A") for n in (1, 2)]
    slots = layout_questions(questions)
    assert [(slot.label, slot.heading) for slot in slots] == [("Câu 1", None), ("Câu 2", None)]


@pytest.mark.skipif(shutil.which("typst") is None, reason="Typst CLI is not installed")
def test_real_pdfs_contain_every_part():
    from zipfile import ZipFile

    from pypdf import PdfReader

    config = ExportConfig(answer_sheet="written_boxes", visible_fields=["title"], formats=["pdf"])
    bundle = build_compiled_bundle(snapshot(), config=config, metadata=ExamMetadata())
    with ZipFile(BytesIO(bundle.data)) as archive:
        text = {
            name.rsplit("/", 1)[-1]: "".join(p.extract_text() for p in PdfReader(BytesIO(archive.read(name))).pages)
            for name in archive.namelist() if name.endswith(".pdf")
        }
    assert all(f"PHẦN {n}." in text["exam_101.pdf"] for n in ("I", "II", "III"))
    assert "Phần II, câu 1" in text["answer_key.pdf"] and "Đ Đ S Đ" in text["answer_key.pdf"]
    assert "c) Sai" in text["solutions.pdf"]


# Each of these once failed the whole PDF.
FORMULAS = {
    "m/s$^2$": 'm/s$""^2$', "CO$_2$": 'CO$""_2$', r"30$^\circ$C": '30$""^circle.small$C',
    r"$x\sqrt{2}$": "$x sqrt(2)$", r"$x\mathrm{d}x$": "$x upright(d)x$", "$2x3$": "$2x 3$",
    r"$\frac{^2}{3}$": '$frac(""^2, 3)$', r"$\text{cm}^2$": '$"cm"^2$',
}


@pytest.mark.parametrize(("source", "expected"), FORMULAS.items())
def test_formula_without_space_or_base(source, expected):
    assert convert_markdown_to_typst(source) == expected


@pytest.mark.skipif(shutil.which("typst") is None, reason="Typst CLI is not installed")
def test_formulas_compile():
    source = "\n\n".join(convert_markdown_to_typst(formula) for formula in FORMULAS)
    assert TypstCompiler().compile_document(source).startswith(b"%PDF")


def test_rows_with_fractions_are_further_apart():
    tall = question(1, [r"$\dfrac{1}{2}$"] * 4, "TTFT")
    assert "row-gutter: 18pt" in TypstCompiler().render_exam_document("101", [tall])
    assert "row-gutter: 8pt" in TypstCompiler().render_exam_document("101", [question(1, STATEMENTS, "TTFT")])
