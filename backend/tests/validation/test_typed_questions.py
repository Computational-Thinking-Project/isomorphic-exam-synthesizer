"""Statement judges, rounding rules and the worker report for the two new question types."""

import asyncio
import time

import pytest

from app.models.generation import Candidate, ShortAnswerDraft, TrueFalseDraft, render_solution
from app.services.validator.logic_checker import check_duplicate_options
from app.services.validator.pipeline import CandidateValidator, validate_solution
from app.services.validator.syntax_checker import check_solution_notes
from app.services.validator.typed_questions import (
    _constant,
    check_arithmetic,
    check_rounding,
    check_worked_solution,
    judge_short_answer,
    judge_statement,
    stem_function,
    validate_typed_question,
)

CUBIC = r"Cho hàm số $y = f(x) = x^3 - 6x^2 + 9x + 1$."
RATIONAL = r"Cho hàm số $y=\dfrac{2x+1}{x-1}$."


@pytest.mark.parametrize("stem,statement,expected", [
    (CUBIC, r"Đạo hàm của hàm số đã cho là $f'(x) = 3x^2 - 12x + 9$.", True),
    (CUBIC, r"Đạo hàm của hàm số đã cho là $f'(x) = 3x^2 - 6x + 9$.", False),
    (CUBIC, r"Phương trình $f'(x) = 0$ có hai nghiệm phân biệt.", True),
    (CUBIC, r"Nghiệm của phương trình $f'(x)=0$ là $x=1$ và $x=4$.", False),
    (CUBIC, r"Hàm số đồng biến trên khoảng $(1;3)$.", False),
    (CUBIC, r"Hàm số nghịch biến trên khoảng $(1;3)$.", True),
    (CUBIC, r"Hàm số đạt cực đại tại $x=1$.", True),
    (CUBIC, r"Hàm số đạt cực đại tại $x=3$.", False),
    (CUBIC, r"Giá trị cực tiểu của hàm số bằng $1$.", True),
    (CUBIC, r"Giá trị nhỏ nhất của hàm số trên đoạn $[0;4]$ bằng $1{,}5$.", False),
    (CUBIC, r"Hàm số có ba điểm cực trị.", False),
    (CUBIC, r"$f(2) = 3$.", True),
    (RATIONAL, r"Đồ thị hàm số có tiệm cận đứng là đường thẳng $x=1$.", True),
    (RATIONAL, r"Đồ thị hàm số có tiệm cận ngang là đường thẳng $y=1$.", False),
    (RATIONAL, r"Hàm số nghịch biến trên $\mathbb{R}$.", False),
    # Outside what the judges model: undecided, never guessed.
    (CUBIC, r"Hàm số không có cực trị.", None),
    (CUBIC, r"Hàm số đồng biến trên khoảng $(1;3)$ và nghịch biến trên khoảng $(3;5)$.", None),
    (CUBIC, r"Đồ thị hàm số cắt trục hoành tại ba điểm.", None),
])
def test_statement_judges(stem, statement, expected):
    assert judge_statement(stem_function(stem), statement) is expected


@pytest.mark.parametrize("stem", [
    r"Cho hàm số $f(x)=x^2$ và $g(x)=2x$.",
    r"Cho hàm số $f(x)=x^2-2mx$ với tham số $m$.",
    r"Cho hàm số $f(x)=x^2$ xác định trên đoạn $[0;1]$.",
    "Cho cấp số cộng.",
])
def test_stems_without_one_plain_function_are_not_judged(stem):
    assert stem_function(stem) is None


@pytest.mark.parametrize("stem,exact,key,status", [
    ("Tính.", r"\frac{3}{2}", "1,5", "verified"),
    ("Tính.", r"1{,}5", "1,50", "verified"),
    ("Tính.", r"\frac{5}{3}", "1,7", "failed"),
    ("(làm tròn kết quả đến hàng phần mười)", r"\frac{5}{3}", "1,7", "verified"),
    ("(làm tròn kết quả đến hàng phần mười)", r"\frac{5}{3}", "1,6", "failed"),
    ("(làm tròn kết quả đến hàng phần trăm)", r"\frac{5}{3}", "1,7", "failed"),
    ("(làm tròn kết quả đến hàng đơn vị)", r"-\frac{5}{2}", "-3", "verified"),
    ("Tính.", "khoảng 2", "2", "inconclusive"),
    ("(làm tròn đến chữ số thập phân thứ hai)", r"\frac{5}{3}", "1,7", "failed"),
    ("(làm tròn đến chữ số thập phân thứ hai)", r"\frac{5}{3}", "1,67", "verified"),
    ("(làm tròn đến chữ số thứ nhất sau dấu phẩy)", r"\frac{5}{3}", "1,7", "verified"),
    ("(làm tròn đến hàng nghìn)", "3625", "4000", "verified"),
    ("(làm tròn đến hàng nghìn)", "3625", "3600", "failed"),
    # The place is missing: never inferred from the key itself.
    ("(làm tròn kết quả)", r"\frac{5}{3}", "1,7", "inconclusive"),
    ("(làm tròn kết quả)", r"\frac{5}{3}", "1,8", "failed"),
])
def test_rounding(stem, exact, key, status):
    assert check_rounding(stem, f"${exact}$", key).status == status


def test_short_answer_is_recomputed():
    stem = r"Giá trị lớn nhất của hàm số $f(x)=x^3-3x$ trên đoạn $[0;2]$ bằng bao nhiêu?"
    assert judge_short_answer(stem, "$2$").status == "verified"
    assert judge_short_answer(stem, "$3$").status == "failed"
    assert judge_short_answer("Có bao nhiêu số nguyên $m$ thỏa mãn?", "$3$") is None


def draft():
    texts = [
        ("Đạo hàm của hàm số đã cho là $f'(x) = 3x^2 - 12x + 9$.", "Đạo hàm của hàm số đã cho là $f'(x) = 3x^2 - 12x$."),
        ("Hàm số đạt cực đại tại $x=1$.", "Hàm số đạt cực đại tại $x=3$."),
        ("Hàm số nghịch biến trên khoảng $(1;3)$.", "Hàm số đồng biến trên khoảng $(1;3)$."),
        ("Đồ thị hàm số cắt trục hoành tại một điểm.", "Đồ thị hàm số cắt trục hoành tại ba điểm."),
    ]
    return TrueFalseDraft.model_validate({"question_text": CUBIC, "statements": [
        {"steps": [{"explanation": "Tính.", "latex": "x"}], "true_text": right, "false_text": wrong, "why_false": "Sai dấu."}
        for right, wrong in texts
    ]})


def report(candidate):
    return validate_typed_question(
        candidate.question_text, candidate.options, candidate.correct_key, candidate.solution.final_answer, None,
    )


def test_true_false_report_names_wrong_and_unchecked_statements():
    good = draft().to_candidate("TTFT")
    assert good.correct_key == "TTFT" and good.kind == "true_false"
    assert "đồng biến" in good.options[2] and "cực đại tại $x=1$" in good.options[1]
    assert [step.explanation for step in good.solution.steps][1:3] == ["Ý b) (Đúng) Tính.", "Ý c) (Sai) Tính. Sai dấu."]
    assert all(check.passed for check in validate_solution(good))
    assert render_solution(good.solution).endswith("Đáp án: a) Đúng, b) Đúng, c) Sai, d) Đúng")
    result = report(good)
    assert result.passed and result.status == "warning"
    assert "ý d)" in next(c.detail for c in result.checks if c.check_name == "answer_unverified")
    mislabelled = draft()
    mislabelled.statements[1].true_text = "Hàm số đạt cực đại tại $x=2$."
    bad = report(mislabelled.to_candidate("TTFT"))
    assert not bad.passed and "ý b)" in bad.errors[0]


def test_duplicate_statements_are_rejected():
    candidate = draft().to_candidate("TTFT")
    candidate.options[1] = candidate.options[0]
    assert "no_duplicates" in {c.check_name for c in report(candidate).checks if not c.passed}


def short(answer, exact, latex):
    return ShortAnswerDraft.model_validate({
        "question_text": r"Tính $\int_0^1 (2x+1)dx$.", "exact_value": exact, "answer": answer,
        "steps": [{"explanation": "Tính.", "latex": latex}],
    })


def test_short_answer_checks_solution_and_key():
    good = short("2", "2", "I = 2").to_candidate()
    assert good.options == [] and all(check.passed for check in validate_solution(good))
    assert report(good).status == "passed"
    assert render_solution(good.solution).endswith("Đáp số: 2")
    assert not all(check.passed for check in validate_solution(short("2", "2", "I = 3").to_candidate()))
    assert not report(short("3", "3", "I = 3").to_candidate()).passed
    rounded = short("1.7", r"\frac{5}{3}", "I = 2").to_candidate()
    assert rounded.correct_key == "1,7"
    assert render_solution(rounded.solution).endswith(r"Đáp số: 1,7 (giá trị chính xác: $\frac{5}{3}$)")
    with pytest.raises(ValueError):
        short("-12,5", "-12{,}5", "I = 1").to_candidate()


@pytest.mark.parametrize(("steps", "wrong"), [
    ([r"s = \int_{0}^{3}|2t^2-8t+6|\,dt = 4"], True),
    ([r"s = \int_{0}^{3}|2t^2-8t+6|\,dt = \frac{16}{3}"], False),
    ([r"S = \int_{\frac{1}{2}}^{1} (3x - 1 - 2x^2) \, dx", r"S = \frac{1}{12} \approx 0{,}08"], True),
    ([r"S = \int_{\frac{1}{2}}^{1} (3x - 1 - 2x^2) \, dx", r"S = \frac{1}{24} \approx 0{,}04"], False),
    ([r"2x - x^2 = 0 \iff x = 0 \lor x = 2", r"u_4 = -16 \cdot \left(-\frac{1}{2}\right)^3 = 2"], False),
])
def test_solution_arithmetic(steps, wrong):
    result = check_arithmetic(steps, time.monotonic() + 30)
    assert (result is not None and result.status == "failed") is wrong


def test_wrong_arithmetic_reports_both_values_for_the_repair():
    result = check_arithmetic([r"\int_{0}^{2} |3t^2 - 8t + 5| \, dt = \frac{7}{3}"], time.monotonic() + 30)
    assert result is not None and "vế trái bằng 62/27, vế phải bằng 7/3" in result.detail
    long = check_arithmetic([r"\int_{0}^{2} |3t^2 - 8t + 5| \, dt = 1" + r"\," * 130], time.monotonic() + 30)
    assert long is not None and len(long.detail) <= 300 and "vế phải bằng 1)" in long.detail


@pytest.mark.parametrize(("formulas", "wrong"), [
    ([r"n > \log_{1{,}07}(1{,}5) \approx 6{,}07"], True),
    ([r"n > \log_{1{,}07}(1{,}5) \approx 5{,}99"], False),
    ([r"t = \frac{\ln 2}{0{,}3} \approx 2{,}31 \text{ giờ}"], False),
    ([r"S = \frac{5}{3} \approx 1{,}6"], False),  # truncated instead of rounded
    ([r"\ln 1{,}5 \approx 0{,}41", r"\frac{0{,}41}{0{,}0677} \approx 5{,}99"], False),  # rounded number reused
    ([r"x \approx 3", r"f(2) \approx 7", r"\pi \approx \frac{22}{7}"], False),
])
def test_approximate_values_are_recomputed(formulas, wrong):
    from app.services.validator.typed_questions import check_approximations

    result = check_approximations(formulas, time.monotonic() + 30)
    assert (result is not None and result.status == "failed") is wrong


@pytest.mark.asyncio
async def test_typed_questions_pass_through_the_real_validation_worker():
    """The checks run in another process, so call it the way generation does."""
    from app.services.validator.pipeline import CandidateValidator

    validator = CandidateValidator(timeout=20)
    try:
        deadline = asyncio.get_running_loop().time() + 90
        good = await validator.validate(draft().to_candidate("TTFT"), deadline=deadline)
        assert not good.failures and "answer_recomputed" in {check.check_name for check in good.checks}
        wrong = short("2", "2", "I = 2")
        wrong.steps[0].explanation = r"Ta có $\log_{1{,}07}(1{,}5) \approx 6{,}07$."
        report = await validator.validate(wrong.to_candidate(), deadline=deadline)
        assert [check.check_name for check in report.failures] == ["solution_arithmetic"]
    finally:
        await validator.aclose()


def test_bounds_apply_to_chosen_data_only():
    """Not to the start of a formula, and not to a statement that is false on purpose."""
    from app.services.validator.rule_checker import check_parameter_bounds

    blueprint = {"requirement": {"variation_policy": {"parameter_domains": [
        {"quantity_ref": "Q_t", "minimum": {"type": "integer", "value": 5}, "maximum": None}]}}}
    for stem in ("Đặt $t = 3^x$.", r"Cho $t = 2\cdot 5$.", "Cho $t = 1/2$.", "Cho $t = 3m$.", "Cho $t = 0{,}5$."):
        assert check_parameter_bounds(stem, blueprint=blueprint).passed, stem
    for stem in ("Cho $t = 3$.", "Cho t = 3, tính giá trị.", r"Cho $t = 12$ và $t = 4 \text{ giờ}$."):
        assert not check_parameter_bounds(stem, blueprint=blueprint).passed, stem
    candidate = draft().to_candidate("TTFT")
    candidate.options[3] = "Giá trị cần tìm là $t = 1$."
    result = validate_typed_question(
        candidate.question_text, candidate.options, candidate.correct_key, candidate.solution.final_answer, blueprint)
    assert "parameter_bounds" not in {check.check_name for check in result.checks if not check.passed}


@pytest.mark.parametrize("formulas", [
    # A value named in one sentence and contradicted in a later one.
    [r"V = \pi \int_{0}^{4} \left((4x)^2 - (x^2)^2\right) dx", r"V = \dfrac{512\pi}{15}"],
    [r"\pi\left(\frac{1}{3} - 2\right) = \frac{5\pi}{3}"],
    [r"3 \cdot 4 = 13"],
])
def test_wrong_solution_values_are_found(formulas):
    check = check_worked_solution(formulas, time.monotonic() + 20)
    assert check is not None and check.check_name == "solution_arithmetic"


@pytest.mark.parametrize("formulas", [
    [r"V = \pi \int_{0}^{4} \left((4x)^2 - (x^2)^2\right) dx", r"V = \dfrac{2048\pi}{15}"],
    [r"400 \cdot 2{,}71828 = 1087{,}3"],
    [r"\log_3 2 + \log_3 4 = \log_3 8"],
])
def test_right_or_rounded_solution_values_pass(formulas):
    assert check_worked_solution(formulas, time.monotonic() + 20) is None


def test_absolute_integrals_are_split_at_the_roots():
    started = time.monotonic()
    assert _constant(r"\int_{0}^{4} |3t^2 - 18t + 24| \, dt") == pytest.approx(24, abs=1e-12)
    assert time.monotonic() - started < 5


def test_self_correcting_solutions_are_rejected():
    assert check_solution_notes(["Ta được $x^2-2x-9=0$ (nhầm hệ số, kiểm tra lại: $x=1$)."]) is not None
    assert check_solution_notes(["Mệnh đề sai do nhầm dấu của đạo hàm.", "Kiểm tra điều kiện: thỏa mãn."]) is None


@pytest.mark.asyncio
async def test_single_choice_solutions_are_recomputed_in_the_real_worker():
    candidate = Candidate.model_validate({
        "question_text": "Tìm giá trị của $P$ trong bài toán đã cho.", "options": ["12", "13", "14", "15"], "correct_key": "B",
        "solution": {"steps": [{"explanation": r"Ta có $P = 3 \cdot 4 = 13$."}], "final_answer": "13", "correct_key": "B"}})
    validator = CandidateValidator(timeout=20)
    try:
        report = await validator.validate(candidate, deadline=asyncio.get_running_loop().time() + 60)
    finally:
        await validator.aclose()
    assert "solution_arithmetic" in {check.check_name for check in report.failures}


def test_pi_values_are_shown_readably_for_the_repair():
    check = check_worked_solution([r"\pi \int_0^4 (16x^2 - x^4) dx = \dfrac{512\pi}{15}"], time.monotonic() + 20)
    assert check is not None and "2048π/15" in check.detail and "512π/15" in check.detail


def test_periodic_solution_families_are_compared_as_sets():
    note = r"\ (k\in\mathbb{Z})$"
    distinct = [r"$x=k\pi" + note, r"$x=\frac{\pi}{2}+k\pi" + note, r"$x=-\frac{\pi}{2}+k2\pi" + note, r"$x=k2\pi" + note]
    assert check_duplicate_options(distinct).passed
    for same in (r"$x=-\frac{\pi}{2}+k\pi, k\in\mathbb{Z}$", r"$x=\pm\frac{\pi}{2}+k2\pi" + note):
        assert check_duplicate_options([*distinct[:2], same, distinct[3]]).status == "failed"
    assert not check_duplicate_options([*distinct[:3], r"$x=\arcsin 3+k2\pi" + note]).passed
