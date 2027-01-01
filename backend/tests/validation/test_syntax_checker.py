"""
Unit tests for Syntax & Option Integrity Checker (VAL-01 / TASK-107a).
"""

import pytest

from app.models.schemas import GeneratedVariant, SourceQuestion
from app.services.validator.syntax_checker import (
    check_four_options,
    check_generated_math_delimiters,
    check_latex_delimiters,
    check_question_not_empty,
    check_syntax,
    validate_syntax_variant,
)


@pytest.mark.parametrize("text", [r"\gamma", r"x \geq 2", r"x \cdot y", "f(x) = x + 1", "x^2 + 2x + 1", "1/2 + 3/4"])
def test_g1_common_unwrapped_math(text):
    assert not check_generated_math_delimiters(text, "option_A").passed
    for left, right in [("$", "$"), ("$$", "$$"), (r"\(", r"\)"), (r"\[", r"\]")]:
        assert check_generated_math_delimiters(left + text + right).passed


@pytest.mark.parametrize("text", ["2026/2027", "file_name", "https://example.org/x_y", "https://example.org/?x=2", "Đề 1, câu 2.", "x_y.txt", "`$ x^2`", "```tex\n$ x^2\n```"])
def test_g1_prose_and_code_preserved(text):
    assert check_generated_math_delimiters(text).passed


@pytest.mark.parametrize("text", ["$$$x+1$$$", "$x+1", r"$x\)$", r"\[$x$\]", r"\(x\]", "$$x$y$$"])
def test_g1_malformed_math_is_not_protected(text):
    assert not check_generated_math_delimiters(text).passed


@pytest.mark.parametrize("text", [r"Ta có `\frac{1}{2}", "Ta có `x^2", r"Ta có ```\frac{1}{2}"])
def test_g1_unmatched_inline_code_does_not_hide_math(text):
    assert not check_generated_math_delimiters(text).passed


@pytest.mark.parametrize("value,expected", [(None, None), ("x+1", "x+1"), ("$x+1$", "x+1"), ("$$x+1$$", "x+1"), (r"\(x+1\)", "x+1"), (r"\[x+1\]", "x+1"), (r"x+\$5", r"x+\$5")])
def test_g1_normalize_raw_solution(value, expected):
    from app.services.validator.syntax_checker import normalize_solution_latex

    assert normalize_solution_latex(value) == expected


@pytest.mark.parametrize("value", ["$x+1", r"$x+\$", "$$$x+1$$$", "$x$ + $y$", r"\[$x$\]", r"\(x\]", "$$"])
def test_g1_reject_ambiguous_raw_solution(value):
    from app.services.validator.syntax_checker import normalize_solution_latex

    with pytest.raises(ValueError):
        normalize_solution_latex(value)




@pytest.mark.parametrize("formula", [r"\frac{1}{2}", r"\sqrt{4}"])
def test_generated_math_commands_require_delimiters(formula):
    result = check_generated_math_delimiters(r"Already wrapped $\frac{2}{3}$, then " + formula, "option_D")
    assert result.status == "failed"
    assert "option_D" in result.detail


@pytest.mark.parametrize("text", [
    r"$\frac{1}{2}$",
    r"$$\sqrt{4}$$",
    r"\(\frac{1}{2}\)",
    r"\[\sqrt{4}\]",
    r"Plain text: 2 và 5, or \$5.",
    r"Document the command `\frac` or its escaped name \\sqrt.",
    "```tex\n\\frac{1}{2}\n```",
])
def test_generated_math_delimiters_preserve_legitimate_text(text):
    assert check_generated_math_delimiters(text).passed


def test_escaped_dollar_does_not_hide_bare_math():
    assert not check_generated_math_delimiters(r"\$5 costs \frac{1}{2} of the total").passed


class TestQuestionNotEmpty:
    def test_non_empty_question(self):
        result = check_question_not_empty("Giải phương trình $x^2 - 4 = 0$?")
        assert result.passed is True
        assert bool(result) is True
        assert result.check_name == "syntax_valid"

    def test_empty_string(self):
        result = check_question_not_empty("")
        assert result.passed is False
        assert bool(result) is False
        assert "empty" in result.detail.lower()

    def test_whitespace_string(self):
        result = check_question_not_empty("   \t \n  ")
        assert result.passed is False
        assert "empty" in result.detail.lower()

    def test_none_question(self):
        result = check_question_not_empty(None)
        assert result.passed is False


class TestFourOptions:
    def test_exactly_four_valid_options(self):
        options = ["$1$", "$2$", "$3$", "$4$"]
        result = check_four_options(options)
        assert result.passed is True
        assert result.check_name == "four_options"

    def test_too_few_options(self):
        options = ["$1$", "$2$", "$3$"]
        result = check_four_options(options)
        assert result.passed is False
        assert "expected exactly 4" in result.detail.lower()

    def test_too_many_options(self):
        options = ["$1$", "$2$", "$3$", "$4$", "$5$"]
        result = check_four_options(options)
        assert result.passed is False
        assert "expected exactly 4" in result.detail.lower()

    def test_none_options(self):
        result = check_four_options(None)
        assert result.passed is False

    def test_empty_option_inside_four(self):
        options = ["$1$", "", "$3$", "$4$"]
        result = check_four_options(options)
        assert result.passed is False
        assert "empty option" in result.detail.lower()
        assert "Option 2" in result.detail

    def test_whitespace_option_inside_four(self):
        options = ["$1$", "$2$", "   ", "$4$"]
        result = check_four_options(options)
        assert result.passed is False
        assert "Option 3" in result.detail


class TestLaTeXDelimiters:
    def test_balanced_braces(self):
        text = r"\frac{a + b}{c} + \sqrt{x^2 + 1}"
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_escaped_braces(self):
        text = r"Tập hợp \{1, 2, 3\} có 3 phần tử"
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_unclosed_opening_brace(self):
        text = r"\frac{a + b}{c"
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "unclosed opening brace" in result.detail.lower()

    def test_unmatched_closing_brace(self):
        text = r"x + 1} = 0"
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "unmatched closing brace" in result.detail.lower()

    def test_balanced_dollar_signs(self):
        text = "Cho phương trình $x^2 - 5x + 6 = 0$. Tìm nghiệm?"
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_escaped_dollar_signs(self):
        text = r"Giá tiền là \$100 và công thức $x = 1$."
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_unmatched_dollar_sign(self):
        text = "Phương trình $x^2 - 1 = 0 không đóng dấu dollar"
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "unmatched inline math delimiter" in result.detail.lower()

    def test_display_math_double_dollars(self):
        text = r"Công thức: $$\sum_{i=1}^n i = \frac{n(n+1)}{2}$$"
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_display_brackets(self):
        text = r"Biểu thức \[ E = mc^2 \]"
        result = check_latex_delimiters(text)
        assert result.passed is True

    def test_unmatched_display_brackets(self):
        text = r"Biểu thức \[ E = mc^2"
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "unmatched display brackets" in result.detail.lower()

    def test_regression_bracket_order_closing_before_opening(self):
        r"""Regression test: '\] x \[' must fail due to reversed delimiter order."""
        text = r"Biểu thức \] x \["
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "unmatched closing delimiter" in result.detail.lower()

    def test_regression_mismatched_delimiter_types(self):
        r"""Mismatched brackets like '\[ x \)' must fail."""
        text = r"Biểu thức \[ x \)"
        result = check_latex_delimiters(text)
        assert result.passed is False
        assert "mismatched delimiter" in result.detail.lower()

    def test_regression_nested_valid_delimiters(self):
        """Correctly nested and paired delimiters should pass."""
        text = r"Biểu thức \[ a + \( b \times c \) \]"
        result = check_latex_delimiters(text)
        assert result.passed is True


@pytest.mark.parametrize("expression", ["u_n = u_1 + (n - 1)d", "u_5", "u_1 = 5", "d = 2", r"4 \times 2", r"\alpha"])
def test_generated_bare_math_requests_format_repair(expression):
    from app.services.validator.syntax_checker import check_generated_math_delimiters

    assert not check_generated_math_delimiters(f"Ta có {expression} nên kết luận.").passed
    assert check_generated_math_delimiters(f"Ta có ${expression}$ nên kết luận.").passed
    assert check_generated_math_delimiters(f"$$ {expression} $$").passed
    assert check_generated_math_delimiters(f"`{expression}`").passed


@pytest.mark.parametrize("text", ["source_question_id", "user_id", "x_y.txt", "/x_y/file", "Đề 1, câu 2."])
def test_generated_math_check_preserves_identifiers_and_prose(text):
    from app.services.validator.syntax_checker import check_generated_math_delimiters

    assert check_generated_math_delimiters(text).passed


def test_generated_control_escape_corruption_requests_repair_without_changing_text():
    from app.services.validator.syntax_checker import check_generated_math_delimiters

    assert not check_generated_math_delimiters("Ta có \frac{1}{2}").passed
    assert not check_generated_math_delimiters("\beta").passed
    assert check_generated_math_delimiters("Dòng 1\nDòng 2\tghi chú").passed


class TestCompositeSyntaxCheck:
    def test_valid_question_and_options(self):
        q = "Tính tích phân $I = \\int_0^1 x dx$?"
        opts = [r"$\frac{1}{2}$", r"$1$", r"$\frac{1}{3}$", r"$2$"]
        sol = r"Ta có $I = \left. \frac{x^2}{2} \right|_0^1 = \frac{1}{2}$."

        result = check_syntax(question_text=q, options=opts, solution=sol)
        assert result.passed is True
        assert len(result.errors) == 0

    def test_multiple_syntax_errors_collected(self):
        # Empty question + 3 options + unbalanced brace in option 1
        q = ""
        opts = [r"$\frac{1}{2", "$1$", "$2$"]

        result = check_syntax(question_text=q, options=opts)
        assert result.passed is False
        assert len(result.errors) >= 3
        # Ensure errors detail mention question, option count, and brace
        detail = result.detail.lower()
        assert "empty" in detail
        assert "4" in detail

    def test_validate_syntax_variant_model(self):
        variant = GeneratedVariant(
            variant_id="var_01",
            source_question_id="q1",
            question_text="Cho $x^2 - 4x + 3 = 0$. Nghiệm là?",
            options=["$x=1$", "$x=3$", "$x=-1$", "$x=0$"],
            correct_answer="$x=1$",
            solution_steps="Giải $(x-1)(x-3) = 0$.",
            seed=123,
        )
        result = validate_syntax_variant(variant)
        assert result.passed is True

    def test_validate_syntax_source_question_model(self):
        source = SourceQuestion(
            id="src_01",
            question_text="Giải phương trình $2x - 4 = 0$?",
            options=["$x=2$", "$x=1$", "$x=-2$", "$x=4$"],
            correct_answer="$x=2$",
            solution="Ta có $2x = 4 \\implies x = 2$.",
        )
        result = validate_syntax_variant(source)
        assert result.passed is True

@pytest.mark.parametrize('text', ['$x=1\nu=2$', '$x\tunknown$', '$x\rvert$', '$x\futurecommand$'])
def test_f166_01_decoded_math_controls_request_formatting_retry(text):
    from app.services.validator.syntax_checker import check_generated_math_delimiters

    result = check_generated_math_delimiters(text)
    assert not result.passed
    assert result.check_name == 'generated_math_delimiters'
    assert 'escape' in result.detail


@pytest.mark.parametrize('text', ['prose\nnext\ttext\rnext', '$1 +\n2 +\t3$', '`$x\nu$`', '```\n$x\tau$\n```'])
def test_f166_01_validator_preserves_safe_whitespace_and_code(text):
    from app.services.validator.syntax_checker import check_generated_math_delimiters

    assert check_generated_math_delimiters(text).passed


@pytest.mark.parametrize('text', ['x\nu=2', 'x\tunknown', 'x\rvert', 'x\futurecommand'])
def test_f166_01_raw_solution_controls_request_solution_repair(text):
    from app.services.validator.syntax_checker import normalize_solution_latex

    with pytest.raises(ValueError, match='escape'):
        normalize_solution_latex(text)


def test_letters_of_another_script_are_rejected():
    """Real Gemini output: Cyrillic letters where an equivalence arrow belongs."""
    broken = check_latex_delimiters("$3x^2 - 12 = 0 \u0412\u0430 x^2 = 4$", "solution")
    assert broken.passed is False and "\u0412\u0430" in broken.errors[0]
    for text in (r"Đạo hàm: $y' = 0 \Leftrightarrow x = \pm 2$", "Góc α, tập ℝ, số π ≈ 3,14", "$x ∈ (−∞; 2]$"):
        assert check_latex_delimiters(text).passed


@pytest.mark.parametrize("text", [
    r"đồ thị hàm số $y = x^3 - 3tuấn_biến_đổi_khác$ cắt trục hoành",
    r"Cho hàm số $y = x^3$ -> thay bằng $y = x^3 - 48x + m$",
])
def test_drafting_notes_are_rejected(text):
    from app.services.validator.syntax_checker import check_drafting_notes

    check = check_drafting_notes(text, "question_text")
    assert not check.passed and check._format_issue == "drafting_note"


@pytest.mark.parametrize("text", [
    r"Lãi suất $7\%$ một năm, thu được $300 \text{ triệu đồng}$.",
    r"Vận tốc $v(t) = 3t^2 \, \mathrm{(m/s)}$ khi $x \to +\infty$, $a \times b$, $6 ÷ 2$.",
    r"Hàm số $f: \mathbb{R} -> \mathbb{R}$ đồng biến.",
])
def test_ordinary_questions_have_no_drafting_notes(text):
    from app.services.validator.syntax_checker import check_drafting_notes

    assert check_drafting_notes(text).passed


@pytest.mark.parametrize(("text", "expected"), [
    ("Với x = 4 thì thể tích lớn nhất.", "Với $x = 4$ thì thể tích lớn nhất."),
    (r"Từ $V'(x) = 0$ suy ra x = 4.", r"Từ $V'(x) = 0$ suy ra $x = 4$."),
    (r"Quãng đường bằng \frac{62}{27} mét.", r"Quãng đường bằng $\frac{62}{27}$ mét."),
])
def test_bare_formulas_in_a_step_are_wrapped(text, expected):
    from app.services.validator.syntax_checker import wrap_bare_math

    assert wrap_bare_math(text) == expected


@pytest.mark.parametrize("text", [
    "Đã đúng $x = 4$.", "Thiếu dấu $x = 4", r"Lệnh \alpha đứng một mình", "Mã `x = 4` và y = 2", "",
    "Đặt t=3^x với t > 0.", r"Suy ra 2 + \frac{1}{2} là kết quả.",
])
def test_text_that_wrapping_cannot_fix_is_unchanged(text):
    from app.services.validator.syntax_checker import wrap_bare_math

    assert wrap_bare_math(text) == text


@pytest.mark.parametrize(("option", "expected"), [
    (r"\mathbb{R}", r"$\mathbb{R}$"),
    (r"\left(2;+\infty\right)", r"$\left(2;+\infty\right)$"),
    (r"x=\frac{1}{2}", r"$x=\frac{1}{2}$"),
    (r"$\mathbb{R}$", r"$\mathbb{R}$"),
    (r"Tập \mathbb{R}", r"Tập \mathbb{R}"),
    (r"\frac{1}{2", r"\frac{1}{2"),
    ("7", "7"),
])
def test_an_option_that_is_one_formula_gets_its_delimiters(option, expected):
    from app.services.validator.syntax_checker import check_generated_math_delimiters, wrap_formula_option

    assert wrap_formula_option(option) == expected
    assert not check_generated_math_delimiters(r"\mathbb{R}").passed
