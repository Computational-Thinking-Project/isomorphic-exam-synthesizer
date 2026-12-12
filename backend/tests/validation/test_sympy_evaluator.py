"""
Unit tests for SymPy Mathematical Evaluator (VAL-03 / TASK-107b).
"""

import subprocess
import sys
from pathlib import Path

import pytest

from app.models.schemas import GeneratedVariant, SourceQuestion
from app.services.validator.sympy_evaluator import (
    MAX_EXPRESSION_LENGTH,
    EvaluationResult,
    EvaluationStatus,
    clean_latex,
    extract_equation_from_text,
    parse_to_sympy,
    verify_equation_solution,
    verify_question_math,
    verify_variant_math,
)


def test_bounded_fraction_parser():
    from app.services.validator.rational import literal_fraction

    for value in ("1/0", "1/02", "x/2", "1/2+3", "1/2/3", "1" * 19 + "/2", r"\frac{1}{0}"):
        assert literal_fraction(value) is None
    for value in ("-2/4", r"\frac{-2}{4}"):
        result, error = parse_to_sympy(value)
        assert error is None and str(result) == "-1/2"


_RECIPROCAL_MINIMUM_STEM = (
    r"Cho các số thực dương $a, b$ thỏa mãn $a + b = 4$. "
    r"Giá trị nhỏ nhất của biểu thức $P = \frac{1}{a} + \frac{1}{b}$ là:"
)


@pytest.mark.parametrize("answer,status", [
    ("2", EvaluationStatus.FAILED),
    ("1", EvaluationStatus.VERIFIED),
    ("1.00", EvaluationStatus.VERIFIED),
    (r"$\dfrac{2}{2}$", EvaluationStatus.VERIFIED),
    ("1/0", EvaluationStatus.UNSUPPORTED),
    ("1 hoặc 2", EvaluationStatus.UNSUPPORTED),
])
def test_reciprocal_minimum_checks_exact_answer(answer, status):
    result = verify_question_math(_RECIPROCAL_MINIMUM_STEM, answer)

    assert result.status == status
    assert result.passed is (status == EvaluationStatus.VERIFIED)


@pytest.mark.parametrize("stem", [
    "Cho hai số dương a, b sao cho a + b = 4. Tìm giá trị nhỏ nhất của 1/a + 1/b.",
    "Với hai số thực dương a và b thỏa b + a = 4, GTNN của biểu thức 1/b + 1/a?",
    "Cho các số dương a, b thỏa mãn a + b = 4. Tìm GTNN của P = 1/a + 1/b là bao nhiêu?",
    "Cho hai số dương $a, b$ thoả mãn $a + b = 4$. Tìm giá trị nhỏ nhất của 1/a + 1/b.",
])
def test_reciprocal_minimum_accepts_common_wording(stem):
    assert verify_question_math(stem, "1").status == EvaluationStatus.VERIFIED
    assert verify_question_math(stem, "2").status == EvaluationStatus.FAILED


@pytest.mark.parametrize("command", [r"\frac", r"\dfrac", r"\tfrac"])
@pytest.mark.parametrize("space", ["", " "])
def test_reciprocal_minimum_shares_fraction_syntax(command, space):
    stem = _RECIPROCAL_MINIMUM_STEM.replace(r"\frac", command + space)
    correct = f"{command}{space}{{2}}{space}{{2}}"
    incorrect = f"{command}{space}{{2}}{space}{{1}}"

    assert verify_question_math(stem, "1").status == EvaluationStatus.VERIFIED
    assert verify_question_math(_RECIPROCAL_MINIMUM_STEM, correct).status == EvaluationStatus.VERIFIED
    assert verify_question_math(_RECIPROCAL_MINIMUM_STEM, incorrect).status == EvaluationStatus.FAILED


@pytest.mark.parametrize("answer", [
    r"$\tfrac {1}{0}$",
    r"$\dfrac {2}{1$",
    r"$\tfrac{2}{\frac{1}{2}}$",
    r"$\tfracx{2}{1}$",
])
def test_reciprocal_minimum_leaves_unsupported_fraction_answers(answer):
    result = verify_question_math(_RECIPROCAL_MINIMUM_STEM, answer)

    assert result.status == EvaluationStatus.UNSUPPORTED
    assert not result.passed


def test_reciprocal_minimum_uses_the_sum_and_allows_reordered_variables():
    stem = "Với hai số thực dương x và y thỏa mãn y + x = 8, giá trị nhỏ nhất của 1/y + 1/x là?"

    assert verify_question_math(stem, "1/2").status == EvaluationStatus.VERIFIED
    assert verify_question_math(stem, "1").status == EvaluationStatus.FAILED


@pytest.mark.parametrize("before,after", [
    ("= 4$", "= 4$ và $a > 3$"),
    ("= 4$", "= 0$"),
    ("= 4$", "= -4$"),
    ("$a, b$", "$a, a$"),
    ("a + b = 4", "a + c = 4"),
    ("P =", "a ="),
    (r"\frac{1}{b}", r"\frac{1}{a}"),
    (r"\frac{1}{b}", r"\frac{2}{b}"),
    ("nhỏ nhất", "lớn nhất"),
    ("a, b$ thỏa", "a, b$ với $a > 3$ và thỏa"),
    ("là:", "với $a > 3$ là:"),
])
def test_reciprocal_minimum_leaves_other_stems_unsupported(before, after):
    result = verify_question_math(_RECIPROCAL_MINIMUM_STEM.replace(before, after), "1")

    assert result.status == EvaluationStatus.UNSUPPORTED
    assert not result.passed


class TestLatexCleaningAndParsing:
    def test_clean_latex_delimiters(self):
        assert clean_latex("$x^2 - 1 = 0$") == "x^2 - 1 = 0"
        assert clean_latex(r"$$\frac{1}{2}$$") == r"\frac{1}{2}"
        assert clean_latex(r"\left( x + 1 \right)") == "( x + 1 )"
        assert clean_latex(r"\dfrac{a}{b}") == r"\frac{a}{b}"

    @pytest.mark.parametrize("command", ["frac", "dfrac", "tfrac"])
    def test_fraction_allows_tex_space_before_argument(self, command):
        expr, err = parse_to_sympy("$\\" + command + " {2}{1}$")
        assert err is None
        assert (expr - 2).simplify() == 0

    def test_parse_to_sympy_fraction(self):
        expr, err = parse_to_sympy(r"\frac{1}{2}")
        assert err is None
        assert expr is not None
        assert float(expr) == 0.5

    def test_parse_to_sympy_polynomial(self):
        expr, err = parse_to_sympy("x^2 - 5*x + 6")
        assert err is None
        assert expr is not None

    def test_expression_length_bound(self):
        long_expr = "x + " * 300  # > 500 characters
        assert len(long_expr) > MAX_EXPRESSION_LENGTH
        expr, err = parse_to_sympy(long_expr)
        assert expr is None
        assert "exceeds maximum length" in err.lower()


class TestEquationVerification:
    def test_quadratic_equation_correct_root(self):
        # x^2 - 5x + 4 = 0 has roots x = 1, x = 4
        result: EvaluationResult = verify_equation_solution(
            equation_str="x^2 - 5x + 4 = 0",
            candidate_answer_str="1",
        )
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True
        assert result.confidence == "sympy_verified"
        assert "verified" in result.detail.lower()

    def test_quadratic_equation_second_root_with_variable(self):
        result: EvaluationResult = verify_equation_solution(
            equation_str="x^2 - 5x + 4 = 0",
            candidate_answer_str="x = 4",
        )
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True

    def test_quadratic_equation_both_roots_separated(self):
        result: EvaluationResult = verify_equation_solution(
            equation_str="x^2 - 4x + 3 = 0",
            candidate_answer_str="x=1; x=3",
        )
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True

    def test_quadratic_equation_incorrect_root(self):
        # Candidate 3 is NOT a root of x^2 - 5x + 4 = 0 (3^2 - 15 + 4 = -2 != 0)
        result: EvaluationResult = verify_equation_solution(
            equation_str="x^2 - 5x + 4 = 0",
            candidate_answer_str="3",
        )
        assert result.status == EvaluationStatus.FAILED
        assert result.passed is False
        assert result.confidence == "sympy_verified"
        assert len(result.errors) > 0

    def test_linear_equation(self):
        result: EvaluationResult = verify_equation_solution(
            equation_str="2x - 6 = 0",
            candidate_answer_str="3",
        )
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True


class TestDomainConstraints:
    def test_division_by_zero_fails(self):
        # Candidate x = 2 causes denominator x - 2 = 0
        result: EvaluationResult = verify_equation_solution(
            equation_str=r"\frac{1}{x - 2} = 0",
            candidate_answer_str="2",
        )
        assert result.status == EvaluationStatus.DOMAIN_ERROR
        assert result.passed is False
        assert result.confidence == "sympy_verified"
        assert "denominator equals zero" in result.detail.lower()

    def test_negative_square_root_radicand_fails(self):
        # Candidate x = 1 causes radicand x - 5 = -4 < 0
        result: EvaluationResult = verify_equation_solution(
            equation_str=r"\sqrt{x - 5} = 0",
            candidate_answer_str="1",
        )
        assert result.status == EvaluationStatus.DOMAIN_ERROR
        assert result.passed is False
        assert "negative" in result.detail.lower()


class TestQuestionExtractionAndFallback:
    def test_extract_equation_from_text(self):
        text = "Giải phương trình bậc hai $x^2 - 4x + 3 = 0$ để tìm nghiệm?"
        eq = extract_equation_from_text(text)
        assert eq == "x^2 - 4x + 3 = 0"

    def test_verify_question_math_algebraic(self):
        text = "Cho phương trình $x^2 - 5x + 6 = 0$. Nghiệm là gì?"
        result: EvaluationResult = verify_question_math(
            question_text=text,
            correct_answer=r"\{2,3\}",
        )
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True
        assert result.confidence == "sympy_verified"

    def test_out_of_scope_math_returns_unsupported_not_pass(self):
        # Word problem / non-equation text: must NOT falsely pass
        text = "Một hình chóp tứ giác đều có cạnh đáy bằng a và chiều cao bằng 2a. Tính thể tích?"
        result: EvaluationResult = verify_question_math(
            question_text=text,
            correct_answer="V = \\frac{2a^3}{3}",
        )
        assert result.status == EvaluationStatus.UNSUPPORTED
        assert result.passed is False
        assert result.confidence == "rule_only"
        assert "fallback" in result.detail.lower()

    def test_variant_model_integration(self):
        variant = GeneratedVariant(
            variant_id="var_sympy_01",
            source_question_id="q1",
            question_text="Giải phương trình $x^2 - 4 = 0$?",
            options=["$x=2$", "$x=3$", "$x=4$", "$x=5$"],
            correct_answer="$x=2$",
            solution_steps="x^2 = 4 -> x = 2 hoặc x = -2",
        )
        result = verify_variant_math(variant)
        assert result.status == EvaluationStatus.FAILED
        assert result.passed is False
        # Check conversion to CheckResult
        check_res = result.to_check_result()
        assert check_res.passed is False
        assert check_res.check_name == "answer_verified"

    def test_source_question_model_integration(self):
        source = SourceQuestion(
            id="src_01",
            question_text="Cho phương trình $3x - 9 = 0$. Tìm nghiệm?",
            options=["$3$", "$1$", "$2$", "$0$"],
            correct_answer="$3$",
        )
        result = verify_variant_math(source)
        assert result.status == EvaluationStatus.VERIFIED
        assert result.passed is True


class TestTimeoutBehavior:
    def test_timeout_returns_rule_only_warning(self):
        # Pass a very short timeout (0.001s) to force a timeout
        result: EvaluationResult = verify_equation_solution(
            equation_str="x^2 - 5x + 4 = 0",
            candidate_answer_str="1",
            timeout=0.001,
        )
        assert result.status == EvaluationStatus.TIMEOUT
        assert result.passed is False
        assert result.confidence == "rule_only"
        assert "timed out" in result.detail.lower()


class TestRegressionPhilipFeedbackPR12:
    def test_prevent_rce_via_sympify(self):
        """Review feedback: code execution strings must not be executed by parse_to_sympy or verify."""
        malicious = "__import__('os').system('echo pwned')"
        expr, err = parse_to_sympy(malicious)
        assert expr is None
        assert err is not None

        res = verify_equation_solution("x = 2", malicious)
        assert res.status == EvaluationStatus.UNSUPPORTED
        assert res.passed is False

    def test_question_expression_evaluation_not_misidentified_as_equation(self):
        """Review feedback: 'Cho $x=2$. Tính $x+1$' must return UNSUPPORTED, not verify x=2."""
        text = "Cho $x=2$. Tính $x+1$?"
        res_3 = verify_question_math(text, "3")
        assert res_3.status == EvaluationStatus.UNSUPPORTED
        assert res_3.passed is False
        assert res_3.confidence == "rule_only"

        res_2 = verify_question_math(text, "2")
        assert res_2.status == EvaluationStatus.UNSUPPORTED
        assert res_2.passed is False

    def test_no_partial_answers_trailing_tokens(self, monkeypatch):
        """Review feedback: candidate answers with dangling tokens like '2 +' or '2; ?' must fail."""

        def unexpected_process(*args, **kwargs):
            raise AssertionError("Malformed answer must not start CAS.")

        monkeypatch.setattr(
            "app.services.validator.sympy_evaluator.run_with_timeout", unexpected_process
        )
        res_plus = verify_equation_solution("x = 2", "2 +")
        assert res_plus.status == EvaluationStatus.UNSUPPORTED
        assert res_plus.passed is False

        res_qmark = verify_equation_solution("x = 2", "2; ?")
        assert res_qmark.status == EvaluationStatus.UNSUPPORTED
        assert res_qmark.passed is False

    def test_exact_equality_no_fuzzy_threshold(self):
        """Review feedback: equation x = 0 must reject 0.0000000001 (1e-10)."""
        res = verify_equation_solution("x = 0", "0.0000000001")
        assert res.status == EvaluationStatus.FAILED
        assert res.passed is False

    def test_check_result_preserves_status_and_confidence(self):
        """Review feedback: to_check_result() must keep status and confidence for downstream handoff."""
        res = verify_equation_solution("x = 2", "2")
        check_res = res.to_check_result()
        assert check_res.status == "verified"
        assert check_res.confidence == "sympy_verified"

        res_unsupported = verify_equation_solution("x = 2", "2 +")
        check_unsupported = res_unsupported.to_check_result()
        assert check_unsupported.status == "unsupported"
        assert check_unsupported.confidence == "rule_only"

    def test_expression_value_question_with_alternate_wording_returns_unsupported(self):
        """Review feedback: 'Với $x=2$, biểu thức $x+1$ bằng bao nhiêu?' must return UNSUPPORTED."""
        text = "Với $x=2$, biểu thức $x+1$ bằng bao nhiêu?"
        res_3 = verify_question_math(text, "3")
        assert res_3.status == EvaluationStatus.UNSUPPORTED
        assert res_3.passed is False
        assert res_3.confidence == "rule_only"

        res_2 = verify_question_math(text, "2")
        assert res_2.status == EvaluationStatus.UNSUPPORTED
        assert res_2.passed is False

    def test_equation_with_root_selection_or_extra_condition_returns_unsupported(self):
        """
        Review feedback: Questions with root selection conditions (positive/negative,
        inequalities, intervals, extrema) must return UNSUPPORTED regardless of answer.
        """
        # 1. Simple equation without conditions: verified or failed
        eq_simple = "Giải $x^2-1=0$"
        res_corr = verify_question_math(eq_simple, "{-1,1}")
        assert res_corr.status == EvaluationStatus.VERIFIED
        assert res_corr.passed is True
        assert res_corr.confidence == "sympy_verified"

        res_wrong = verify_question_math(eq_simple, "2")
        assert res_wrong.status == EvaluationStatus.FAILED
        assert res_wrong.passed is False
        assert res_wrong.confidence == "sympy_verified"

        # 2. Condition: "nghiệm dương" - both answers '1' and '-1' must return UNSUPPORTED
        q_pos = "Tìm nghiệm dương của phương trình $x^2-1=0$."
        res_pos_1 = verify_question_math(q_pos, "1")
        assert res_pos_1.status == EvaluationStatus.UNSUPPORTED
        assert res_pos_1.passed is False
        assert res_pos_1.confidence == "rule_only"

        res_pos_neg1 = verify_question_math(q_pos, "-1")
        assert res_pos_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_pos_neg1.passed is False
        assert res_pos_neg1.confidence == "rule_only"

        # 3. Condition: "với điều kiện x > 0"
        q_cond1 = "Giải phương trình $x^2-1=0$ với điều kiện $x>0$."
        res_cond1 = verify_question_math(q_cond1, "-1")
        assert res_cond1.status == EvaluationStatus.UNSUPPORTED
        assert res_cond1.passed is False
        assert res_cond1.confidence == "rule_only"

        # 4. Condition: "với x > 0"
        q_cond2 = "Giải phương trình $x^2-1=0$ với $x>0$"
        res_cond2 = verify_question_math(q_cond2, "-1")
        assert res_cond2.status == EvaluationStatus.UNSUPPORTED
        assert res_cond2.passed is False
        assert res_cond2.confidence == "rule_only"

        # 5. Condition: "thuộc khoảng (0; 2)"
        q_interval = "Tìm nghiệm thuộc khoảng (0; 2) của phương trình $x^2-1=0$"
        res_interval = verify_question_math(q_interval, "1")
        assert res_interval.status == EvaluationStatus.UNSUPPORTED
        assert res_interval.passed is False
        assert res_interval.confidence == "rule_only"

        # 6. Condition: "lớn nhất" / "nhỏ nhất"
        q_max = "Tìm nghiệm lớn nhất của phương trình $x^2-1=0$"
        res_max = verify_question_math(q_max, "1")
        assert res_max.status == EvaluationStatus.UNSUPPORTED
        assert res_max.passed is False
        assert res_max.confidence == "rule_only"

        # 7. Preserves status and confidence in to_check_result and to_dict
        check_res = res_pos_1.to_check_result("custom_check")
        assert check_res.status == "unsupported"
        assert check_res.confidence == "rule_only"
        assert check_res.passed is False

        dict_res = res_pos_1.to_dict()
        assert dict_res["status"] == "unsupported"
        assert dict_res["confidence"] == "rule_only"
        assert dict_res["passed"] is False

    def test_latex_supplementary_conditions_return_unsupported(self):
        r"""
        Review feedback (Round 4): LaTeX extra conditions ($x\in(0,2)$, $x>\frac{1}{2}$, $x\ne-1$)
        must return UNSUPPORTED regardless of whether the answer satisfies the condition.
        """
        # 1. Condition: $x \in (0, 2)$
        q_in = r"Giải phương trình $x^2-1=0$ với $x\in(0,2)$"
        res_in_neg1 = verify_question_math(q_in, "-1")
        assert res_in_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_in_neg1.passed is False
        assert res_in_neg1.confidence == "rule_only"

        res_in_pos1 = verify_question_math(q_in, "1")
        assert res_in_pos1.status == EvaluationStatus.UNSUPPORTED
        assert res_in_pos1.passed is False
        assert res_in_pos1.confidence == "rule_only"

        # 2. Condition: $x > \frac{1}{2}$
        q_gt = r"Giải phương trình $x^2-1=0$ với $x>\frac{1}{2}$"
        res_gt_neg1 = verify_question_math(q_gt, "-1")
        assert res_gt_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_gt_neg1.passed is False
        assert res_gt_neg1.confidence == "rule_only"

        res_gt_pos1 = verify_question_math(q_gt, "1")
        assert res_gt_pos1.status == EvaluationStatus.UNSUPPORTED
        assert res_gt_pos1.passed is False
        assert res_gt_pos1.confidence == "rule_only"

        # 3. Condition: $x \ne -1$
        q_ne = r"Giải phương trình $x^2-1=0$ với $x\ne-1$"
        res_ne_neg1 = verify_question_math(q_ne, "-1")
        assert res_ne_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_ne_neg1.passed is False
        assert res_ne_neg1.confidence == "rule_only"

        res_ne_pos1 = verify_question_math(q_ne, "1")
        assert res_ne_pos1.status == EvaluationStatus.UNSUPPORTED
        assert res_ne_pos1.passed is False
        assert res_ne_pos1.confidence == "rule_only"

        # 4. Standard equation without condition: verified for complete set {-1,1}, failed for 2
        q_std = "Giải phương trình $x^2-1=0$"
        res_ok = verify_question_math(q_std, "{-1,1}")
        assert res_ok.status == EvaluationStatus.VERIFIED
        assert res_ok.passed is True
        assert res_ok.confidence == "sympy_verified"

        res_bad = verify_question_math(q_std, "2")
        assert res_bad.status == EvaluationStatus.FAILED
        assert res_bad.passed is False
        assert res_bad.confidence == "sympy_verified"

    def test_conditions_outside_math_delimiters_rejected_by_whitelist(self):
        r"""
        Review feedback (Round 5): Conditions outside math delimiters (ASCII or Unicode,
        placed either before or after equation) must be rejected as UNSUPPORTED.
        """
        # 1. Condition after equation: ', x>0.'
        q_after_ascii = "Giải phương trình $x^2-1=0$, x>0."
        res_after_neg1 = verify_question_math(q_after_ascii, "-1")
        assert res_after_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_after_neg1.passed is False
        assert res_after_neg1.confidence == "rule_only"

        res_after_pos1 = verify_question_math(q_after_ascii, "1")
        assert res_after_pos1.status == EvaluationStatus.UNSUPPORTED
        assert res_after_pos1.passed is False
        assert res_after_pos1.confidence == "rule_only"

        # 2. Condition after equation (Unicode): ', x∈(0,2).'
        q_after_unicode = "Giải phương trình $x^2-1=0$, x∈(0,2)."
        res_uni_neg1 = verify_question_math(q_after_unicode, "-1")
        assert res_uni_neg1.status == EvaluationStatus.UNSUPPORTED
        assert res_uni_neg1.passed is False
        assert res_uni_neg1.confidence == "rule_only"

        res_uni_pos1 = verify_question_math(q_after_unicode, "1")
        assert res_uni_pos1.status == EvaluationStatus.UNSUPPORTED
        assert res_uni_pos1.passed is False
        assert res_uni_pos1.confidence == "rule_only"

        # 3. Condition before equation: 'x>0, giải phương trình $x^2-1=0$'
        q_before_ascii = "x>0, giải phương trình $x^2-1=0$"
        res_before_ascii = verify_question_math(q_before_ascii, "1")
        assert res_before_ascii.status == EvaluationStatus.UNSUPPORTED
        assert res_before_ascii.passed is False
        assert res_before_ascii.confidence == "rule_only"

        # 4. Condition before equation (Unicode): 'x∈(0,2), giải phương trình $x^2-1=0$'
        q_before_unicode = "x∈(0,2), giải phương trình $x^2-1=0$"
        res_before_unicode = verify_question_math(q_before_unicode, "1")
        assert res_before_unicode.status == EvaluationStatus.UNSUPPORTED
        assert res_before_unicode.passed is False
        assert res_before_unicode.confidence == "rule_only"


@pytest.mark.parametrize("expression", ["0", "-9", "x+1", "x-(2-y)", "I+E", "(+3)-(-2)"])
def test_integer_sum_fast_path_matches_strict_latex(expression):
    from sympy import simplify
    from sympy.parsing.latex import parse_latex

    from app.services.validator.sympy_evaluator import _parse_integer_sum

    parsed = _parse_integer_sum(expression)
    assert parsed is not None
    assert simplify(parsed - parse_latex(expression, strict=True)) == 0


@pytest.mark.parametrize("expression", [
    "0.5", "1/2", "2*x", "2x", "xy", "x^2", "x**2", "sin(x)",
    r"\frac{1}{2}", "__import__('os')", "x.y", "True", "x,1", "x+", "0x10", "0b10", "0o10", "1e3", "1E+3",
])
def test_integer_sum_fast_path_leaves_other_syntax_to_existing_parser(expression):
    from app.services.validator.sympy_evaluator import _parse_integer_sum

    assert _parse_integer_sum(expression) is None


def test_cold_equation_validation_checks_answer_without_latex_import():
    code = r"""
import sys
from app.services.validator.worker import _validate_four_tiers
wrong = _validate_four_tiers('Giải phương trình $x+1=3$.', ['9','2','3','4'], 'A', None, 5)
assert any(c.check_name == 'sympy_evaluator' and not c.passed for c in wrong.checks)
assert not wrong.passed
right = _validate_four_tiers('Giải phương trình $x+1=3$.', ['9','2','3','4'], 'B', None, 5)
assert right.passed
assert any(c.check_name == 'sympy_evaluator' and c.passed for c in right.checks)
assert 'sympy.parsing.latex' not in sys.modules
assert 'antlr4' not in sys.modules
"""
    subprocess.run(
        [sys.executable, "-c", code], cwd=Path(__file__).resolve().parents[2],
        check=True, timeout=45,
    )


@pytest.mark.parametrize("expression,expected", [
    ("x^2 - 5x + 6", "x**2 - 5*x + 6"),
    ("-x^2 + 2x - 3", "-x**2 + 2*x - 3"),
    ("2 x ^ 2 - x + 1", "2*x**2 - x + 1"),
    ("x^1+3", "x+3"),
])
def test_integer_quadratic_subset_preserves_expression(expression, expected):
    from sympy import Symbol, sympify

    from app.services.validator.sympy_evaluator import _parse_integer_quadratic
    x = Symbol("x")
    assert _parse_integer_quadratic(expression).equals(sympify(expected, locals={"x": x}))


@pytest.mark.parametrize("expression", [
    "0x10", "0b10", "1e3", "1e+3", "1E-3", "x--2", "x+-2", "𝑥^2", "x^2^2", "x^3", "x^{2}", "x**2",
    "x*y", "xy", "x+y", "sin(x)", "x/2", "1 2x", "x_1", "(x+1)^2",
])
def test_integer_quadratic_other_syntax_keeps_existing_parser(expression):
    from app.services.validator.sympy_evaluator import _parse_integer_quadratic
    assert _parse_integer_quadratic(expression) is None


def test_cold_quadratic_checks_both_answers_without_latex_import():
    code = r"""
import sys
from app.services.validator.worker import _validate_four_tiers
for key, expected in [('A', True), ('B', False)]:
    report = _validate_four_tiers('Tìm nghiệm của phương trình $x^2 - 5x + 6 = 0$', ['2','4','5','7'], key, None, 5)
    check = next(c for c in report.checks if c.check_name == 'sympy_evaluator')
    assert check.passed is expected, report
assert 'sympy.parsing.latex' not in sys.modules
assert 'antlr4' not in sys.modules
"""
    subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).resolve().parents[2], check=True, timeout=45)


@pytest.mark.parametrize("expression", [
    "x^2 - 5x + 6", "-x^2 + 5x - 6", "2x^2-3x+1", "3x-4", "2 x ^ 2 - x + 1",
])
def test_integer_quadratic_matches_strict_latex(expression):
    from sympy.parsing.latex import parse_latex

    from app.services.validator.sympy_evaluator import _parse_integer_quadratic
    fast = _parse_integer_quadratic(expression)
    assert fast is not None
    assert (fast - parse_latex(expression, strict=True)).simplify() == 0


@pytest.mark.parametrize("expression", ["00", "000", "x+00", "x+02", "02x", "00x", "x^2+00", "-2x^2+03x-1"])
def test_leading_zero_tokens_keep_legacy_parser(expression):
    from app.services.validator.sympy_evaluator import _parse_integer_quadratic, _parse_integer_sum

    assert _parse_integer_sum(expression) is None
    assert _parse_integer_quadratic(expression) is None


@pytest.mark.parametrize("expression", ["0x", "10x", "x+0", "x^2+10"])
def test_zero_and_normal_decimal_coefficients_still_use_fast_path(expression):
    from sympy.parsing.latex import parse_latex

    from app.services.validator.sympy_evaluator import _parse_integer_quadratic

    fast = _parse_integer_quadratic(expression)
    assert fast is not None
    assert (fast - parse_latex(expression, strict=True)).simplify() == 0


@pytest.mark.parametrize("answer,expected", [
    (r"\{2,3\}", EvaluationStatus.VERIFIED),
    (r"\{3;2\}", EvaluationStatus.VERIFIED),
    (r"\{2\}", EvaluationStatus.FAILED),
    (r"\{2,4\}", EvaluationStatus.FAILED),
])
def test_complete_solution_set_regression(answer, expected):
    from app.services.validator.sympy_evaluator import _verify_solution_internal
    status, _ = _verify_solution_internal("x^2-5*x+6=0", answer, solution_mode="all_solutions")
    assert status == expected
