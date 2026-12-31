"""Checks for true/false groups and short answers, run inside the validation worker.

There are no four options to compare with, so the answer checks are different:

- short answer: the rounded key must follow from the exact value, and the exact value
  is recomputed with the question families of `answer_solver`;
- true/false: every statement about the function given in the stem is judged on its own.

A judge returns None for anything it cannot read. Undecided answers are reported as
`answer_unverified` with status "inconclusive": the question is kept, with a warning
that names the statements the teacher has to check.
"""

from __future__ import annotations

import math
import re
import time
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from typing import Any, Callable, Sequence

from app.models.question_type import STATEMENT_LABELS, question_type, short_answer_value

from .answer_solver import (
    CHECK_NAME,
    FAMILIES,
    _bound,
    _function_after,
    _option_value,
    _parse,
    _qualified,
    _same_function,
    _same_number,
    _segments,
    _sp,
    _tidy,
    _x,
)
from .base import CheckResult, ValidationReport
from .logic_checker import normalize_latex_string
from .rule_checker import check_mathematical_invariants, check_parameter_bounds
from .syntax_checker import check_latex_delimiters, check_question_not_empty

UNVERIFIED = "answer_unverified"
ROUNDING = "answer_rounding"
MAX_FUNCTION_OPS = 40
_DECIMAL_COMMA = re.compile(r"(?<=\d)(?:\{,\}|,)(?=\d)")


def _dots(text: str) -> str:
    """Vietnamese decimal comma to the dot the parser reads; intervals use ';'."""
    return _DECIMAL_COMMA.sub(".", text)


def _result(name: str, passed: bool, status: str, detail: str) -> CheckResult:
    return CheckResult(
        check_name=name, passed=passed, status=status, detail=detail,
        errors=[detail] if status == "failed" else [],
    )


# --- short answer --------------------------------------------------------------------

_ROUND = re.compile(r"làm\s*tròn|round", re.IGNORECASE)
_DIGITS = r"chữ\s*số\s*(?:thập\s*phân|(?:ở\s*)?(?:phía\s*)?sau\s*dấu\s*ph[ẩả]y)"


def _decimals(count: str, ordinal: str) -> str:
    """"hai chữ số thập phân", "chữ số thập phân thứ hai", "chữ số thứ hai sau dấu phẩy"."""
    return (rf"\b(?:{count})\s*{_DIGITS}|{_DIGITS}\s*thứ\s*(?:{ordinal})\b"
            rf"|chữ\s*số\s*thứ\s*(?:{ordinal})\s*(?:phía\s*)?sau\s*dấu\s*ph[ẩả]y")


_PLACES: tuple[tuple[str, int], ...] = (
    (r"phần\s*(?:nghìn|ngàn)|" + _decimals("ba|3", "ba|3"), 3),
    (r"phần\s*trăm|" + _decimals("hai|2", "hai|nhì|2"), 2),
    (r"phần\s*(?:mười|chục)|" + _decimals("một|1", "nhất|một|1"), 1),
    (r"hàng\s*đơn\s*vị|số\s*nguyên|hàng\s*đơn", 0),
    (r"hàng\s*chục(?!\s*(?:nghìn|ngàn))", -1),
    (r"hàng\s*trăm(?!\s*(?:nghìn|ngàn))", -2),
    (r"hàng\s*(?:nghìn|ngàn)", -3),
)


def _rounding_places(stem: str) -> int | None:
    match = _ROUND.search(stem)
    if match is None:
        return None
    rule = stem[match.start():].lower()
    return next((places for pattern, places in _PLACES if re.search(pattern, rule)), None)


def _round(value: Any, places: int) -> Fraction:
    exact = Decimal(str(_sp().N(value, 40)))
    return Fraction(exact.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP))


def check_rounding(stem: str, exact_text: str, key: str) -> CheckResult:
    exact = _parse(_dots(exact_text.replace("$", "")))
    if exact is None or getattr(exact, "free_symbols", True) or not getattr(exact, "is_real", False):
        return _result(ROUNDING, False, "inconclusive", "Chưa đọc được giá trị chính xác của đáp số.")
    answer = short_answer_value(key)
    if _same_number(exact, _sp().Rational(answer.numerator, answer.denominator)):
        return _result(ROUNDING, True, "verified", f"Đáp số {key} đúng bằng giá trị chính xác.")
    if _ROUND.search(stem) is None:
        return _result(ROUNDING, False, "failed", f"Đáp số {key} khác giá trị chính xác mà đề không yêu cầu làm tròn.")
    places = _rounding_places(stem)
    if places is None:
        # The key cannot say which place the question asked for.
        if any(_round(exact, place) == answer for _, place in _PLACES):
            return _result(ROUNDING, False, "inconclusive", f"Chưa đọc được đề yêu cầu làm tròn {key} đến hàng nào.")
        return _result(ROUNDING, False, "failed", f"Đáp số {key} không phải giá trị chính xác đã làm tròn.")
    if _round(exact, places) == answer:
        return _result(ROUNDING, True, "verified", f"Đáp số {key} là giá trị chính xác đã làm tròn đúng quy tắc.")
    return _result(ROUNDING, False, "failed", f"Làm tròn giá trị chính xác theo đề không ra {key}.")


def judge_short_answer(stem: str, exact_text: str) -> CheckResult | None:
    """Recompute the exact value with the same families as single-choice questions."""
    text = _tidy(_dots(stem))
    text = re.sub(r"\([^()]*làm\s*tròn[^()]*\)", "", text, flags=re.IGNORECASE).strip()
    text = re.sub(r"\s*bao\s*nhiêu\s*\?*\s*$", "", text, flags=re.IGNORECASE)
    low = re.sub(r"\s+", " ", text).lower()
    if len(text) > 1500 or _qualified(low):
        return None
    for family in FAMILIES:
        try:
            judge = family(text, low)
            verdict = judge(_dots(exact_text)) if judge is not None else None
        except Exception:  # any SymPy surprise means "cannot decide", never a failure
            continue
        if verdict is None:
            continue
        name = family.__name__.lstrip("_")
        if verdict:
            return _result(CHECK_NAME, True, "verified", f"{name}: hệ thống tính lại ra đúng đáp số.")
        return _result(CHECK_NAME, False, "failed", f"{name}: đáp số khác kết quả hệ thống tính lại.")
    return None


# --- true/false ----------------------------------------------------------------------

_INTERVAL = re.compile(r"([(\[])\s*([^;()\[\]]+?)\s*;\s*([^;()\[\]]+?)\s*([)\]])")
# Wording that changes the claim in ways the judges below do not model.
_HEDGED = re.compile(r"không|chỉ|nếu|khi|với\s*mọi|tồn\s*tại|hoặc|ít\s*nhất|nhiều\s*nhất|tham\s*số")
_COUNTS = {"một": 1, "hai": 2, "ba": 3, "bốn": 4, "1": 1, "2": 2, "3": 3, "4": 4}
_POINT = re.compile(r"\s*x\s*=\s*(.+)")
_PRIME = r"(?:'|\^\{?\\prime\}?)"


def _clean_segment(segment: str) -> str:
    return re.sub(r"\\left|\\right|\\,|\\;", "", segment).strip()


def _plain(expression: Any) -> bool:
    """A rational function of x: sign questions about it are decidable and fast."""
    return expression.is_rational_function(_x()) and expression.count_ops() <= MAX_FUNCTION_OPS


def _end(text: str) -> Any | None:
    compact = re.sub(r"\s+", "", text)
    if compact == r"-\infty":
        return -_sp().oo
    if compact in {r"+\infty", r"\infty"}:
        return _sp().oo
    return _bound(text)


def _values(segments: Sequence[str]) -> list[Any] | None:
    result = []
    for segment in segments:
        match = _POINT.fullmatch(segment)
        value = _bound(match.group(1)) if match else None
        if value is None:
            return None
        result.append(value)
    return result


def _odd_roots(expression: Any) -> list[Any] | None:
    """Real points where a rational function changes sign."""
    sp = _sp()
    numerator, denominator = sp.fraction(sp.cancel(sp.together(expression)))
    if not numerator.has(_x()):
        return []
    roots = sp.real_roots(sp.Poly(numerator, _x()), multiple=False)
    return [root for root, count in roots if count % 2 == 1 and denominator.subs(_x(), root) != 0]


def _derivative(f: Any, low: str, segments: list[str]) -> bool | None:
    claims = [m for s in segments if (m := re.fullmatch(rf"(?:f{_PRIME}\s*\(x\)|y{_PRIME})\s*=\s*(.+)", s))]
    if "đạo hàm" not in low or len(claims) != 1 or len(segments) > 2 or "nghiệm" in low:
        return None
    claimed = _parse(claims[0].group(1))
    # "f'(x) = 0" is an equation, not a formula.
    if claimed is None or claimed == 0 or claimed.free_symbols - {_x()}:
        return None
    return _same_function(_sp().diff(f, _x()), claimed)


def _critical_points(f: Any, low: str, segments: list[str]) -> bool | None:
    if "phương trình" not in low or not segments:
        return None
    equation = re.fullmatch(rf"(?:f({_PRIME})?\s*\(x\)|y({_PRIME}))\s*=\s*0", segments[0])
    if not equation or not _plain(f):
        return None
    if re.search(r"dương|âm|đoạn|khoảng|tổng|tích|thuộc", low):
        return None
    sp = _sp()
    target = sp.diff(f, _x()) if equation.group(1) or equation.group(2) else f
    solutions = sp.solveset(target, _x(), sp.S.Reals)
    if not isinstance(solutions, sp.FiniteSet):
        return None
    count = re.search(r"có\s*(?:đúng\s*)?(một|hai|ba|bốn|[1-4])\s*nghiệm(?:\s*(?:thực|phân\s*biệt))*\s*\.?\s*$", low)
    if len(segments) == 1:
        return len(solutions) == _COUNTS[count.group(1)] if count else None
    points = _values(segments[1:])
    if points is None or not re.search(r"nghiệm.{0,40}(?:là|:)", low):
        return None
    return sp.FiniteSet(*points) == solutions


def _monotonic(f: Any, low: str, segments: list[str]) -> bool | None:
    kind = re.search(r"(đồng|nghịch)\s*biến\s*trên\s*(?:mỗi\s*)?(?:khoảng|đoạn|nửa\s*khoảng|\$)", low)
    if not kind or re.search(r"đồng\s*biến.*nghịch\s*biến|nghịch\s*biến.*đồng\s*biến", low) or not _plain(f):
        return None
    sp, x = _sp(), _x()
    if len(segments) != 1:
        return None
    if re.fullmatch(r"\\mathbb\s*\{?\s*R\s*\}?|ℝ", segments[0]):
        low_end, high_end = -sp.oo, sp.oo
    else:
        match = _INTERVAL.fullmatch(segments[0])
        if not match:
            return None
        low_end, high_end = _end(match.group(2)), _end(match.group(3))
    if low_end is None or high_end is None or not low_end < high_end:
        return None
    interval = sp.Interval.open(low_end, high_end)
    denominator = sp.fraction(sp.together(f))[1]
    if denominator.has(x) and sp.solveset(denominator, x, interval) != sp.S.EmptySet:
        return False
    slope = sp.diff(f, x)
    if slope == 0:
        return False
    wrong = slope < 0 if kind.group(1) == "đồng" else slope > 0
    return sp.solveset(wrong, x, sp.S.Reals).intersect(interval) == sp.S.EmptySet


def _local_extremum(f: Any, low: str, segments: list[str]) -> bool | None:
    if "cực" not in low or not _plain(f):
        return None
    sp, x = _sp(), _x()
    slope = sp.diff(f, x)
    turning = _odd_roots(slope)
    if turning is None:
        return None
    count = re.search(r"có\s*(?:đúng\s*)?(một|hai|ba|bốn|[1-4])\s*(?:điểm\s*)?cực\s*trị\s*\.?\s*$", low)
    if count and not segments:
        return len(turning) == _COUNTS[count.group(1)]
    kind = re.search(r"cực\s*(đại|tiểu)", low)
    if not kind or re.search(r"cực\s*đại.*cực\s*tiểu|cực\s*tiểu.*cực\s*đại", low) or len(segments) != 1:
        return None
    curvature = sp.diff(slope, x)
    found = []
    for point in turning:
        bend = curvature.subs(x, point)
        if bend == 0:
            return None
        if (bend < 0) == (kind.group(1) == "đại"):
            found.append(point)
    at = _POINT.fullmatch(segments[0])
    if at and re.search(r"cực\s*(?:đại|tiểu)\s*tại|điểm\s*cực\s*(?:đại|tiểu)", low):
        claimed = _bound(at.group(1))
        if claimed is None:
            return None
        return any(_same_number(point, claimed) for point in found)
    if re.search(r"giá\s*trị\s*cực\s*(?:đại|tiểu)", low) and re.search(r"(?:bằng|là)\s*\$", low):
        claimed = _option_value(segments[0])
        if claimed is None or claimed.free_symbols or len(found) > 1:
            return None
        return any(_same_number(f.subs(x, point), claimed) for point in found)
    return None


def _global_extremum(f: Any, low: str, segments: list[str]) -> bool | None:
    kind = re.search(r"giá\s*trị\s*(lớn|nhỏ)\s*nhất", low)
    if not kind or not _plain(f) or not re.search(r"trên\s*(?:đoạn\s*)?\$.*(?:bằng|là)\s*\$", low):
        return None
    intervals = [m for s in segments if (m := _INTERVAL.fullmatch(s))]
    others = [s for s in segments if not _INTERVAL.fullmatch(s) and not re.fullmatch(r"f\s*\(x\)|y", s)]
    if len(intervals) != 1 or len(others) != 1:
        return None
    left, a_text, b_text, right = intervals[0].groups()
    a, b = _bound(a_text), _bound(b_text)
    claimed = _option_value(others[0])
    if (left, right) != ("[", "]") or a is None or b is None or not a < b or claimed is None or claimed.free_symbols:
        return None
    sp, x = _sp(), _x()
    interval = sp.Interval(a, b)
    denominator = sp.fraction(sp.together(f))[1]
    if denominator.has(x) and sp.solveset(denominator, x, interval) != sp.S.EmptySet:
        return None
    critical = sp.solveset(sp.diff(f, x), x, interval)
    if not isinstance(critical, (sp.FiniteSet, type(sp.S.EmptySet))):
        return None
    values = [f.subs(x, point) for point in (a, b, *critical)]
    best = sp.Max(*values) if kind.group(1) == "lớn" else sp.Min(*values)
    return _same_number(best, claimed)


def _point_value(f: Any, low: str, segments: list[str]) -> bool | None:
    if len(segments) != 1:
        return None
    match = re.fullmatch(rf"f({_PRIME})?\s*\(([^()x]+)\)\s*=\s*([^=<>]+)", segments[0])
    # Only a bare claim such as "Ta có f(2) = 3."
    if not match or len(re.sub(r"\$[^$]*\$", "", low).split()) > 3:
        return None
    at, claimed = _bound(match.group(2)), _bound(match.group(3))
    if at is None or claimed is None:
        return None
    function = _sp().diff(f, _x()) if match.group(1) else f
    return _same_number(function.subs(_x(), at), claimed)


def _asymptote(f: Any, low: str, segments: list[str]) -> bool | None:
    kind = re.search(r"tiệm\s*cận\s*(đứng|ngang)", low)
    if not kind or not _plain(f) or len(segments) != 1 or low.count("tiệm") != 1:
        return None
    match = re.fullmatch(r"\s*([xy])\s*=\s*(.+)", segments[0])
    if not match or (match.group(1) == "x") != (kind.group(1) == "đứng"):
        return None
    claimed = _bound(match.group(2))
    if claimed is None:
        return None
    sp, x = _sp(), _x()
    if kind.group(1) == "ngang":
        found = [v for v in (sp.limit(f, x, sp.oo), sp.limit(f, x, -sp.oo)) if v.is_finite]
    else:
        denominator = sp.fraction(sp.cancel(sp.together(f)))[1]
        if not denominator.has(x):
            return False
        found = list(sp.real_roots(sp.Poly(denominator, x)))
    return any(_same_number(value, claimed) for value in found)


STATEMENT_JUDGES: tuple[Callable[[Any, str, list[str]], "bool | None"], ...] = (
    _derivative, _critical_points, _monotonic, _global_extremum, _local_extremum, _asymptote, _point_value,
)


def judge_statement(function: Any, statement: str) -> bool | None:
    text = _tidy(_dots(statement))
    low = re.sub(r"\s+", " ", text).lower()
    if _HEDGED.search(low):
        return None
    segments = [_clean_segment(s) for s in _segments(text)]
    # A mention of the function itself carries no claim.
    segments = [s for s in segments if not re.fullmatch(r"(?:y\s*=\s*)?f\s*\(x\)|y", s)]
    for judge in STATEMENT_JUDGES:
        try:
            verdict = judge(function, low, segments)
        except Exception:  # cannot decide, never a failure
            continue
        if verdict is not None:
            return bool(verdict)
    return None


def stem_function(stem: str) -> Any | None:
    """The single explicit function of x that the stem introduces."""
    text = _tidy(_dots(stem))
    claims = []
    for segment in _segments(text):
        segment = re.sub(r"^\s*y\s*=\s*f\s*\(x\)\s*=", "y =", _clean_segment(segment))
        if re.match(r"\s*(?:y|[f-h]\s*\(x\))\s*=", segment):
            claims.append(segment)
    # A restriction on x or a second function changes what the statements mean.
    if len(claims) != 1 or re.search(r"tham\s*số|trên\s*(?:đoạn|khoảng|nửa)|với\s*\$?\s*x", text.lower()):
        return None
    function = _function_after(f"${claims[0]}$")
    return function if function is not None and function.free_symbols == {_x()} else None


def judge_statements(stem: str, statements: Sequence[str], key: str, budget: float = 6.0) -> list[CheckResult]:
    deadline = time.monotonic() + budget
    try:
        function = stem_function(stem)
    except Exception:
        function = None
    wrong: list[str] = []
    confirmed: list[str] = []
    unknown: list[str] = []
    for label, statement, truth in zip(STATEMENT_LABELS, statements, key, strict=True):
        verdict = None
        if function is not None and time.monotonic() < deadline:
            verdict = judge_statement(function, statement)
        (unknown if verdict is None else confirmed if verdict == (truth == "T") else wrong).append(label)
    checks = []
    if wrong:
        checks.append(_result(CHECK_NAME, False, "failed", f"Kết luận của ý {_labels(wrong)} ngược với kết quả tính lại."))
    elif confirmed:
        checks.append(_result(CHECK_NAME, True, "verified", f"Hệ thống đã tính lại và xác nhận ý {_labels(confirmed)}."))
    if unknown:
        checks.append(_result(
            UNVERIFIED, False, "inconclusive", f"Hệ thống chưa tự kiểm được ý {_labels(unknown)}. Hãy kiểm tra trước khi duyệt.",
        ))
    return checks


def _labels(labels: Sequence[str]) -> str:
    return ", ".join(f"{label})" for label in labels)


# --- worker entry --------------------------------------------------------------------


def _statements_differ(statements: Sequence[str]) -> CheckResult:
    seen = {" ".join(normalize_latex_string(text).split()).rstrip(".").lower() for text in statements}
    if len(seen) == len(statements):
        return _result("no_duplicates", True, "verified", "Bốn mệnh đề khác nhau.")
    return _result("no_duplicates", False, "failed", "Có mệnh đề bị trùng nội dung.")


# --- arithmetic of the worked steps ---------------------------------------------------

ARITHMETIC = "solution_arithmetic"
# Anything that is not a plain chain of equalities is left alone.
_NOT_EQUALITY = re.compile(r"\\(?:neq?|leq?|geq?|in|pm|mp|sim|simeq|equiv|dots|ldots|cdots)\b|[<>≠]|\\\\|\\begin")
_CHAIN_BREAK = re.compile(
    r"\\(?:Rightarrow|Leftrightarrow|Longrightarrow|Longleftrightarrow|approx|implies|iff|to|lor|vee|land|wedge|quad|qquad|text\s*\{[^{}]*\})|(?<!\\)(?:[;≈]|,\s)"
)


# "\\log_3 2 + 1" reads as log(2 + 1) unless a bare numeric argument is bracketed.
_BARE_ARGUMENT = re.compile(r"(\\(?:log|ln)\s*(?:_\s*(?:\{[^{}]*\}|\w))?)\s*(\d+(?:\.\d+)?)(?![\d.]|\s*[\^(])")


def _split_absolute(integral: Any) -> Any:
    """Integrate |p(x)| between the roots of p: quadrature across a corner is slow and inexact."""
    sp = _sp()
    if len(integral.limits) != 1 or len(integral.limits[0]) != 3 or not integral.has(sp.Abs):
        return integral
    variable, low, high = integral.limits[0]
    if not (low.is_real and high.is_real and low < high):
        return integral
    points = {low, high}
    for inner in (term.args[0] for term in integral.function.atoms(sp.Abs)):
        if not inner.is_polynomial(variable) or inner.free_symbols != {variable}:
            return integral
        points.update(root for root in sp.real_roots(sp.Poly(inner, variable)) if low < root < high)
    ordered = sorted(points)
    return sum(sp.Integral(
        integral.function.replace(sp.Abs, lambda inner, at=(a + b) / 2: inner if inner.subs(variable, at) >= 0 else -inner),
        (variable, a, b)) for a, b in zip(ordered, ordered[1:]))


def _constant(text: str) -> float | None:
    """Numeric value of a closed expression, definite integrals included."""
    text = re.sub(r"\\left|\\right|\\[,;!:]", " ", text).strip()
    text = re.sub(r"\\(?:mathrm|operatorname)\s*\{d\}|\\mathrm\s*d", "d", text)
    # "|_0^3" evaluates an antiderivative, and "f(2)" or "u_{10}" name a value of the stem.
    if not text or re.search(r"\|\s*_|\\bigg?|\\Bigg?|[A-Za-z]\s*(?:'|_)|\b[A-Za-z]\s*\(", re.sub(r"\\[A-Za-z]+", "", text)):
        return None
    expression = _parse(_BARE_ARGUMENT.sub(r"\1(\2)", text))
    if expression is None or getattr(expression, "free_symbols", True):
        return None
    integrals = expression.atoms(_sp().Integral)
    if integrals:
        expression = expression.xreplace({integral: _split_absolute(integral) for integral in integrals})
    value = complex(_sp().N(expression, 20))
    if value != value or abs(value) == float("inf") or abs(value.imag) > 1e-12:
        return None
    return value.real


def _closed_sides(part: str) -> list[tuple[str, float]]:
    sides = []
    for side in part.split("="):
        try:
            value = _constant(side.strip())
        except Exception:  # cannot read this side
            value = None
        if value is not None:
            sides.append((side.strip(), value))
    return sides


def _shown(value: float) -> str:
    """A value the model can use to repair the step: a short fraction if there is one."""
    for unit, name in ((1.0, ""), (math.pi, "π")):
        fraction = Fraction(value / unit).limit_denominator(200)
        if abs(float(fraction) * unit - value) <= 1e-9 * max(1.0, abs(value)):
            top = f"{fraction.numerator}{name}"
            return top if fraction.denominator == 1 else f"{top}/{fraction.denominator}"
    return f"khoảng {value:.4g}"  # integrals of |f| are computed numerically


_RELATION = re.compile(r"(\\approx|≈)|\\(?:neq?|leq?|geq?|leqslant|geqslant|Rightarrow|Leftrightarrow|iff|implies)\b|[=<>≠]")
_DECIMAL = re.compile(r"\d+\.\d+")
_PLAIN_NUMBER = re.compile(r"-?\d+(?:\.(\d+))?")


def check_approximations(formulas: Sequence[str], deadline: float) -> CheckResult | None:
    """Recompute "a \\approx 6.07" for a closed a; None when nothing is wrong or readable.

    The right side must be within one unit of its last digit. A left side that reuses an
    already rounded number is skipped: its error depends on the unrounded value.
    """
    rounded: set[str] = set()
    for latex in formulas:
        if len(latex) > 600 or not re.search(r"\\approx|≈", latex):
            continue
        text = re.sub(r"\\(?:text|mathrm)\s*\{[^{}]*\}", " ", _dots(latex))
        relations = list(_RELATION.finditer(text))
        starts = [0, *(match.end() for match in relations)]
        ends = [*(match.start() for match in relations), len(text)]
        sides = [text[a:b].strip(" .,;") for a, b in zip(starts, ends, strict=True)]
        for index, relation in enumerate(relations):
            if relation.group(1) is None:
                continue
            if time.monotonic() > deadline:
                return None
            left, right = sides[index], sides[index + 1]
            reused = bool(rounded.intersection(_DECIMAL.findall(left)))
            rounded.update(_DECIMAL.findall(right))
            number = _PLAIN_NUMBER.fullmatch(right)
            try:
                value = _constant(left) if number and not reused else None
            except Exception:  # cannot read this side
                value = None
            if number is None or value is None:
                continue
            tolerance = 10.0 ** -len(number.group(1) or "")
            if abs(value - float(right)) > tolerance * (1 + 1e-9):
                return _result(
                    ARITHMETIC, False, "failed",
                    f"Giá trị gần đúng sai trong lời giải: {left[:150]} bằng khoảng {value:.6g}, không phải {right}.",
                )
    return None


def _rounding_slack(left: str, right: str) -> float:
    """Decimals written after "=" are often rounded: allow one unit of the last digit shown."""
    shown = [number for side in (left, right) if (number := _PLAIN_NUMBER.fullmatch(side))]
    digits = [len(number.group(1) or "") for number in shown]
    return 10.0 ** -min(digits) if digits and _DECIMAL.search(left + " " + right) else 0.0


def check_arithmetic(steps: Sequence[str], deadline: float) -> CheckResult | None:
    """Recompute every closed "a = b" in the steps; None when nothing is wrong or readable.

    An integral named in one step ("S = \\int ...") must also match a later "S = 1/12".
    """
    integrals: dict[str, tuple[str, float]] = {}
    for latex in steps:
        if len(latex) > 600:
            continue
        for part in _CHAIN_BREAK.split(_dots(latex)):
            if "=" not in part or _NOT_EQUALITY.search(part):
                continue
            if time.monotonic() > deadline:
                return None
            sides = _closed_sides(part)
            name = part.split("=")[0].strip()
            if re.fullmatch(r"[A-Z]", name) and sides:
                if name in integrals:
                    sides.insert(0, integrals[name])
                elif "\\int" in part:
                    integrals[name] = sides[0]
            for (left, a), (right, b) in zip(sides, sides[1:]):
                # Numeric integration of |f| is only good to a few digits.
                tolerance = 1e-3 if "\\int" in left + right else 1e-6
                if abs(a - b) > max(tolerance * max(1.0, abs(a), abs(b)), _rounding_slack(left, right) * (1 + 1e-9)):
                    values = f" (vế trái bằng {_shown(a)}, vế phải bằng {_shown(b)})."
                    claim = f"Phép tính sai trong lời giải: {left} = {right}"
                    return _result(ARITHMETIC, False, "failed", claim[:300 - len(values)] + values)
    return None


def check_worked_solution(formulas: Sequence[str], deadline: float) -> CheckResult | None:
    """The closed calculations of a solution, wherever the model wrote them."""
    result = check_arithmetic(formulas, deadline)
    return result if result is not None else check_approximations(formulas, deadline)


def validate_typed_question(
    question_text: str, options: list[str], correct_key: str, final_answer: str,
    blueprint: dict[str, Any] | None, steps: Sequence[str] = (), formulas: Sequence[str] = (),
) -> ValidationReport:
    deadline = time.monotonic() + 7.0
    kind = question_type(options, correct_key)
    checks = [
        check_question_not_empty(question_text),
        check_latex_delimiters(question_text, field_name="question_text"),
        *(check_latex_delimiters(text, field_name=f"statement_{label}")
          for label, text in zip(STATEMENT_LABELS if options else "", options, strict=True)),
        # Statements state results, some of them false on purpose; only the stem holds chosen data.
        check_parameter_bounds(question_text=question_text, blueprint=blueprint),
        check_mathematical_invariants(question_text=question_text, options=options, blueprint=blueprint),
    ]
    if kind == "true_false":
        checks += [_statements_differ(options), *judge_statements(question_text, options, correct_key)]
    else:
        checks.append(check_rounding(question_text, final_answer, correct_key))
        recomputed = judge_short_answer(question_text, final_answer)
        # A failed CheckResult is falsy, so test for None explicitly.
        checks.append(recomputed if recomputed is not None else _result(
            UNVERIFIED, False, "inconclusive", "Hệ thống chưa tự giải lại được câu này. Hãy kiểm tra đáp số trước khi duyệt.",
        ))
    arithmetic = check_worked_solution([*steps, *formulas], deadline)
    if arithmetic is not None:
        checks.append(arithmetic)
    errors = [error for check in checks if not check.passed and check.status != "inconclusive"
              for error in (check.errors or [check.detail or check.check_name])]
    return ValidationReport(
        passed=not errors, status="failed" if errors else "passed" if all(c.passed for c in checks) else "warning",
        checks=checks, errors=errors,
    )
