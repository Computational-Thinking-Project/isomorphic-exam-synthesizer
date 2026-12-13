"""Recompute the answer of a few common stem families and compare it with the key.

The four-tier SymPy checker returns `unsupported` for these stems, so a wrong
key passed validation (benchmark 2026-12-12: 7 of 59 variants). Each family is
matched by a strict pattern, and expressions are parsed by hand into rational
coefficients; nothing from the stem is passed to sympify or eval. A stem that
does not match exactly returns None and adds nothing to the report.

Families:
- same-base exponential equation  a^{p(x)} = a^{q(x)}, p and q linear
- linearity of the definite integral  int_a^b f = v  =>  int_a^b [k f(x) + c] dx
- maximum or minimum of a polynomial (degree <= 4) on a closed interval
"""

import re
from fractions import Fraction

from app.models.generation import CandidatePayload

from .answer_consistency import as_rational
from .base import CheckResult

CHECK_NAME = "answer_recomputed"

_NUM = r"-?\d+(?:[.,]\d+)?"
_RATIONAL = r"(?:-?\\[dt]?frac\{\d+\}\{\d+\}|" + _NUM + r")"


def _clean(text: str) -> str:
    text = text.replace("\\left", "").replace("\\right", "").replace("\\,", "").replace("\\!", "")
    text = re.sub(r"\\mathrm\{d\}|\\mathrm\s*d|\\,", "d", text)
    return re.sub(r"\s+", "", text)


def _rational(text: str) -> Fraction | None:
    return as_rational(text)


def _polynomial(text: str, max_degree: int = 4) -> dict[int, Fraction] | None:
    """Parse "2x^3-3x^2-12x+1" into {3: 2, 2: -3, 1: -12, 0: 1}; None if anything else."""
    text = text.replace("{", "").replace("}", "").replace("\\cdot", "")
    if not text or not re.fullmatch(r"[0-9x^+\-./]+", text):
        return None
    terms = re.findall(r"[+-]?[^+-]+", text)
    if "".join(terms) != text:
        return None
    coefficients: dict[int, Fraction] = {}
    for term in terms:
        match = re.fullmatch(r"([+-]?)(\d+(?:\.\d+)?(?:/\d+)?)?(x(?:\^(\d+))?)?", term)
        if not match or (match.group(2) is None and match.group(3) is None):
            return None
        sign, number, variable, power = match.groups()
        value = Fraction(number) if number else Fraction(1)
        degree = (int(power) if power else 1) if variable else 0
        if degree > max_degree:
            return None
        coefficients[degree] = coefficients.get(degree, Fraction(0)) + (-value if sign == "-" else value)
    return coefficients


def _exponential(stem: str) -> Fraction | None:
    match = re.search(r"phươngtrình\$(\d+)\^\{([^{}$]+)\}=(\d+)\^\{([^{}$]+)\}\$", stem)
    if not match or match.group(1) != match.group(3) or int(match.group(1)) < 2:
        return None
    left, right = _polynomial(match.group(2), 1), _polynomial(match.group(4), 1)
    if left is None or right is None:
        return None
    slope = left.get(1, Fraction(0)) - right.get(1, Fraction(0))
    if slope == 0:
        return None
    return (right.get(0, Fraction(0)) - left.get(0, Fraction(0))) / slope


def _integral(stem: str) -> Fraction | None:
    match = re.search(
        r"\\int_\{?(" + _NUM + r")\}?\^\{?(" + _NUM + r")\}?f\(x\)d?x=(" + _RATIONAL + r")\$"
        r".*?\\int_\{?(" + _NUM + r")\}?\^\{?(" + _NUM + r")\}?\[(" + _RATIONAL + r"|-)?f\(x\)"
        r"(?:([+-])(" + _RATIONAL.replace("-?", "") + r"))?\]d?x",
        stem,
    )
    if not match:
        return None
    a, b, total, a2, b2, scale, sign, constant = match.groups()
    if (a, b) != (a2, b2):
        return None
    k = Fraction(-1) if scale == "-" else (_rational(scale) if scale else Fraction(1))
    c = _rational(constant) if constant else Fraction(0)
    v = _rational(total)
    if k is None or c is None or v is None:
        return None
    if sign == "-":
        c = -c
    return k * v + c * (Fraction(b.replace(",", ".")) - Fraction(a.replace(",", ".")))


def _extremum(stem: str) -> Fraction | None:
    match = re.search(
        r"giátrị(lớnnhất|nhỏnhất)củahàmsố\$[fy](?:\(x\))?=([^$]+)\$trênđoạn\$\[(" + _NUM + r");(" + _NUM + r")\]\$",
        stem,
    )
    if not match:
        return None
    kind, body, low, high = match.groups()
    coefficients = _polynomial(body)
    if coefficients is None:
        return None
    import sympy as sp  # lazy: keep the API process start fast; inputs are hand-parsed rationals

    x = sp.Symbol("x", real=True)
    polynomial = sum(sp.Rational(c.numerator, c.denominator) * x**d for d, c in coefficients.items())
    lo, hi = sp.Rational(low.replace(",", ".")), sp.Rational(high.replace(",", "."))
    if lo >= hi:
        return None
    points = [lo, hi, *[r for r in sp.real_roots(sp.Poly(sp.diff(polynomial, x), x)) if lo <= r <= hi]]
    values = [sp.nsimplify(polynomial.subs(x, p)) for p in points]
    best = max(values) if kind == "lớnnhất" else min(values)
    if not best.is_Rational:
        return None
    return Fraction(int(best.p), int(best.q))


def check_answer_recomputed(candidate: CandidatePayload) -> CheckResult | None:
    """Fail when the recomputed answer is not the keyed option; None when no family matches."""
    options = [as_rational(option) for option in candidate.options]
    if any(option is None for option in options) or len(set(options)) != 4:
        return None
    stem = _clean(candidate.question_text).lower()
    try:
        expected = None
        for family in (_exponential, _integral, _extremum):
            expected = family(stem)
            if expected is not None:
                break
    except (ValueError, ZeroDivisionError, TypeError, ArithmeticError):
        return None
    if expected is None:
        return None
    shown = str(expected.numerator) if expected.denominator == 1 else f"{expected.numerator}/{expected.denominator}"
    keyed = "ABCD".index(candidate.correct_key)
    if options[keyed] == expected:
        return CheckResult(check_name=CHECK_NAME, passed=True, status="verified",
                           detail=f"Recomputed answer {shown} is option {candidate.correct_key}.")
    matches = [key for key, option in zip("ABCD", options, strict=True) if option == expected]
    detail = (
        f"Recomputed answer is {shown}, which is option {matches[0]}, but correct_key is {candidate.correct_key}."
        if matches else f"Recomputed answer is {shown}, which is none of the four options."
    )
    return CheckResult(check_name=CHECK_NAME, passed=False, status="failed", detail=detail, errors=[detail])
