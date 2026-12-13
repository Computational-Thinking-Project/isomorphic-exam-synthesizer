"""Key checks that catch the wrong keys found by benchmark run 2026-12-12."""

import pytest

from app.models.generation import CandidatePayload
from app.services.validator.answer_consistency import as_rational, check_answer_consistency
from app.services.validator.answer_solver import judge_answer
from app.services.validator.pipeline import validate_solution
from app.services.validator.worker import _validate_four_tiers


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


LOG = (r"Cho $a, b$ là các số thực dương thỏa mãn $a \neq 1$ và $\log_{a} b = 4$. "
       r"Giá trị của $\log_{a^3}(ab^3)$ là")
INTERSECTION = (r"Biết đường thẳng $y = x + 1$ cắt đồ thị hàm số $y = \frac{2x + 4}{x - 1}$ tại hai điểm phân biệt "
                r"có hoành độ là $x_1, x_2$. Giá trị của tổng $x_1 + x_2$ bằng")


@pytest.mark.parametrize(
    ("question", "options", "key", "expected"),
    [
        # Wrong keys from benchmark runs 2026-12-12 and 2026-12-13.
        (EXP, EXP_OPTIONS, "B", "option A"),
        (r"Nghiệm của phương trình $3^{3x-2} = 3^{x+4}$ là",
         [r"$x = 1$", r"$x = 2$", r"$x = 3$", r"$x = 4$"], "B", "option C"),
        (INTEGRAL, ["9", "10", "8", "11"], "A", "no option matches"),
        (MAXIMUM, ["1", "6", "-6", "-19"], "B", "no option matches"),
        (LOG, [r"$\frac{13}{3}$", r"$\frac{4}{3}$", r"$\frac{10}{3}$", r"$\frac{11}{3}$"], "B", "option A"),
        (INTERSECTION, ["2", "4", "3", "-2"], "B", "option A"),
        (VIETA, ["2", "3", "4", "6"], "D", "option C"),
    ],
)
def test_solver_catches_benchmark_wrong_keys(question, options, key, expected):
    result = judge_answer(question, options, key)
    assert result is not None and not result.passed and expected in result.detail


@pytest.mark.parametrize(
    ("question", "options", "key"),
    [
        (EXP, EXP_OPTIONS, "A"),
        (INTEGRAL, ["6", "10", "8", "11"], "A"),
        (r"Nếu $\int_{0}^{1} f(x) \mathrm{d} x=2$ và $\int_{1}^{3} f(x) \mathrm{d} x=5$ thì $\int_{0}^{3} f(x) \mathrm{d} x$ bằng",
         ["10", "7", "3", "-3"], "B"),
        (r"Nếu $\int_{-1}^{5}f\left(x\right)dx=-3$ thì $\int_{5}^{-1}f\left(x\right)dx$ bằng",
         ["5", "3", "-3", "-5"], "B"),
        (r"Tích phân $\int_{0}^{2} (2x+1) dx$ bằng", ["6", "4", "5", "2"], "A"),
        (MAXIMUM, ["8", "6", "-6", "-19"], "A"),
        (r"Giá trị nhỏ nhất của hàm số $f(x)=x^3-3x^2-9x+10$ trên đoạn $\left[-2; 2\right]$ bằng",
         ["-12", "8", "15", "-2"], "A"),
        (r"Đạo hàm của hàm số $y=x^{-3}$ là:", [r"$y'=-3x^{-4}$", r"$y'=-x^{-4}$", r"$y'=3x^{-2}$", r"$y'=x^{-2}$"], "A"),
        (r"Đạo hàm của hàm số $y=\log_{2}(x-1)$ là",
         [r"$y'=\frac{x-1}{\ln 2}$", r"$y'=\frac{1}{\ln 2}$", r"$y'=\frac{1}{(x-1)\ln 2}$", r"$y'=\frac{1}{x-1}$"], "C"),
        (r"Tiệm cận đứng của đồ thị hàm số $y=\frac{3x-1}{x-2}$ có phương trình là",
         [r"$x=2$", r"$x=-2$", r"$x=3$", r"$x=\frac{1}{2}$"], "A"),
        (r"Tiệm cận ngang của đồ thị hàm số $y=\frac{2x-1}{2x+4}$ là đường thẳng",
         [r"$y=-1$", r"$y=-2$", r"$y=1$", r"$y=2$"], "C"),
        (r"Môđun của số phức $z=3+4i$ bằng", ["7", "25", "5", r"$\sqrt{7}$"], "C"),
        (r"Cho cấp số nhân $(u_n)$ với $u_1=1$ và $u_2=2$. Công bội của cấp số nhân đã cho là",
         ["2", r"$\frac{1}{2}$", "-2", "3"], "A"),
        (r"Gọi $z_1$ và $z_2$ là hai nghiệm phức của phương trình $z^2+z+6=0$. Khi đó $z_1+z_2+z_1z_2$ bằng",
         ["7", "5", "-7", "6"], "B"),
        (LOG, [r"$\frac{13}{3}$", r"$\frac{4}{3}$", r"$\frac{10}{3}$", r"$\frac{11}{3}$"], "A"),
        (r"Hàm số nào sau đây đồng biến trên $\mathbb{R}$?", [r"$y=x^3+x$", r"$y=-x$", r"$y=x^2$", r"$y=\frac{1}{x}$"], "A"),
    ],
)
def test_solver_accepts_correct_keys(question, options, key):
    result = judge_answer(question, options, key)
    assert result is not None and result.passed, result and result.detail


def test_solver_rejects_two_increasing_functions():
    # S15-v3 of run 2026-12-13: (x - 1)^3 + 1 is also increasing on R.
    options = [r"$y=-x^3+x$", r"$y=x^3-3x^2+3x$", r"$y=x^2+1$", r"$y=x^3+5x$"]
    result = judge_answer(r"Hàm số nào sau đây đồng biến trên $\mathbb{R}$?", options, "D")
    assert result is not None and not result.passed and "both correct" in result.detail


def test_solver_rejects_two_correct_options():
    result = judge_answer(EXP, [r"$x = 1$", r"$x = \frac{2}{2}$", r"$x = \frac{1}{2}$", r"$x = 2$"], "A")
    assert result is not None and not result.passed and "both correct" in result.detail


@pytest.mark.parametrize(
    ("question", "options"),
    [
        (r"Tập nghiệm của bất phương trình $2^{2x}<8$ là",
         [r"$(-\infty;\frac{3}{2})$", r"$(\frac{3}{2};+\infty)$", r"$(-\infty;2)$", r"$(0;\frac{3}{2})$"]),
        (r"Cho $\int f(x)dx=-\cos x+C$. Khẳng định nào dưới đây đúng?",
         [r"$f(x)=-\sin x$", r"$f(x)=-\cos x$", r"$f(x)=\sin x$", r"$f(x)=\cos x$"]),
        (r"Có bao nhiêu số nguyên $x$ thoả mãn $(7^x-49)(\log_3^2 x-7\log_3 x+6)<0$?", ["14", "13", "12", "11"]),
    ],
)
def test_solver_does_not_guess_other_families(question, options):
    assert judge_answer(question, options, "A") is None


@pytest.mark.parametrize(
    ("question", "options", "key"),
    [
        # Correct questions whose wording asks something a family does not recompute.
        (r"Đồ thị hàm số $y=\frac{x+1}{x-2}$ có bao nhiêu tiệm cận đứng?", ["0", "1", "2", "3"], "B"),
        (r"Nghiệm lớn nhất của phương trình $x^2-5x+6=0$ là", ["2", "3", "1", "6"], "B"),
        (r"Nghiệm dương của phương trình $x^2-4=0$ là", ["-2", "2", "4", "0"], "B"),
        (r"Cho số phức $z=1+i$. Môđun của số phức $w=2z+1$ bằng", [r"$\sqrt{13}$", r"$\sqrt{2}$", "5", "3"], "A"),
        (r"Hàm số nào sau đây không đồng biến trên $\mathbb{R}$?",
         [r"$y=x^3+x$", r"$y=x$", r"$y=x^2$", r"$y=2x+1$"], "C"),
        (r"Cho cấp số cộng $(u_n)$ có $u_1=2$, $u_2=5$ và công sai $d$. Giá trị $u_4$ bằng", ["11", "3", "14", "8"], "A"),
        (r"Nghiệm nhỏ nhất của phương trình $2^{x^2}=2^{4}$ là", ["-2", "2", "4", "0"], "A"),
    ],
)
def test_solver_ignores_qualified_questions(question, options, key):
    assert judge_answer(question, options, key) is None


def test_solver_reads_ocr_spacing():
    question = r"Đạo hàm của hàm số $y=\log _{2}(x-1)$ là\\"
    options = [r"$y^{\prime}=\frac{x-1}{\ln 2}$.", r"$y^{\prime}=\frac{1}{\ln 2}$.",
               r"$y^{\prime}=\frac{1}{(x-1) \ln 2}$.", r"$y^{\prime}=\frac{1}{x-1}$."]
    result = judge_answer(question, options, "C")
    assert result is not None and result.passed


def test_worker_reports_recomputed_answer():
    report = _validate_four_tiers(EXP, EXP_OPTIONS, "B", None, 5.0)
    recomputed = [check for check in report.checks if check.check_name == "answer_recomputed"]
    assert len(recomputed) == 1 and not recomputed[0].passed
    assert report.passed is False


def test_validate_solution_reports_key_mismatch():
    names = {
        check.check_name: check.passed
        for check in validate_solution(candidate(EXP, EXP_OPTIONS, "B", r"3x = 3 \implies x = 1"))
    }
    assert names["answer_consistency"] is False
    assert names["solution_consistency"] is True  # the model's own key and final_answer still agree
