"""Regression fixture based on the three unresolved option pairs in review."""

import pytest

from app.services.validator.logic_checker import are_expressions_equivalent, check_duplicate_options

INTERVALS = [r"$(2;+\infty)$", r"$[2;+\infty)$", r"$(-\infty;2)$"]


def test_log_domain_baseline():
    result = check_duplicate_options([*INTERVALS, r"$\mathbb{R}\setminus\{2\}$"])
    assert result.passed
    assert check_duplicate_options([*INTERVALS, r"$(-\infty;2)\cup(2;+\infty)$"]).passed
    assert check_duplicate_options([*INTERVALS, INTERVALS[0]]).status == "failed"


@pytest.mark.parametrize("operator", [r"\setminus", r"\backslash", "∖"])
@pytest.mark.parametrize("point,alias", [("2", "2.0"), ("-3", "-3"), (r"\frac{1}{2}", "0.5")])
def test_exact_real_complement(operator, point, alias):
    difference = r"\mathbb{R}" + operator + r"\{" + point + r"\}"
    union = rf"({alias};+\infty)\cup(-\infty;{alias})"
    assert are_expressions_equivalent(difference, union) is True
    assert check_duplicate_options([*INTERVALS[:2], union, difference]).status == "failed"
    assert are_expressions_equivalent(difference, union.replace("(", "[", 1)) is False


def test_union_normalizes_overlaps_and_keeps_open_point():
    assert are_expressions_equivalent(r"(0;2]\cup(1;4)", "(0;4)") is True
    assert are_expressions_equivalent(r"(0;2)\cup[2;4)", "(0;4)") is True
    assert are_expressions_equivalent(r"(0;2)\cup(2;4)", "(0;4)") is False
    for invalid in [r"\mathbb{Z}\setminus\{2\}", r"ℝ∖\{x\}", r"ℝ∖\{1/0\}", r"ℝ∖\{2;3\}"]:
        assert are_expressions_equivalent(invalid, INTERVALS[0]) is None
