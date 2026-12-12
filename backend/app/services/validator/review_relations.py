"""Narrow exception for teacher review, never a proof of option uniqueness."""

from fractions import Fraction

from app.models.generation import ValidationReport

from .logic_checker import (
    _BOUND_OPERATOR,
    Interval,
    _real_bound,
    _real_intervals,
    normalize_latex_string,
)

INTERVAL_WARNING = (
    "Các phương án dùng cả khoảng và bất phương trình. "
    "Hãy kiểm tra miền xét và các đầu mút trước khi duyệt."
)

REVIEW_WARNING = (
    "Chưa xác minh được các phương án có trùng nhau trên miền đã cho hay không. "
    "Vui lòng kiểm tra từng phương án trước khi duyệt."
)

Bound = tuple[str, str, Fraction]


def _bounds(option: str) -> tuple[Bound, ...] | None:
    """Accept only a single bound or a nonempty, ordered two-sided interval."""
    text = option.strip()
    for start, end in (("$$", "$$"), ("$", "$"), (r"\(", r"\)"), (r"\[", r"\]")):
        if text.startswith(start) and text.endswith(end):
            text = text[len(start):-len(end)].strip()
            break
    if any(token in text for token in ("$", r"\left", r"\right", r"\(", r"\)", r"\[", r"\]")):
        return None
    operators = list(_BOUND_OPERATOR.finditer(text))
    if len(operators) == 1:
        bound = _real_bound(text)
        return (bound,) if bound else None
    if len(operators) != 2:
        return None
    first = _real_bound(text[:operators[1].start()])
    second = _real_bound(text[operators[0].end():])
    if not first or not second or first[0] != second[0]:
        return None
    if text[operators[0].end():operators[1].start()].strip() != first[0]:
        return None
    lower, upper = (first, second) if first[1].startswith(">") else (second, first)
    if not lower[1].startswith(">") or not upper[1].startswith("<") or lower[2] >= upper[2]:
        return None
    return lower, upper


def _relation_blocker(report: ValidationReport) -> bool:
    if [check.check_name for check in report.failures] != ["validation_aggregate"]:
        return False
    blockers = [check for check in report.checks if check._blocks_aggregate]
    if len(blockers) != 1:
        return False
    check = blockers[0]
    if (check.check_name != "no_duplicates" or check.passed or check.status != "inconclusive"
            or set(check._pair_reasons) != {"relation"}):
        return False
    return True


def reviewable_relations(options: list[str], report: ValidationReport) -> bool:
    if not _relation_blocker(report):
        return False
    forms = [_bounds(option) for option in options]
    valid = [form for form in forms if form is not None]
    return len(options) == len(valid) == len(set(valid)) == 4 and len({form[0][0] for form in valid}) == 1


def reviewable_intervals(options: list[str], report: ValidationReport) -> bool:
    """Mixed interval and inequality notation only, with exact real endpoints."""
    if len(options) != 4 or not _relation_blocker(report):
        return False
    variables: set[str] = set()
    forms: set[Interval] = set()
    interval_count = 0
    for option in options:
        if any(token in option for token in (r"\left", r"\right")):
            return False
        text = normalize_latex_string(option)
        if text.startswith(("(", "[")):
            parts = _real_intervals(text)
            if not parts or len(parts) != 1:
                return False
            forms.add(parts[0])
            interval_count += 1
            continue
        bounds = _bounds(option)
        if not bounds:
            return False
        variables.add(bounds[0][0])
        lower: float | Fraction = -float("inf")
        upper: float | Fraction = float("inf")
        lc = rc = False
        for _, op, value in bounds:
            if op.startswith(">"):
                lower, lc = value, op == ">="
            else:
                upper, rc = value, op == "<="
        forms.add((lower, upper, lc, rc))
    return 0 < interval_count < 4 and len(variables) == 1 and len(forms) == 4


def with_review_warning(report: ValidationReport, message: str = REVIEW_WARNING) -> ValidationReport:
    """Keep the original inconclusive status, without exposing internal error strings."""
    return report.model_copy(update={"checks": [
        check.model_copy(update={"detail": message, "errors": []})
        if check.check_name == "no_duplicates" else check
        for check in report.checks if check.check_name != "validation_aggregate"
    ]})
