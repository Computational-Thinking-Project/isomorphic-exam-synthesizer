"""The MVP exam header states how many pages the exam itself has.

W4-MVP-13 G0 (#74) found the line printed as "(Đề thi gồm có các trang)" with no number.
In a combined PDF the count must stop at the end of the exam, before the solutions.
"""

import io
import re
import shutil

import pytest
from pypdf import PdfReader

from app.services.exporter.typst_compiler import TypstCompiler

pytestmark = pytest.mark.skipif(shutil.which("typst") is None, reason="Typst unavailable")


def _questions(count: int) -> list[dict]:
    return [
        {
            "question_no": n,
            "content": f"Câu hỏi số {n}: tính giá trị của biểu thức $x^2 + {n}$ khi $x = 2$. " * 3,
            "options": [f"{n + 4}", f"{n + 5}", f"{n + 6}", f"{n + 7}"],
            "correct_key": "A",
            "solution_md": f"Thay $x = 2$ được $4 + {n} = {n + 4}$.",
        }
        for n in range(1, count + 1)
    ]


def _stated_pages(pdf: bytes) -> tuple[int, int]:
    reader = PdfReader(io.BytesIO(pdf))
    first_page = re.sub(r"\s+", " ", reader.pages[0].extract_text())
    match = re.search(r"gồm có (\d+) trang", first_page)
    assert match, first_page[:300]
    return int(match.group(1)), len(reader.pages)


def test_exam_header_states_the_exam_page_count():
    compiler = TypstCompiler()
    pdf = compiler.compile_document(
        compiler.render_exam_document("101", _questions(20)), "exam_101.pdf"
    )
    stated, total = _stated_pages(pdf)
    assert total >= 2
    assert stated == total


def test_combined_header_counts_only_the_exam_part():
    compiler = TypstCompiler()
    questions = _questions(20)
    exam_pages = len(
        PdfReader(
            io.BytesIO(
                compiler.compile_document(
                    compiler.render_exam_document("101", questions), "exam_101.pdf"
                )
            )
        ).pages
    )
    pdf = compiler.compile_document(
        compiler.render_combined_document("101", questions, exam_title="Đề kiểm tra"),
        "combined_101.pdf",
    )
    stated, total = _stated_pages(pdf)
    assert stated == exam_pages
    assert total > stated
