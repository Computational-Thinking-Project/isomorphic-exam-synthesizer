import pytest

from app.models.generation import ValidationReport
from app.services.validator.base import CheckResult
from app.services.validator.review_relations import reviewable_intervals, reviewable_relations


@pytest.fixture
def report():
    check = CheckResult(check_name="no_duplicates", passed=False, status="inconclusive")
    check._blocks_aggregate = True
    check._pair_reasons = ["relation"] * 6
    return ValidationReport(checks=[
        check,
        CheckResult(check_name="answer_verified", passed=False, status="unsupported"),
        CheckResult(check_name="validation_aggregate", passed=False, status="failed"),
    ])


@pytest.mark.parametrize("other", [
    "1<x", "x>1.0", r"$x>\frac{2}{2}$", "x>", "x>1+", "y>1", "x>1/0", "x>y",
    "x>1<2", "3<x<2", "x<2<x", "x>2<3", "$x>3", "x>1>2", "x+2>5", "x>3 or x<2",
])
def test_relation_label_alone_never_authorizes_a_warning(report, other):
    assert not reviewable_relations(["$x>1$", "$x<1$", "$x>2$", other], report)


def test_interval_orientation_and_boundary_inclusion(report):
    options = [r"$0<x\le 1$", "$1<x<2$", "$2<x<3$", "$1≥x>0$"]
    assert not reviewable_relations(options, report)
    options[-1] = "$1>x>0$"
    assert reviewable_relations(options, report)


def test_mixed_interval_review_requires_distinct_forms_and_evidence(report):
    options = ["$0<x<1$", "$[0;1)$", "$x<0$", "$(1;2)$"]
    assert reviewable_intervals(options, report)
    for invalid in ["(0;1)", "(-∞;0)", "y>2", "[0;0)", "(a;b)", "x>"]:
        assert not reviewable_intervals([*options[:3], invalid], report)
    report.checks[0]._pair_reasons = ["unparsed"]
    assert not reviewable_intervals(options, report)


@pytest.mark.parametrize("name", ["answer_verified", "solution_consistency", "no_duplicates", "latex_syntax"])
def test_other_failures_and_missing_evidence_stay_blocking(report, name):
    options = ["x>1", "x<1", "x>2", "x<2"]
    assert reviewable_relations(options, report)
    assert not reviewable_relations(options, ValidationReport.model_validate(report.model_dump()))
    report.checks.append(CheckResult(check_name=name, passed=False, status="failed"))
    assert not reviewable_relations(options, report)
