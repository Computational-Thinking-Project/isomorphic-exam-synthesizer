"""Regression tests for clean fraction compilation and solution formula deduplication."""

import shutil

import pytest

from app.models.generation import StepByStepSolution, render_solution
from app.models.solution_format import deduplicate_solution_md, is_formula_in_explanation
from app.services.exporter.bundle_models import (
    ApprovedExportSnapshot,
    DisplayQuestion,
    DisplayVersion,
)
from app.services.exporter.source_renderer import render_markdown, render_tex
from app.services.exporter.typst_compiler import PDF_MAGIC_BYTES, TypstCompiler


def _snapshot_with_solution(solution_md: str) -> ApprovedExportSnapshot:
    return ApprovedExportSnapshot(
        session_id="00000000-0000-4000-8000-000000000101",
        title="Đề kiểm tra Đại số",
        status="approved",
        revision="rev-1",
        versions=[
            DisplayVersion(
                code="101",
                questions=[
                    DisplayQuestion(
                        id="00000000-0000-4000-8000-000000000201",
                        question_no=1,
                        content=r"Tìm $x$ biết $x \neq \frac{2}{5}$ và $4x = 24$.",
                        options=["5", "6", "7", "8"],
                        correct_key="B",
                        solution_md=solution_md,
                        status="approved",
                    )
                ],
            )
        ],
    )


class TestFormulaInExplanationDetection:
    def test_matches_inline_and_plain_equivalent_formulas(self):
        assert is_formula_in_explanation("Ta có phương trình $4x = 24$.", "4x = 24")
        assert is_formula_in_explanation("Chia hai vế suy ra 4x = 24.", "4x=24")
        assert is_formula_in_explanation(r"Nghiệm là $x = \dfrac{2}{5}$.", r"x = \frac{2}{5}")
        assert is_formula_in_explanation(r"Với $4x = 24 \implies x = 6$.", "x = 6")

    def test_respects_boundaries_for_partial_and_short_expressions(self):
        assert not is_formula_in_explanation("Ta có phương trình 2x = 6.", "x = 6")
        assert not is_formula_in_explanation("Đặt giá trị lớn nhất max = 6.", "x = 6")
        assert not is_formula_in_explanation("Tính xác suất biến cố A.", "x")


class TestRenderSolutionDeduplication:
    def test_skips_redundant_latex_when_explanation_already_has_formula(self):
        solution = StepByStepSolution(
            steps=[
                {"explanation": "Biến đổi phương trình suy ra 4x = 24.", "latex": "4x = 24"},
                {"explanation": "Suy ra $x = 6$.", "latex": r"\frac{24}{4} = 6"},
                {"explanation": "Kết luận nghiệm $x = \\dfrac{2}{5}$.", "latex": r"x = \frac{2}{5}"},
            ],
            final_answer="6",
            correct_key="B",
        )
        rendered = render_solution(solution)
        assert "1. Biến đổi phương trình suy ra 4x = 24." in rendered
        assert "$$4x = 24$$" not in rendered
        assert r"$$\frac{24}{4} = 6$$" in rendered
        assert r"$$x = \frac{2}{5}$$" not in rendered

    def test_preserves_distinct_formula_when_boundary_differs(self):
        solution = StepByStepSolution(
            steps=[
                {"explanation": "Từ 2x = 6 suy ra giá trị cần tìm.", "latex": "x = 6"},
            ],
            final_answer="6",
            correct_key="B",
        )
        rendered = render_solution(solution)
        assert "$$x = 6$$" in rendered


class TestExporterSolutionDeduplication:
    def test_deduplicate_solution_md_handles_single_and_multiline_blocks(self):
        raw = "\n\n".join(
            [
                "1. Rút gọn biểu thức suy ra 4x = 24.",
                "   $$4x = 24$$",
                "2. Kết luận $x = 6$.",
                "\\[\nx = 6\n\\]",
                "3. Thử lại nghiệm.",
                "$$y = 10$$",
                "Đáp án B: 6",
            ]
        )
        cleaned = deduplicate_solution_md(raw)
        assert "4x = 24$$" not in cleaned
        assert r"\[x = 6\]" not in cleaned
        assert "1. Rút gọn biểu thức suy ra 4x = 24.\n\n2. Kết luận $x = 6$.\n\n3. Thử lại nghiệm." in cleaned
        assert "$$y = 10$$" in cleaned

    def test_typst_tex_and_markdown_renderers_remove_duplicate_step_blocks(self):
        raw_sol = (
            "1. Ta có phương trình suy ra 4x = 24.\n\n"
            "   $$4x = 24$$\n\n"
            "2. Tính được giá trị mới.\n\n"
            "   $$x = 6$$\n\n"
            "Đáp án B: 6"
        )
        snapshot = _snapshot_with_solution(raw_sol)

        typst_src = TypstCompiler().render_solution_document(
            "101",
            [q.model_dump() for q in snapshot.versions[0].questions],
        )
        assert "#show math.frac: math.display" in typst_src
        assert " $ 4x = 24 $ " not in typst_src
        assert " $ x = 6 $ " in typst_src
        assert "frac(2, 5)" in typst_src
        assert "((2)/(5))" not in typst_src

        tex_src = render_tex(snapshot, snapshot.versions[0])
        assert "$$4x = 24$$" not in tex_src
        assert "$$x = 6$$" in tex_src

        md_src = render_markdown(snapshot, snapshot.versions[0])
        assert "$$4x = 24$$" not in md_src
        assert "$$x = 6$$" in md_src

    @pytest.mark.skipif(shutil.which("typst") is None, reason="Requires real Typst CLI")
    def test_real_typst_compiles_clean_fractions_and_display_rule(self):
        compiler = TypstCompiler()
        questions = [
            {
                "display_no": 1,
                "display_correct_key": "A",
                "content": (
                    r"Tìm điều kiện của $x \neq \frac{2}{5}$, tính "
                    r"$(\frac{a}{b})^2 - \frac{1}{2} + \frac{a+b}{c+d} + 2\frac{1}{3} + x\frac{1}{2} "
                    r"+ \sqrt{\frac{a}{b}} + \dfrac{x+1}{x-1} + \tfrac{1}{2} + \frac{1,5}{2}$."
                ),
                "display_options": [
                    r"$\frac{2}{5}$",
                    r"$-\frac{1}{2}$",
                    r"$\dfrac{3}{4}$",
                    r"$\tfrac{1}{3}$",
                ],
                "solution_md": (
                    "1. Từ giả thiết suy ra 4x = 24.\n\n"
                    "   $$4x = 24$$\n\n"
                    "2. Giải tiếp:\n\n"
                    "   $$x = 6$$\n\n"
                    "Đáp án A: $\\frac{2}{5}$"
                ),
            }
        ]
        exam_src = compiler.render_exam_document("101", questions)
        sol_src = compiler.render_solution_document("101", questions)
        assert "#show math.frac: math.display" in exam_src
        assert "#show math.frac: math.display" in sol_src
        assert "((2)/(5))" not in exam_src
        assert " $ 4x = 24 $ " not in sol_src

        assert compiler.compile_document(exam_src, "clean_frac_exam.pdf").startswith(PDF_MAGIC_BYTES)
        assert compiler.compile_document(sol_src, "clean_frac_sol.pdf").startswith(PDF_MAGIC_BYTES)
