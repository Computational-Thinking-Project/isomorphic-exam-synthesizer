"""Recompute the answer of common question families and judge the designated key.

The four-tier CAS (`sympy_evaluator`) only verifies single-equation stems with a
fixed wording and routes every calculus or complex-number stem to rule fallback,
so a wrong key passed validation (benchmark 2026-12-12: 7 of 59 variants).

This module recognises a question family from the stem, computes what the answer
must be, and checks the designated option against it. It runs inside the
isolated validation worker (see `worker.py`), so SymPy work is bounded by the
worker's timeout. Every family returns None when the stem, a formula or an
option is outside what it can parse; None adds nothing to the report, so an
unrecognised question is never blocked.

Families:
- equation root: "nghiệm của phương trình $...=...$" (real, or complex when the stem says so)
- explicit definite integral: "$\\int_a^b g(x)dx$ bằng"
- integral linearity from known integrals of f: "$\\int_a^b f(x)dx = v$ ... $\\int_p^q [k f(x) + c]dx$"
- derivative: "đạo hàm của hàm số $y = g(x)$"
- maximum or minimum on a closed interval: "giá trị lớn nhất của hàm số $f(x) = g$ trên đoạn $[a;b]$"
- vertical or horizontal asymptote: "tiệm cận đứng/ngang của đồ thị hàm số $y = g$"
- modulus of a complex number: "môđun của số phức $z = a + bi$"
- logarithm value under a condition: "$\\log_a b = v$ ... giá trị của $E(a, b)$"
- sequences: common ratio or difference from u_1, u_2, and u_k from a formula for u_n
- which function is increasing or decreasing on R (polynomial or rational options)
- symmetric expressions of two roots: x_1 + x_2 of an intersection, z_1 z_2 of a quadratic
"""

from __future__ import annotations

import re
from typing import Any, Callable, Sequence

from .base import CheckResult
from .sympy_evaluator import parse_to_sympy

CHECK_NAME = "answer_recomputed"
MAX_FORMULA = 160
_SEGMENT = re.compile(r"\$([^$]+)\$")
_TOLERANCE = 1e-9

Judge = Callable[[str], "bool | None"]


def _sp():  # lazy import keeps module import cheap
    import sympy

    return sympy


def _x():
    return _sp().Symbol("x")


def _segments(stem: str) -> list[str]:
    return [s.strip() for s in _SEGMENT.findall(stem)]


def _parse(text: str, *, complex_unit: bool = False) -> Any | None:
    """Parse LaTeX into SymPy with e -> E and, when asked, i -> I; None on anything odd."""
    text = text.strip().rstrip(".").strip()
    if not text or len(text) > MAX_FORMULA:
        return None
    # "\\pi (a - b)" is a product, not a function named pi.
    expr, error = parse_to_sympy(re.sub(r"\\pi\s*(?=\(|\\left\s*\()", r"\\pi \\cdot ", text))
    if expr is None or error:
        return None
    sp = _sp()
    replacements = {}
    for symbol in getattr(expr, "free_symbols", set()):
        if symbol.name == "e":
            replacements[symbol] = sp.E
        elif symbol.name == "pi":
            replacements[symbol] = sp.pi
        elif symbol.name == "i" and complex_unit:
            replacements[symbol] = sp.I
        elif symbol.name == "x":
            replacements[symbol] = _x()
    return expr.xreplace(replacements) if replacements else expr


def _option_value(option: str, *, complex_unit: bool = False) -> Any | None:
    """Strip "$", "x =", "y' =", "f'(x) =" from an option and parse it."""
    text = option.replace("$", "").strip().rstrip(".").strip()
    text = re.sub(r"^(?:[a-zA-Z](?:'|\^\{?\\prime\}?)?(?:\(x\))?|[a-zA-Z]_\{?\w+\}?)\s*=\s*", "", text)
    if "=" in text or not text:
        return None
    return _parse(text, complex_unit=complex_unit)


def _same_number(a: Any, b: Any) -> bool | None:
    sp = _sp()
    try:
        diff = sp.nsimplify(a - b) if not (a - b).free_symbols else None
        if diff is None:
            return None
        if diff == 0:
            return True
        value = complex(sp.N(diff, 30))
        return abs(value) < _TOLERANCE
    except (TypeError, ValueError, ArithmeticError):
        return None


def _same_function(f: Any, g: Any) -> bool | None:
    """Compare two functions of x at sample points inside both domains."""
    sp = _sp()
    x = _x()
    if (f.free_symbols | g.free_symbols) - {x}:
        return None
    agree = 0
    for point in (sp.Rational(23, 10), sp.Rational(37, 10), sp.Rational(51, 10), sp.Rational(-13, 10)):
        try:
            a, b = complex(sp.N(f.subs(x, point), 30)), complex(sp.N(g.subs(x, point), 30))
        except (TypeError, ValueError, ArithmeticError):
            continue
        if any(v != v or abs(v) == float("inf") for v in (a, b)) or abs(a.imag) > 1e-12 or abs(b.imag) > 1e-12:
            continue
        if abs(a - b) > 1e-7 * max(1.0, abs(a)):
            return False
        agree += 1
    return True if agree >= 2 else None


def _number_judge(expected: Any, complex_unit: bool = False) -> Judge | None:
    if expected is None or not hasattr(expected, "free_symbols") or expected.free_symbols:
        return None
    if not complex_unit and getattr(expected, "is_real", None) is False:
        return None

    def judge(option: str) -> bool | None:
        value = _option_value(option, complex_unit=complex_unit)
        if value is None or value.free_symbols:
            return None
        return _same_number(value, expected)

    return judge


# --- families ------------------------------------------------------------------------


def _equation(stem: str, low: str) -> Judge | None:
    if "phương trình" not in low or "nghiệm" not in low:
        return None
    if re.search(r"tập\s*nghiệm|số\s*nghiệm|tổng|tích|bất\s*phương|tham\s*số|giá\s*trị|nghiệm\s*nguyên", low):
        return None
    formulas = [s for s in _segments(stem) if "=" in s]
    if len(formulas) != 1 or formulas[0].count("=") != 1 or re.search(r"[<>]|\\(?:le|ge|ne|in)", formulas[0]):
        return None
    complex_domain = "phức" in low
    left, right = (_parse(side, complex_unit=complex_domain) for side in formulas[0].split("="))
    if left is None or right is None:
        return None
    x = _x()
    equation = left - right
    if equation.free_symbols != {x}:
        return None
    sp = _sp()

    def judge(option: str) -> bool | None:
        value = _option_value(option, complex_unit=complex_domain)
        if value is None or value.free_symbols:
            return None
        try:
            sides = [sp.N(side.subs(x, value), 30) for side in (left, right)]
            if not complex_domain and any(abs(complex(s).imag) > 1e-12 for s in sides):
                return False  # outside the real domain, e.g. log of a negative number
            residual = complex(sides[0] - sides[1])
        except (TypeError, ValueError, ArithmeticError):
            return None
        return abs(residual) < 1e-9

    return judge


_INTEGRAL = re.compile(r"\\int_\{?([^{}\s^]+)\}?\^\{?([^{}\s]+)\}?\s*(.+?)\s*(?:\\,)?\s*(?:\\mathrm\{d\}|\\mathrm\s*d|d)\s*x")


def _bound(text: str) -> Any | None:
    value = _parse(text)
    return value if value is not None and not value.free_symbols else None


def _explicit_integral(stem: str, low: str) -> Judge | None:
    segments = _segments(stem)
    if len(segments) != 1 or "f(" in segments[0].replace("\\left", "").replace(" ", ""):
        return None
    match = _INTEGRAL.fullmatch(segments[0].replace("\\left", "").replace("\\right", "").strip())
    if not match:
        return None
    a, b = _bound(match.group(1)), _bound(match.group(2))
    integrand = _parse(match.group(3).strip("()[]"))
    if a is None or b is None or integrand is None or integrand.free_symbols - {_x()}:
        return None
    sp = _sp()
    try:
        expected = sp.integrate(integrand, (_x(), a, b))
    except (TypeError, ValueError, NotImplementedError, ArithmeticError):
        return None
    if expected.has(sp.Integral):
        return None
    return _number_judge(sp.nsimplify(expected))


_KNOWN = re.compile(r"\\int_\{?(-?\d+)\}?\^\{?(-?\d+)\}?\s*f\(x\)\s*(?:\\mathrm\{d\}|\\mathrm\s*d|d)\s*x\s*=\s*(.+)$")
_TARGET = re.compile(
    r"\\int_\{?(-?\d+)\}?\^\{?(-?\d+)\}?\s*(?:\[(.*?)f\(x\)(.*?)\]|(.*?)f\(x\))\s*(?:\\mathrm\{d\}|\\mathrm\s*d|d)\s*x$"
)


def _integral_linearity(stem: str, low: str) -> Judge | None:
    def tidy(segment: str) -> str:
        return re.sub(r"\\left|\\right|\s+", "", segment).replace("\\,", "")

    segments = [tidy(s) for s in _segments(stem)]
    known: dict[tuple[int, int], Any] = {}
    target = None
    for segment in segments:
        if (match := _KNOWN.fullmatch(segment)) is not None:
            value = _parse(match.group(3))
            if value is None or value.free_symbols:
                return None
            known[(int(match.group(1)), int(match.group(2)))] = value
        elif (match := _TARGET.fullmatch(segment)) is not None:
            target = match
    if not known or target is None:
        return None
    p, q = int(target.group(1)), int(target.group(2))
    before = target.group(3) if target.group(3) is not None else target.group(5)
    after = target.group(4) or ""
    sp = _sp()
    # integral of f over [p, q] from the known pieces: direct, reversed, or one split point
    total = None
    if (p, q) in known:
        total = known[(p, q)]
    elif (q, p) in known:
        total = -known[(q, p)]
    else:
        for (a, m), first in known.items():
            if a == p and (m, q) in known:
                total = first + known[(m, q)]
    if total is None:
        return None
    before = before.strip()
    if before in ("", "+"):
        k = sp.Integer(1)
    elif before == "-":
        k = sp.Integer(-1)
    else:
        k = _parse(before.rstrip("*").rstrip("\\cdot"))
    constant = _parse(after) if after.strip() else sp.Integer(0)
    if k is None or constant is None or k.free_symbols or constant.free_symbols:
        return None
    return _number_judge(sp.nsimplify(k * total + constant * (q - p)))


def _function_after(stem: str, names: str = "yf") -> Any | None:
    for segment in _segments(stem):
        match = re.fullmatch(rf"\s*[{names}]\s*(?:\\left)?\(?\s*(?:x)?\s*(?:\\right)?\)?\s*=\s*(.+)", segment)
        if match:
            return _parse(match.group(1))
    return None


def _derivative(stem: str, low: str) -> Judge | None:
    if not re.search(r"đạo\s*hàm\s*của\s*hàm\s*số", low) or len(_segments(stem)) != 1:
        return None
    function = _function_after(stem)
    if function is None or function.free_symbols != {_x()}:
        return None
    derivative = _sp().diff(function, _x())

    def judge(option: str) -> bool | None:
        value = _option_value(option)
        if value is None or value.free_symbols - {_x()}:
            return None
        return _same_function(value, derivative)

    return judge


def _extremum(stem: str, low: str) -> Judge | None:
    kind = re.search(r"giá\s*trị\s*(lớn|nhỏ)\s*nhất\s*của\s*hàm\s*số", low)
    interval = re.search(r"trên\s*đoạn\s*\$\s*(?:\\left)?\[\s*([^;\]]+?)\s*;\s*([^\]]+?)\s*(?:\\right)?\]\s*\$", stem)
    if not kind or not interval or len(_segments(stem)) != 2:
        return None
    function = _function_after(stem)
    a, b = _bound(interval.group(1)), _bound(interval.group(2))
    if function is None or a is None or b is None or function.free_symbols != {_x()} or not a < b:
        return None
    sp = _sp()
    x = _x()
    try:
        critical = sp.solveset(sp.diff(function, x), x, sp.Interval(a, b))
        if not isinstance(critical, sp.FiniteSet):
            return None
        values = [sp.nsimplify(function.subs(x, point)) for point in (a, b, *critical)]
        if any(not v.is_real for v in values):
            return None
        expected = max(values) if kind.group(1) == "lớn" else min(values)
    except (TypeError, ValueError, NotImplementedError, ArithmeticError):
        return None
    return _number_judge(expected)


def _asymptote(stem: str, low: str) -> Judge | None:
    kind = re.search(r"tiệm\s*c[ậa]n\s*(đứng|ngang)", low)
    if not kind or len(_segments(stem)) != 1:
        return None
    function = _function_after(stem, "y")
    if function is None or function.free_symbols != {_x()}:
        return None
    sp = _sp()
    x = _x()
    try:
        if kind.group(1) == "ngang":
            values = {sp.limit(function, x, sp.oo), sp.limit(function, x, -sp.oo)}
            values = {v for v in values if v.is_finite}
        else:
            _, denominator = sp.fraction(sp.together(function))
            roots = sp.solveset(denominator, x, sp.S.Reals)
            if not isinstance(roots, sp.FiniteSet):
                return None
            values = {r for r in roots if not sp.limit(function, x, r, "+").is_finite}
    except (TypeError, ValueError, NotImplementedError, ArithmeticError):
        return None
    if len(values) != 1:
        return None
    return _number_judge(values.pop())


def _modulus(stem: str, low: str) -> Judge | None:
    match = re.search(r"mô-?đun\s*của\s*số\s*phức\s*\$\s*z\s*=\s*([^$]+)\$", stem, re.IGNORECASE)
    if match is None or len(_segments(stem)) != 1:
        return None
    value = _parse(match.group(1), complex_unit=True)
    if value is None or value.free_symbols:
        return None
    return _number_judge(_sp().Abs(value))


def _log_value(stem: str, low: str) -> Judge | None:
    segments = _segments(stem)
    if "\\log" not in stem or "giá trị" not in low:
        return None
    condition = None
    for segment in segments:
        match = re.fullmatch(r"\s*\\log_\{?([a-z])\}?\s*\(?([a-z])\)?\s*=\s*(-?\d+(?:/\d+)?)\s*", segment)
        if match:
            condition = match
    if condition is None:
        return None
    target = _parse(segments[-1]) if segments[-1] != condition.group(0).strip() else None
    if target is None:
        return None
    sp = _sp()
    base, argument = sp.Symbol(condition.group(1), positive=True), condition.group(2)
    symbols = {s.name: s for s in target.free_symbols}
    if set(symbols) - {condition.group(1), argument}:
        return None
    target = target.xreplace({s: sp.Symbol(s.name, positive=True) for s in target.free_symbols})
    value = sp.Rational(condition.group(3))
    expression = target.subs(sp.Symbol(argument, positive=True), base**value)
    expected = sp.simplify(sp.expand_log(expression, force=True))
    if expected.free_symbols:
        return None
    return _number_judge(expected)


def _sequence(stem: str, low: str) -> Judge | None:
    common = re.search(r"công\s*(bội|sai)", low)
    if "u_" not in stem:
        return None
    sp = _sp()
    if "cấp số" in low and common and re.search(r"(?:là|bằng)\s*\??\s*$", low.strip()) and not any(
        re.fullmatch(r"\s*u_\{?\d+\}?\s*", seg) for seg in _segments(stem)
    ):
        values = {}
        for segment in _segments(stem):
            for index, raw in re.findall(r"u_\{?([12])\}?\s*=\s*(-?\d+(?:/\d+)?)", segment):
                values[index] = sp.Rational(raw)
        if set(values) != {"1", "2"}:
            return None
        ratio = common.group(1) == "bội"
        if ratio and values["1"] == 0:
            return None
        return _number_judge(values["2"] / values["1"] if ratio else values["2"] - values["1"])
    segments = _segments(stem)
    formula = next((m for seg in segments if (m := re.fullmatch(r"\s*u_\{?n\}?\s*=\s*(.+?)\s*", seg))), None)
    asked = [m for seg in segments if (m := re.fullmatch(r"\s*u_\{?(\d+)\}?\s*", seg))]
    if formula is None or len(asked) != 1 or "giá trị" not in low:
        return None
    wanted = asked[0]
    expression = _parse(formula.group(1))
    if expression is None:
        return None
    n = next((s for s in expression.free_symbols if s.name == "n"), None)
    if n is None or expression.free_symbols != {n}:
        return None
    return _number_judge(sp.nsimplify(expression.subs(n, int(wanted.group(1)))))


_ROOT_SYMBOL = re.compile(r"([xz])_\{?([12])\}?")


def _roots_expression(stem: str, low: str) -> Judge | None:
    """Symmetric expressions of the two roots: x_1 + x_2, z_1 z_2, z_1 + z_2 + z_1 z_2..."""
    segments = _segments(stem)
    root = _ROOT_SYMBOL.search(segments[-1]) if segments else None
    if root is None or "=" in segments[-1]:
        return None
    name = root.group(1)
    complex_domain = name == "z" or "phức" in low
    functions = [m.group(1) for seg in segments if (m := re.fullmatch(r"\s*y\s*=\s*(.+?)\s*", seg))]
    equations = [seg for seg in segments if "=" in seg and not seg.strip().startswith("y")]
    if "cắt" in low and len(functions) == 2 and not equations:
        left, right = (_parse(f) for f in functions)
    elif "phương trình" in low and len(equations) == 1 and equations[0].count("=") == 1 and not functions:
        left, right = (_parse(side, complex_unit=complex_domain) for side in equations[0].split("="))
    else:
        return None
    if left is None or right is None:
        return None
    sp = _sp()
    variable = sp.Symbol(name)
    expression = (left - right).xreplace({s: variable for s in (left - right).free_symbols if s.name in ("x", "z")})
    if expression.free_symbols != {variable}:
        return None
    numerator, denominator = sp.fraction(sp.together(expression))
    polynomial = sp.Poly(sp.expand(numerator), variable)
    if polynomial.degree() != 2:
        return None
    roots = [r for r in sp.roots(polynomial, multiple=True) if sp.simplify(denominator.subs(variable, r)) != 0]
    if len(roots) != 2 or (not complex_domain and not all(r.is_real for r in roots)):
        return None
    target_text = _ROOT_SYMBOL.sub(lambda m: f"{'p' if m.group(2) == '1' else 'q'}", segments[-1])
    target = _parse(target_text)
    if target is None or {s.name for s in target.free_symbols} - {"p", "q"}:
        return None
    by_name = {s.name: s for s in target.free_symbols}
    values = []
    for first, second in ((roots[0], roots[1]), (roots[1], roots[0])):
        values.append(sp.nsimplify(sp.expand(target.xreplace({
            by_name.get("p", sp.Symbol("p")): first, by_name.get("q", sp.Symbol("q")): second,
        }))))
    if _same_number(values[0], values[1]) is not True:
        return None  # not symmetric, the order of the roots matters
    return _number_judge(values[0], complex_unit=complex_domain)


def _monotonic(stem: str, low: str) -> Judge | None:
    """"Hàm số nào sau đây đồng biến / nghịch biến trên R?" with polynomial or rational options."""
    kind = re.search(r"hàm\s*số\s*nào.*?(đồng|nghịch)\s*biến\s*trên\s*\$\s*\\mathbb\s*\{?\s*R\s*\}?\s*\$", low, re.IGNORECASE)
    if not kind:
        return None
    sp = _sp()
    x = _x()
    increasing = kind.group(1) == "đồng"

    def judge(option: str) -> bool | None:
        function = _option_value(option)
        if function is None or function.free_symbols - {x}:
            return None
        numerator, denominator = sp.fraction(sp.together(function))
        if denominator.free_symbols:
            if sp.solveset(denominator, x, sp.S.Reals) != sp.S.EmptySet:
                return False  # undefined somewhere on R
            return None
        if not function.is_polynomial(x):
            return None
        derivative = sp.expand(sp.diff(function, x))
        if derivative == 0:
            return False
        wrong_sign = derivative < 0 if increasing else derivative > 0
        return sp.solveset(wrong_sign, x, sp.S.Reals) == sp.S.EmptySet

    return judge


FAMILIES: tuple[Callable[[str, str], "Judge | None"], ...] = (
    _integral_linearity,
    _explicit_integral,
    _derivative,
    _extremum,
    _asymptote,
    _modulus,
    _log_value,
    _sequence,
    _roots_expression,
    _monotonic,
    _equation,
)


# Wordings that change what is asked (a count, one root among several, a negation, a
# point value): every family would answer a different question, so none may decide.
_QUALIFIED = re.compile(
    r"bao\s*nhiêu|số\s*(?:nghiệm|đường|điểm|giá\s*trị)|không|lớn\s*nhất|nhỏ\s*nhất"
    r"|nghiệm\s*(?:dương|âm|nguyên|thực)|thuộc|khoảng|gần|tại\s*điểm|tại\s*\$"
    r"|khẳng\s*định|phát\s*biểu|mệnh\s*đề"
)
_EXTREMUM_OK = re.compile(r"giá\s*trị\s*(lớn|nhỏ)\s*nhất\s*của\s*hàm\s*số")


def _qualified(low: str) -> bool:
    """True when the stem qualifies the question beyond what a family recomputes."""
    return _QUALIFIED.search(_EXTREMUM_OK.sub("", low)) is not None


def _tidy(text: str) -> str:
    """Normalise OCR-style LaTeX spacing: "\\log _{2}", "x^{2 x}", "d x" and trailing "\\\\"."""
    text = re.sub(r"\s*([_^])\s*", r"\1", text)
    text = re.sub(r"\bd\s+x\b", "dx", text)
    text = re.sub(r"(\d)\s+x\b", r"\1x", text)
    return re.sub(r"\\\\\s*$", "", text.strip()).strip()


def judge_answer(question_text: str, options: Sequence[str], correct_key: str) -> CheckResult | None:
    """Return a check for the designated key, or None when no family can decide."""
    if correct_key not in ("A", "B", "C", "D") or len(options) != 4 or len(question_text) > 1500:
        return None
    question_text, options = _tidy(question_text), [_tidy(str(option)) for option in options]
    low = re.sub(r"\s+", " ", question_text).lower()
    if _qualified(low):
        return None
    for family in FAMILIES:
        try:
            judge = family(question_text, low)
            if judge is None:
                continue
            verdicts = [judge(str(option)) for option in options]
        except Exception:  # any SymPy surprise means "cannot decide", never a failure
            continue
        keyed = verdicts["ABCD".index(correct_key)]
        if keyed is None:
            continue
        name = family.__name__.lstrip("_")
        right = [key for key, verdict in zip("ABCD", verdicts, strict=True) if verdict]
        if keyed:
            others = [key for key in right if key != correct_key]
            if others:
                detail = f"{name}: options {correct_key} and {', '.join(others)} are both correct."
                return CheckResult(check_name=CHECK_NAME, passed=False, status="failed",
                                   detail=detail, errors=[detail])
            return CheckResult(check_name=CHECK_NAME, passed=True, status="verified",
                               detail=f"{name}: recomputed answer is option {correct_key}.")
        detail = (
            f"{name}: the recomputed answer is option {', '.join(right)}, but correct_key is {correct_key}."
            if right else f"{name}: option {correct_key} is wrong and no option matches the recomputed answer."
        )
        return CheckResult(check_name=CHECK_NAME, passed=False, status="failed", detail=detail, errors=[detail])
    return None
