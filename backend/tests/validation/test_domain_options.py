"""Regression fixture based on the three unresolved option pairs in review."""

from app.services.validator.logic_checker import check_duplicate_options

INTERVALS = [r"$(2;+\infty)$", r"$[2;+\infty)$", r"$(-\infty;2)$"]


def test_log_domain_baseline():
    result = check_duplicate_options([*INTERVALS, r"$\mathbb{R}\setminus\{2\}$"])
    assert result.status == "inconclusive"
    assert result._unparsed_pairs == ["AD", "BD", "CD"]
    assert check_duplicate_options([*INTERVALS, r"$(-\infty;2)\cup(2;+\infty)$"]).passed
    assert check_duplicate_options([*INTERVALS, INTERVALS[0]]).status == "failed"
