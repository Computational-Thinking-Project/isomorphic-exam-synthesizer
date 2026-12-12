"""Finite-set correctness regressions run within the bounded validator worker context."""
import pytest
from app.services.validator.sympy_evaluator import EvaluationStatus, _verify_solution_internal, _within_validator_process, verify_question_math

@pytest.mark.parametrize("answer,expected", [
    (r"\{2,3\}", "verified"), (r"{3;2}", "verified"),
    (r"S = \{2,3\}", "verified"), (r"{2,2,3}", "verified"),
    (r"{2}", "failed"), (r"{2,3,4}", "failed"),
    (r"{2,,3}", "unsupported"), (r"x=2;;x=3", "unsupported"), (r"{2,garbage}", "unsupported"),
])
def test_exact_complete_sets(answer, expected):
    status, _ = _verify_solution_internal("x^2-5*x+6=0", answer, solution_mode="all_solutions")
    assert status.value == expected

@pytest.mark.parametrize("equation,answer,domain,expected", [
    ("x^2+1=0", "{}", "real", "verified"),
    ("x^2+1=0", "{i,-i}", "complex", "verified"),
    ("x^2-4*x+4=0", "{2}", "real", "verified"),
    ("x^2+1=0", "{i,-i}", "real", "unsupported"),
])
def test_finite_domain_and_multiplicity(equation, answer, domain, expected):
    assert _verify_solution_internal(equation, answer, solution_mode="all_solutions", domain=domain)[0].value == expected

@pytest.mark.parametrize("stem,answer,expected", [
    ("Tìm một nghiệm của phương trình $x^2-5x+6=0$", "2", EvaluationStatus.VERIFIED),
    ("Tìm tập nghiệm của phương trình $x^2-5x+6=0$", "2", EvaluationStatus.FAILED),
    ("Giải phương trình $x^2-5x+6=0$", "2", EvaluationStatus.FAILED),
    ("Giải phương trình $x^2-5x+6=0$", "{2,3}", EvaluationStatus.VERIFIED),
])
def test_question_semantics(stem, answer, expected):
    token = _within_validator_process.set(True)
    try:
        assert verify_question_math(stem, answer).status == expected
    finally:
        _within_validator_process.reset(token)


@pytest.mark.parametrize("options", [
    ["2", "4", "5", "7"], ["7", "5", "4", "2"],
])
def test_ambiguous_scalar_context_keeps_one_root_semantics(options):
    token = _within_validator_process.set(True)
    try:
        result = verify_question_math("Tìm nghiệm của phương trình $x^2-5x+6=0$", "2", options=options)
        assert result.status == EvaluationStatus.VERIFIED
    finally:
        _within_validator_process.reset(token)


@pytest.mark.parametrize("answer,status", [("{2}", "failed"), ("{2,3,4}", "failed"), ("{3,2}", "verified")])
def test_ambiguous_set_options_keep_complete_set_semantics(answer, status):
    token = _within_validator_process.set(True)
    try:
        options = [answer, "{1,6}", "{-2,-3}", "{-1,-6}"]
        assert verify_question_math("Tìm nghiệm của phương trình $x^2-5x+6=0$", answer, options=options).status.value == status
    finally:
        _within_validator_process.reset(token)


@pytest.mark.parametrize("stem,options,expected", [
    ("Tìm tập nghiệm của phương trình $x^2-5x+6=0$", ["2", "4", "5", "7"], "failed"),
    ("Giải phương trình $x^2-5x+6=0$", ["2", "4", "5", "7"], "failed"),
    ("Tìm nghiệm của phương trình $x^2-5x+6=0$", ["2", "{2,3}", "4", "7"], "unsupported"),
    ("Tìm nghiệm của phương trình $x^2-5x+6=0$", ["2", "(2,3)", "4", "7"], "unsupported"),
    ("Tìm nghiệm của phương trình $x^2-5x+6=0$", ["2", "[2,3]", "4", "7"], "unsupported"),
])
def test_context_never_weakens_explicit_sets_or_coerces_structures(stem, options, expected):
    token = _within_validator_process.set(True)
    try:
        assert verify_question_math(stem, "2", options=options).status.value == expected
    finally:
        _within_validator_process.reset(token)
