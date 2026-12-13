"""Key checks that catch the wrong keys found by benchmark run 2026-12-12."""

import pytest

from app.models.generation import CandidatePayload
from app.services.validator.answer_consistency import as_rational, check_answer_consistency
from app.services.validator.answer_recompute import check_answer_recomputed
from app.services.validator.pipeline import validate_solution


def candidate(question: str, options: list[str], key: str, *steps: str, final: str | None = None) -> CandidatePayload:
    return CandidatePayload(
        question_text=question,
        options=options,
        correct_key=key,
        solution={
            "correct_key": key,
            "final_answer": final or options["ABCD".index(key)],
            "steps": [{"explanation": f"Bước {i}.", "latex": latex} for i, latex in enumerate(steps, 1)],
        },
    )


EXP = r"Nghiệm của phương trình $5^{4x-2} = 5^{x+1}$ là"
EXP_OPTIONS = [r"$x = 1$", r"$x = \frac{1}{3}$", r"$x = \frac{1}{2}$", r"$x = 2$"]
VIETA = (r"Biết đường thẳng $y = x + 1$ cắt đồ thị hàm số $y = \frac{3x - 1}{x - 2}$ tại hai điểm phân biệt "
         r"có hoành độ là $x_{1}, x_{2}$. Tổng $x_{1} + x_{2}$ bằng")
INTEGRAL = (r"Nếu $\int_{0}^{4}f\left(x\right)dx=5$ thì $\int_{0}^{4}\left[2f\left(x\right)-1\right]dx$ bằng")
MAXIMUM = r"Tìm giá trị lớn nhất của hàm số $f(x) = 2x^3 - 3x^2 - 12x + 1$ trên đoạn $\left[-1; 3\right]$."


@pytest.mark.parametrize(
    ("text", "value"),
    [("6", 6), ("$-7$", -7), (r"$x = \frac{1}{3}$", "1/3"), (r"$-\frac{5}{2}$", "-5/2"), ("2,5", "5/2")],
)
def test_as_rational_reads_plain_numbers(text, value):
    from fractions import Fraction
    assert as_rational(text) == Fraction(value)


@pytest.mark.parametrize("text", [r"$(-\infty;2)$", r"$\sqrt{5}$", r"$\mathbb{R}$", "x^2", r"$\{1;2\}$"])
def test_as_rational_rejects_other_forms(text):
    assert as_rational(text) is None


def test_solution_value_keyed_to_another_option_fails():
    # S11-v2: the solution reaches x = 1 (option A) but keys B.
    result = check_answer_consistency(candidate(EXP, EXP_OPTIONS, "B", "4x - 2 = x + 1", r"3x = 3 \implies x = 1"))
    assert result is not None and not result.passed
    assert "option A" in result.detail and "correct_key is B" in result.detail


def test_solution_value_missing_from_options_fails():
    # S26-v1: the solution reaches 5, which is none of the options.
    result = check_answer_consistency(candidate(
        r"Với $\log_a b = 3$, giá trị của $\log_{a^2}(ab^3)$ bằng",
        [r"$\frac{5}{2}$", "2", "4", r"$\frac{7}{2}$"], "D", r"\frac{1}{2}(1 + 3 \cdot 3) = 5",
    ))
    assert result is not None and not result.passed and "none of the four" in result.detail


def test_vieta_sum_keyed_wrong_fails():
    # S27-v2: x_1 + x_2 = 4 is option C, keyed D.
    result = check_answer_consistency(candidate(VIETA, ["2", "3", "4", "6"], "D", "x^2 - 4x - 1 = 0", "x_1 + x_2 = 4"))
    assert result is not None and not result.passed


def test_consistent_solution_passes():
    result = check_answer_consistency(candidate(EXP, EXP_OPTIONS, "A", r"3x = 3 \implies x = 1"))
    assert result is not None and result.passed and result.status == "verified"


@pytest.mark.parametrize(
    "last_step",
    [
        "x^2 - 2x - 3 = 0",                 # an equation, not a result
        "f(-1) = 8, f(2) = -19",            # several results in one step
        r"x \geq 2",                        # inequality
        r"\lim_{x\to 2^{\pm}} y = \pm\infty",
    ],
)
def test_consistency_does_not_guess(last_step):
    assert check_answer_consistency(candidate(EXP, EXP_OPTIONS, "B", last_step)) is None


def test_consistency_skips_non_numeric_options():
    options = [r"$(-\infty;\frac{3}{2})$", r"$(\frac{3}{2};+\infty)$", r"$(-\infty;2)$", r"$(0;\frac{3}{2})$"]
    assert check_answer_consistency(candidate(r"Tập nghiệm của $2^{2x}<8$ là", options, "A", "x = 1")) is None


@pytest.mark.parametrize(
    ("question", "options", "key", "expected"),
    [
        (EXP, EXP_OPTIONS, "B", "option A"),                                         # S11-v2
        (r"Nghiệm của phương trình $3^{3x-2} = 3^{x+4}$ là",
         [r"$x = 1$", r"$x = 2$", r"$x = 3$", r"$x = 4$"], "B", "option C"),       # S11-v3
        (INTEGRAL, ["9", "10", "8", "11"], "A", "none of the four"),               # S01-v2
        (MAXIMUM, ["1", "6", "-6", "-19"], "B", "none of the four"),               # S13-v2
    ],
)
def test_recompute_catches_benchmark_wrong_keys(question, options, key, expected):
    result = check_answer_recomputed(candidate(question, options, key, "x = 0"))
    assert result is not None and not result.passed and expected in result.detail


@pytest.mark.parametrize(
    ("question", "options", "key"),
    [
        (EXP, EXP_OPTIONS, "A"),
        (INTEGRAL, ["6", "10", "8", "11"], "A"),
        (r"Nếu $\int_{1}^{3}f\left(x\right)dx=6$ thì $\int_{1}^{3}\left[\frac{1}{2}f\left(x\right)+3\right]dx$ bằng",
         ["9", "6", "12", "3"], "A"),
        (MAXIMUM, ["8", "6", "-6", "-19"], "A"),
        (r"Giá trị nhỏ nhất của hàm số $f(x)=x^3-3x^2-9x+10$ trên đoạn $\left[-2; 2\right]$ bằng",
         ["-12", "8", "15", "-2"], "A"),
    ],
)
def test_recompute_accepts_correct_keys(question, options, key):
    result = check_answer_recomputed(candidate(question, options, key, "x = 0"))
    assert result is not None and result.passed


def test_recompute_ignores_other_stems():
    question = r"Đạo hàm của hàm số $y=x^{-3}$ là:"
    options = [r"$-3x^{-4}$", r"$-x^{-4}$", r"$3x^{-2}$", r"$x^{-2}$"]
    assert check_answer_recomputed(candidate(question, options, "A", "y' = -3x^{-4}")) is None


def test_validate_solution_reports_key_mismatch():
    names = {
        check.check_name: check.passed
        for check in validate_solution(candidate(EXP, EXP_OPTIONS, "B", r"3x = 3 \implies x = 1"))
    }
    assert names["answer_consistency"] is False
    assert names["answer_recomputed"] is False
    assert names["solution_consistency"] is True  # the model's own key and final_answer still agree
