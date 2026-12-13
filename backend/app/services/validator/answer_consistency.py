"""Check that the value a solution derives is the option it keys.

The model writes `solution.correct_key` and `solution.final_answer` itself, so
`solution_consistency` cannot see a solution that computes x = 1 and then keys
the option "x = 1/3". This check reads the value the last solution step derives
and compares it with the four options.

It only decides when every value involved is a plain rational number
(integers, decimals, \\frac{a}{b}, optional "x =" prefix). Anything else
(intervals, sets, roots, expressions, several statements in one step) returns
None, so unsupported forms never block a candidate.
"""

import re
from fractions import Fraction

from app.models.generation import CandidatePayload

from .base import CheckResult

CHECK_NAME = "answer_consistency"

_NUMBER = r"-?\s*(?:\d+(?:[.,]\d+)?)"
_FRACTION = re.compile(r"^(-?)\\[dt]?frac\{(" + _NUMBER + r")\}\{(" + _NUMBER + r")\}$")
_PLAIN = re.compile(r"^" + _NUMBER + r"$")
# Target on the left of the final "=": one symbol (x, m, P, I), an indexed
# symbol (x_1, u_{3}) or a sum or product of indexed roots (x_1 + x_2).
_TARGET = re.compile(
    r"^(?:[a-zA-Z](?:_\{?\w+\}?)?(?:\s*[+\-\\cdot]+\s*[a-zA-Z](?:_\{?\w+\}?)?)*)$"
)
# Pure arithmetic on the left, e.g. "3 + 6 = 9" or "\\frac{1}{2}(1+4) = \\frac{5}{2}".
_ARITHMETIC = re.compile(r"^[\d\s+\-*/().{}]+$")
_OPERATORS = re.compile(r"\\(?:cdot|times|[dt]?frac)")
_EXTREMUM = re.compile(r"\\(?:max|min)(?:_\{[^{}]*\})?")
_IMPLIES = re.compile(r"\\(?:implies|Rightarrow|Leftrightarrow|iff|to)\b|\\quad|\\;|\\,")
# Several results in one step, inequalities or set notation: do not guess.
_AMBIGUOUS = re.compile(r"[,;<>]|\\\\|\\(?:leq?|geq?|neq|ne|in|cup|cap|pm|mp|approx|lt|gt)\b|\\[{}]")


def _clean(text: str) -> str:
    text = text.replace("$", "").replace("\\left", "").replace("\\right", "")
    text = re.sub(r"\\(?:text|mathrm)\{[^{}]*\}", "", text)
    text = re.sub(r"\\[ ,;!]|~", " ", text)
    return text.strip().rstrip(".").strip()


def as_rational(text: str) -> Fraction | None:
    """Parse a plain rational written as an option or a final value."""
    value = _clean(text)
    value = re.sub(r"^[a-zA-Z](?:_\{?\w+\}?)?\s*=\s*", "", value)  # "x = 1" -> "1"
    value = value.replace(" ", "")
    if value.startswith("(") and value.endswith(")"):
        value = value[1:-1]
    if _PLAIN.match(value):
        return Fraction(value.replace(",", "."))
    match = _FRACTION.match(value)
    if match:
        sign, num, den = match.groups()
        denominator = Fraction(den.replace(",", "."))
        if denominator == 0:
            return None
        result = Fraction(num.replace(",", ".")) / denominator
        return -result if sign else result
    return None


def final_value(candidate: CandidatePayload) -> Fraction | None:
    """The value derived by the last solution step that carries LaTeX, if plain."""
    for step in reversed(candidate.solution.steps):
        if not step.latex:
            continue
        latex = _EXTREMUM.sub(r"\\max ", _clean(step.latex))
        if _AMBIGUOUS.search(latex):
            return None
        parts = [part.strip() for part in latex.split("=")]
        if len(parts) < 2:
            return None
        value = as_rational(parts[-1])
        if value is None:
            return None
        target = _IMPLIES.split(parts[-2])[-1].strip()
        # Accept "... = ... = v" chains, "x = v", "max f(x) = v" and "3 + 6 = 9";
        # reject "x^2 - 2x - 3 = 0".
        arithmetic = bool(target) and _ARITHMETIC.match(_OPERATORS.sub(" ", target)) is not None
        if len(parts) >= 3 and value != 0 or _TARGET.match(target) or arithmetic or target.startswith("\\max"):
            return value
        return None
    return None


def check_answer_consistency(candidate: CandidatePayload) -> CheckResult | None:
    """Return a failed check when the derived value is not the keyed option.

    None means the check could not decide and adds nothing to the report.
    """
    options = [as_rational(option) for option in candidate.options]
    if any(option is None for option in options) or len(set(options)) != 4:
        return None
    value = final_value(candidate)
    if value is None:
        return None
    keyed = "ABCD".index(candidate.correct_key)
    shown = str(value.numerator) if value.denominator == 1 else f"{value.numerator}/{value.denominator}"
    if options[keyed] == value:
        return CheckResult(
            check_name=CHECK_NAME, passed=True, status="verified",
            detail=f"The solution derives {shown}, which is option {candidate.correct_key}.",
        )
    matches = [key for key, option in zip("ABCD", options, strict=True) if option == value]
    if matches:
        detail = (
            f"The solution derives {shown}, which is option {matches[0]}, "
            f"but correct_key is {candidate.correct_key}."
        )
    else:
        detail = f"The solution derives {shown}, which is none of the four options."
    return CheckResult(check_name=CHECK_NAME, passed=False, status="failed", detail=detail, errors=[detail])
