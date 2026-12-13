"""
SymPy Mathematical Evaluator (VAL-03 / TASK-107b).

Performs formal mathematical verification:
1. Parse LaTeX strings to SymPy expressions with a strict 500-char bound.
   Enforces strict parsing and AST whitelisting to prevent RCE via sympify.
2. Verify mathematical domain constraints:
   - Denominators != 0
   - Radicands of even roots >= 0 (real domain)
   - Logarithm arguments > 0
3. Verify equations, solutions, and mathematical expressions using exact equality (no fuzzy 1e-9).
4. Executes all CAS computations inside isolated processes with a hard 5-second
   timeout and guaranteed resource reclamation.
5. Preserves confidence and status semantics in CheckResult:
   - Verified -> 'sympy_verified'
   - Timeout / Unsupported -> 'rule_only' / warning (never false pass).
"""

import ast
import builtins
import logging
import re
from contextlib import contextmanager
from contextvars import ContextVar
from enum import Enum
from typing import Any, Dict, Iterator, List, Optional, Sequence, Tuple

from app.services.validator.base import CheckResult
from app.services.validator.process_runner import run_with_timeout
from app.services.validator.rational import literal_fraction

logger = logging.getLogger(__name__)

# An enclosing validator worker already gives every CAS operation a hard process
# boundary. Avoid spawning a child from that daemon process; standalone callers
# continue to use the existing per-CAS process runner.
_within_validator_process: ContextVar[bool] = ContextVar("within_validator_process", default=False)


@contextmanager
def validator_process_context() -> Iterator[None]:
    token = _within_validator_process.set(True)
    try:
        yield
    finally:
        _within_validator_process.reset(token)


MAX_EXPRESSION_LENGTH: int = 500
DEFAULT_EVALUATION_TIMEOUT: float = 5.0

# Safe AST nodes permitted for mathematical expression evaluation
SAFE_AST_NODES = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Constant,
    ast.Name,
    ast.Call,
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.FloorDiv,
    ast.Mod,
    ast.Pow,
    ast.UAdd,
    ast.USub,
    ast.Load,
)

# Approved mathematical functions permitted in AST call nodes
SAFE_MATH_CALLS = {
    "sqrt",
    "cbrt",
    "sin",
    "cos",
    "tan",
    "cot",
    "sec",
    "csc",
    "asin",
    "acos",
    "atan",
    "arcsin",
    "arccos",
    "arctan",
    "sinh",
    "cosh",
    "tanh",
    "log",
    "ln",
    "log10",
    "log2",
    "exp",
    "abs",
    "factorial",
    "pi",
    "E",
    "oo",
}

# Python builtins that must never be referenced or executed via sympify
DISALLOWED_IDENTIFIERS = set(dir(builtins)) - {"abs"}


def is_safe_math_ast(expr: str) -> bool:
    """
    Validate that a python math expression string contains only safe mathematical
    AST nodes, preventing Remote Code Execution (RCE) via sympify / eval.
    """
    try:
        tree = ast.parse(expr, mode="eval")
    except Exception:
        return False

    for node in ast.walk(tree):
        if not isinstance(node, SAFE_AST_NODES):
            return False
        if isinstance(node, ast.Constant):
            if not isinstance(node.value, (int, float, complex)):
                return False
        elif isinstance(node, ast.Name):
            if node.id.startswith("_") or node.id in DISALLOWED_IDENTIFIERS:
                return False
        elif isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name):
                return False
            if node.func.id not in SAFE_MATH_CALLS:
                return False
            if node.keywords:
                return False

    return True


class EvaluationStatus(str, Enum):
    """Status of mathematical CAS evaluation."""

    VERIFIED = "verified"  # Mathematically verified correct
    FAILED = "failed"  # Mathematically disproved or wrong answer
    DOMAIN_ERROR = "domain_error"  # Domain violation (zero denominator, negative root, etc.)
    UNSUPPORTED = "unsupported"  # Out-of-scope math family or unparseable expression
    TIMEOUT = "timeout"  # Computation timed out


class EvaluationResult:
    """Standardized outcome of mathematical evaluation."""

    def __init__(
        self,
        status: EvaluationStatus,
        passed: bool,
        confidence: str,
        detail: Optional[str] = None,
        errors: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self.status = status
        self.passed = passed
        self.confidence = confidence
        self.detail = detail
        self.errors = errors or []
        self.metadata = metadata or {}

    def __bool__(self) -> bool:
        return self.passed

    def to_check_result(self, check_name: str = "answer_verified") -> CheckResult:
        """
        Convert to a standard CheckResult for aggregator / report.
        Preserves status and confidence for downstream handoff (e.g. TV7 rule fallback).
        """
        return CheckResult(
            check_name=check_name,
            passed=self.passed,
            detail=self.detail,
            errors=self.errors,
            status=self.status.value,
            confidence=self.confidence,
        )

    def to_dict(self) -> Dict[str, Any]:
        return {
            "status": self.status.value,
            "passed": self.passed,
            "confidence": self.confidence,
            "detail": self.detail,
            "errors": self.errors,
        }


def clean_latex(text: str) -> str:
    """Pre-process and clean LaTeX mathematical string for SymPy parsing."""
    if not text:
        return ""

    s = text.strip()
    # Strip outer single and double dollars
    if s.startswith("$$") and s.endswith("$$") and len(s) >= 4:
        s = s[2:-2].strip()
    elif s.startswith("$") and s.endswith("$") and len(s) >= 2:
        s = s[1:-1].strip()
    elif s.startswith(r"\(") and s.endswith(r"\)") and len(s) >= 4:
        s = s[2:-2].strip()
    elif s.startswith(r"\[") and s.endswith(r"\]") and len(s) >= 4:
        s = s[2:-2].strip()

    # Normalize macros
    s = re.sub(r"\\(?:d|t)?frac\s*(?=\{)", r"\\frac", s)
    s = re.sub(r"\\left|\\right", "", s)
    s = re.sub(r"\\cdot|\\times", "*", s)
    return s.strip()


def _parse_integer_sum(cleaned: str) -> Optional[Any]:
    """Parse an unambiguous integer/one-letter sum without loading LaTeX.

    Everything else keeps the existing strict LaTeX-first parser. Construct
    expressions from a restricted AST; never evaluate user-provided Python.
    """
    # Do not broaden the legacy parser's accepted numeric spelling.
    if re.search(r"(?<![0-9])0[0-9]+", cleaned):
        return None
    if not re.fullmatch(r"[0-9a-zA-Z+()\s-]+", cleaned):
        return None
    # Python would turn base-prefixed literals such as 0x10 into integers;
    # LaTeX may interpret their letters as symbols. Keep them on its parser.
    if re.search(r"[0-9][a-zA-Z]|[a-zA-Z][0-9]", cleaned):
        return None
    try:
        tree = ast.parse(cleaned, mode="eval")
    except (SyntaxError, ValueError, RecursionError):
        return None
    allowed = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Add, ast.Sub,
               ast.UAdd, ast.USub, ast.Constant, ast.Name, ast.Load)
    for node in ast.walk(tree):
        if not isinstance(node, allowed):
            return None
        if isinstance(node, ast.Constant) and type(node.value) is not int:
            return None
        if isinstance(node, ast.Name) and not re.fullmatch(r"[a-zA-Z]", node.id):
            return None
    from sympy import Integer, Symbol  # type: ignore[import-untyped]

    def build(node: ast.AST) -> Any:
        if isinstance(node, ast.Constant):
            return Integer(node.value)
        if isinstance(node, ast.Name):
            return Symbol(node.id)
        if isinstance(node, ast.UnaryOp):
            value = build(node.operand)
            return -value if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.BinOp):
            left, right = build(node.left), build(node.right)
            return left - right if isinstance(node.op, ast.Sub) else left + right
        raise ValueError("Unsupported sum node.")

    try:
        return build(tree.body)
    except RecursionError:
        return None


def _parse_integer_quadratic(cleaned: str) -> Optional[Any]:
    """Construct only univariate integer polynomials of degree at most two.

    This existing LaTeX subset needs no grammar startup. All other syntax keeps
    the strict LaTeX parser, including powers with braces and mixed variables.
    """
    if re.search(r"[0-9]\s+[0-9]", cleaned):
        return None  # Never merge separate numeric tokens.
    compact = re.sub(r"\s+", "", cleaned)
    if re.search(r"(?<![0-9])0[0-9]+", compact):
        return None  # Leading-zero coefficients/constants keep the existing parser.
    if re.search(r"[0-9][eE][+-][0-9]", compact):
        return None  # Ambiguous scientific notation stays on the existing parser.
    term = r"(?:[0-9]*[a-zA-Z](?:\^[12])?|[0-9]+)"
    if not re.fullmatch(rf"[+-]?{term}(?:[+-]{term})*", compact):
        return None
    variables = set(re.findall(r"[a-zA-Z]", compact))
    if len(variables) != 1:
        return None
    from sympy import Integer, Symbol  # type: ignore[import-untyped]

    symbol = Symbol(next(iter(variables)))
    result = Integer(0)
    for signed in re.findall(r"[+-]?[^+-]+", compact):
        sign = -1 if signed.startswith("-") else 1
        body = signed.lstrip("+-")
        match = re.fullmatch(r"([0-9]*)([a-zA-Z])(?:\^([12]))?", body)
        if match:
            coefficient, _, power = match.groups()
            result += sign * Integer(coefficient or "1") * symbol ** int(power or "1")
        else:
            result += sign * Integer(body)
    return result


def parse_to_sympy(expr_str: str) -> Tuple[Optional[Any], Optional[str]]:
    """
    Parse a mathematical string or LaTeX expression into a SymPy expression.
    Enforces the 500-character upper bound and strict parsing.
    Returns (expression, error_message).
    """
    if len(expr_str) > MAX_EXPRESSION_LENGTH:
        return (
            None,
            f"Expression exceeds maximum length of {MAX_EXPRESSION_LENGTH} characters (len={len(expr_str)}).",
        )

    cleaned = clean_latex(expr_str)
    if not cleaned:
        return None, "Empty expression."

    # Reject dangling operators or unclosed expressions (e.g. "2 +", "x -", "2 *")
    if re.search(r"[+\-*/^=,\\]\s*$", cleaned):
        return None, f"Expression '{cleaned}' has trailing or dangling operators."

    fraction = literal_fraction(cleaned)
    if fraction is not None:
        from sympy import Rational

        return Rational(fraction.numerator, fraction.denominator), None

    integer_sum = _parse_integer_sum(cleaned)
    if integer_sum is not None:
        return integer_sum, None

    quadratic = _parse_integer_quadratic(cleaned)
    if quadratic is not None:
        return quadratic, None

    # First attempt: parse_latex with strict=True
    try:
        from sympy.parsing.latex import parse_latex  # type: ignore[import-untyped]

        parsed = parse_latex(cleaned, strict=True)
        return parsed, None
    except Exception:
        pass

    # Second attempt: regex translation to Python math syntax + sympify
    try:
        from sympy import sympify  # type: ignore[import-untyped]

        py_str = cleaned
        # \frac{a}{b} -> ((a)/(b))
        py_str = re.sub(r"\\(?:d)?frac\{([^{}]+)\}\{([^{}]+)\}", r"((\1)/(\2))", py_str)
        # \sqrt{a} -> sqrt(a)
        py_str = re.sub(r"\\sqrt\{([^{}]+)\}", r"sqrt(\1)", py_str)
        # Implicit multiplication between digit and variable (e.g. 5x -> 5*x)
        py_str = re.sub(r"(\d)\s*([a-zA-Z])", r"\1*\2", py_str)
        py_str = py_str.replace("^", "**")

        # If backslash remains, it is unparsed LaTeX
        if "\\" in py_str:
            return None, f"Unrecognized LaTeX macro in expression: '{cleaned}'"

        # Reject trailing operators again after substitution
        if re.search(r"[+\-*/^=,\\]\s*$", py_str):
            return None, f"Expression '{py_str}' has trailing operator."

        # AST whitelist check before passing to sympify to prevent RCE
        if not is_safe_math_ast(py_str):
            return None, f"Expression '{py_str}' contains unsafe or disallowed syntax."

        parsed = sympify(py_str)
        return parsed, None
    except Exception as exc:
        return None, f"Could not parse expression '{cleaned}': {exc}"


def _check_domain_internal(expr: Any, val_dict: Dict[Any, Any]) -> Tuple[bool, Optional[str]]:
    """
    Check mathematical domain of expression when evaluated at given symbol values.
    Verifies:
    1. Denominators != 0
    2. Even root arguments >= 0
    3. Logarithm arguments > 0
    """
    from sympy import Pow, Rational, fraction, log  # type: ignore[import-untyped]

    try:
        # 1. Denominator check from fraction
        numer, denom = fraction(expr)
        if denom != 1:
            denom_eval = denom.subs(val_dict)
            try:
                if complex(denom_eval.evalf()) == 0:
                    return False, f"Denominator equals zero when substituting {val_dict}."
            except Exception:
                pass

        # 2. Check all Pow nodes (negative exponents for denominators, even fractional for roots)
        for p in expr.atoms(Pow):
            base, exp = p.as_base_exp()
            # Negative power -> denominator
            if exp < 0:
                base_val = base.subs(val_dict)
                try:
                    if complex(base_val.evalf()) == 0:
                        return (
                            False,
                            f"Denominator '{base}' equals zero when substituting {val_dict}.",
                        )
                except Exception:
                    pass
            # Even root -> radicand must be >= 0
            if isinstance(exp, Rational) and exp.q % 2 == 0:
                base_val = base.subs(val_dict)
                try:
                    f_val = float(base_val.evalf())
                    if f_val < 0:
                        return (
                            False,
                            f"Radicand '{base}' is negative ({f_val}) in real domain when substituting {val_dict}.",
                        )
                except Exception:
                    pass

        # 3. Check logarithm nodes
        for node in expr.atoms(log):
            arg = node.args[0]
            val = arg.subs(val_dict)
            try:
                f_val = float(val.evalf())
                if f_val <= 0:
                    return (
                        False,
                        f"Logarithm argument '{arg}' is non-positive ({f_val}) when substituting {val_dict}.",
                    )
            except Exception:
                pass

    except Exception as e:
        logger.debug("Domain check encountered exception: %s", e)

    return True, None


def _verify_solution_internal(
    equation_str: str,
    candidate_answer_str: str,
    variable_name: str = "x",
    solution_mode: str = "one_solution",
    domain: str = "real",
) -> Tuple[EvaluationStatus, str]:
    """
    Internal calculation function to verify if candidate_answer_str is a valid solution
    to equation_str. Runs inside isolated worker process.
    """
    from sympy import (  # type: ignore[import-untyped]
        EmptySet,
        Eq,
        simplify,
        solve,
        symbols,
    )

    cleaned_eq = clean_latex(equation_str)
    cleaned_ans = clean_latex(candidate_answer_str)

    invalid_answer = _invalid_answer_token(cleaned_ans)
    if invalid_answer is not None:
        return EvaluationStatus.UNSUPPORTED, invalid_answer

    # 1. Parse equation
    if "=" in cleaned_eq:
        lhs_str, rhs_str = cleaned_eq.split("=", 1)
        lhs_expr, err_lhs = parse_to_sympy(lhs_str)
        rhs_expr, err_rhs = parse_to_sympy(rhs_str)
        if lhs_expr is None or rhs_expr is None:
            return (
                EvaluationStatus.UNSUPPORTED,
                f"Equation cannot be parsed: {err_lhs or err_rhs}",
            )
        equation = Eq(lhs_expr, rhs_expr)
    else:
        # If no '=', assume f(x) = 0
        lhs_expr, err_lhs = parse_to_sympy(cleaned_eq)
        if lhs_expr is None:
            return (
                EvaluationStatus.UNSUPPORTED,
                f"Expression cannot be parsed: {err_lhs}",
            )
        equation = Eq(lhs_expr, 0)

    # Detect variable symbol
    var_sym = symbols(variable_name)
    free_syms = equation.free_symbols
    if free_syms:
        # Pick the matching symbol or the first available
        for s in free_syms:
            if s.name == variable_name:
                var_sym = s
                break
        else:
            var_sym = list(free_syms)[0]

    # 2. Extract candidate values
    # Candidate answer can be "x = 2", "2", "x = 1; x = 3", etc.
    candidate_values: List[Any] = []

    # Handle multiple values separated by ';' or 'hoặc'
    from app.services.validator.logic_checker import _parse_set_expr

    set_values = _parse_set_expr(cleaned_ans)
    parts = set_values if set_values is not None else re.split(r"[;,]|\bhoặc\b", cleaned_ans)
    for part in parts:
        part_clean = part.strip()
        if not part_clean:
            return EvaluationStatus.UNSUPPORTED, "Empty candidate solution element."
        if "=" in part_clean:
            _, val_part = part_clean.split("=", 1)
            val_part = val_part.strip()
        else:
            val_part = part_clean

        if domain == "complex" and val_part in {"i", "+i", "-i"}:
            from sympy import I
            parsed_val, err_val = (-I if val_part == "-i" else I), None
        else:
            parsed_val, err_val = parse_to_sympy(val_part)
        if parsed_val is None:
            # Philip: Do not silently ignore unparseable parts!
            return (
                EvaluationStatus.UNSUPPORTED,
                f"Part '{val_part}' of candidate answer could not be parsed: {err_val}",
            )
        candidate_values.append(parsed_val)

    if not candidate_values and not (solution_mode == "all_solutions" and set_values == []):
        return (
            EvaluationStatus.UNSUPPORTED,
            f"Candidate answer '{candidate_answer_str}' could not be parsed to mathematical value.",
        )

    # 3. Check domain for candidate values
    for val in candidate_values:
        if domain == "real" and val.is_real is not True:
            return (EvaluationStatus.FAILED if val.is_real is False else EvaluationStatus.UNSUPPORTED), "Candidate is not a proven real value."
        val_map = {var_sym: val}
        ok_domain, domain_err = _check_domain_internal(equation.lhs - equation.rhs, val_map)
        if not ok_domain:
            return (
                EvaluationStatus.DOMAIN_ERROR,
                domain_err or "Domain constraint violated.",
            )

    # 4. Substitute candidate values into equation (exact equality, no fuzzy 1e-9 threshold)
    for val in candidate_values:
        diff = simplify(equation.lhs.subs(var_sym, val) - equation.rhs.subs(var_sym, val))
        is_zero = diff == 0 or diff == 0.0 or getattr(diff, "is_zero", False) is True

        if not is_zero:
            return (
                EvaluationStatus.FAILED,
                f"Candidate value '{val}' does not satisfy equation: LHS - RHS = {diff}.",
            )

    if solution_mode == "all_solutions":
        from sympy import FiniteSet, S, solveset

        if len(equation.free_symbols) != 1:
            return EvaluationStatus.UNSUPPORTED, "Complete solution verification requires one variable."
        actual = solveset(equation, var_sym, domain=S.Complexes if domain == "complex" else S.Reals)
        if actual is not S.EmptySet and not isinstance(actual, FiniteSet):
            return EvaluationStatus.UNSUPPORTED, "The complete solution set is not a supported finite set."
        supplied = FiniteSet(*candidate_values)
        equal = supplied.is_subset(actual) and actual.is_subset(supplied)
        if equal is None:
            return EvaluationStatus.UNSUPPORTED, "Solution set equality could not be established."
        if not equal:
            return EvaluationStatus.FAILED, "Candidate answer does not contain exactly the complete solution set."
        return EvaluationStatus.VERIFIED, "Verified complete solution set."

    # 5. Check if equation has expected solutions
    try:
        solved_roots = solve(equation, var_sym)
        if solved_roots == EmptySet or len(solved_roots) == 0:
            return EvaluationStatus.FAILED, "Equation has no solutions in SymPy."
    except Exception:
        # Solving general equation might be out of scope, but candidate satisfied it
        pass

    return (
        EvaluationStatus.VERIFIED,
        f"Verified: candidate answer '{candidate_answer_str}' satisfies the mathematical equation.",
    )


def _invalid_answer_token(cleaned_answer: str) -> str | None:
    """Reject obvious syntax errors before starting an expensive CAS worker."""
    for part in re.split(r"[;,]|\bhoặc\b", cleaned_answer):
        value = part.strip()
        if value and (
            re.search(r"[+\-*/^=,\\]\s*$", value) or any(char in value for char in "?!@#$%&")
        ):
            return f"Candidate answer contains invalid or dangling token: '{value}'."
    return None


def extract_equation_from_text(text: str) -> Optional[str]:
    """
    Heuristically extract a mathematical equation from a question text.
    Looks for LaTeX inline math containing '=' or equations like 'x^2 - 4x + 3 = 0'.
    """
    if not text:
        return None

    # Search for $...=...$
    math_matches = re.findall(r"\$([^\$]+=[^\$]+)\$", text)
    if math_matches:
        # Return the longest equation found
        return max(math_matches, key=len)

    # Search for $$...=...$$
    display_matches = re.findall(r"\$\$([^\$]+=[^\$]+)\$\$", text)
    if display_matches:
        return max(display_matches, key=len)

    return None


def verify_equation_solution(
    equation_str: str,
    candidate_answer_str: str,
    timeout: float = DEFAULT_EVALUATION_TIMEOUT,
    solution_mode: str = "one_solution",
    domain: str = "real",
) -> EvaluationResult:
    """
    Verify whether candidate_answer_str satisfies equation_str.
    Executes in an isolated worker process with strict timeout.
    """
    if len(equation_str) > MAX_EXPRESSION_LENGTH:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=f"Equation exceeds maximum length bound of {MAX_EXPRESSION_LENGTH} characters.",
        )

    if len(candidate_answer_str) > MAX_EXPRESSION_LENGTH:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=f"Candidate answer exceeds maximum length bound of {MAX_EXPRESSION_LENGTH} characters.",
        )

    invalid_answer = _invalid_answer_token(clean_latex(candidate_answer_str))
    if invalid_answer is not None:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=invalid_answer,
        )

    if _within_validator_process.get():
        try:
            status, detail_msg = _verify_solution_internal(equation_str, candidate_answer_str, "x", solution_mode, domain)
        except Exception as exc:
            return EvaluationResult(
                status=EvaluationStatus.UNSUPPORTED,
                passed=False,
                confidence="rule_only",
                detail=f"CAS execution error: {type(exc).__name__}: {exc}",
            )
    else:
        proc_res = run_with_timeout(
            _verify_solution_internal,
            args=(equation_str, candidate_answer_str, "x", solution_mode, domain),
            timeout=timeout,
        )

        if proc_res.timed_out:
            return EvaluationResult(
                status=EvaluationStatus.TIMEOUT,
                passed=False,
                confidence="rule_only",
                detail=f"SymPy evaluation timed out after {timeout:.1f}s.",
            )

        if not proc_res.success:
            return EvaluationResult(
                status=EvaluationStatus.UNSUPPORTED,
                passed=False,
                confidence="rule_only",
                detail=f"Process runner error: {proc_res.error}",
            )

        status, detail_msg = proc_res.data
    is_passed = status == EvaluationStatus.VERIFIED
    confidence = (
        "sympy_verified"
        if status
        in (EvaluationStatus.VERIFIED, EvaluationStatus.FAILED, EvaluationStatus.DOMAIN_ERROR)
        else "rule_only"
    )

    return EvaluationResult(
        status=status,
        passed=is_passed,
        confidence=confidence,
        detail=detail_msg,
        errors=[] if is_passed else [detail_msg],
    )


DISALLOWED_MATH_SYMBOLS = re.compile(
    r"(?:\\in|\\notin|\\subset|\\ne|\\neq|\\ge|\\le|\\geq|\\leq|\\gt|\\lt|[><]=?|≥|≤|≠|,|;|\\dots)"
)

CALCULATION_OR_CONDITION_WORDS = re.compile(
    r"\b(?:"
    r"tính|giá\s*trị|biểu\s*thức|rút\s*gọn|đạo\s*hàm|nguyên\s*hàm|tích\s*phân|xác\s*suất|bằng\s*bao\s*nhiêu|"
    r"thể\s*tích|diện\s*tích|khoảng\s*cách|tọa\s*độ|góc|số\s*nghiệm|tổng\s*(?:các\s*)?nghiệm|tích\s*(?:các\s*)?nghiệm|"
    r"dương|âm|nguyên|hữu\s*tỉ|vô\s*tỉ|lớn\s*nhất|nhỏ\s*nhất|cực\s*đại|cực\s*tiểu|"
    r"điều\s*kiện|với\s*điều\s*kiện|với|thỏa\s*mãn|thỏa|sao\s*cho|"
    r"thuộc|khoảng|đoạn"
    r")\b",
    re.IGNORECASE,
)

SUPPORTED_STEM_PATTERNS = [
    # 1. "Giải [phương trình] <EQUATION>"
    r"(?:hãy\s*)?giải\s*(?:phương\s*trình)?\s*<EQUATION>\s*[.?:]?",
    # 2. "Tìm [tập] nghiệm [của phương trình] <EQUATION>"
    r"(?:hãy\s*)?tìm\s*(?:tập\s*)?nghiệm\s*(?:của\s*phương\s*trình)?\s*<EQUATION>\s*[.?:]?",
    # 3. "[Cho] phương trình <EQUATION> có [tập] nghiệm [là]"
    r"(?:cho\s*)?phương\s*trình\s*<EQUATION>\s*có\s*(?:tập\s*)?nghiệm\s*(?:là)?\s*[.?:]?",
    # 4. "[Cho] phương trình <EQUATION> [.] Tìm [tập] nghiệm / Nghiệm là gì [?]"
    r"(?:cho\s*)?phương\s*trình\s*<EQUATION>\s*[.,;:]?\s*(?:tìm\s*(?:tập\s*)?nghiệm|nghiệm\s*là\s*gì)\s*[?.]?",
    # 5. "[Hỏi] phương trình <EQUATION> có [tập] nghiệm [là]"
    r"(?:hỏi\s*)?phương\s*trình\s*<EQUATION>\s*có\s*(?:tập\s*)?nghiệm\s*(?:là)?\s*[.?:]?",
    # 6. "Xác định nghiệm [của phương trình] <EQUATION>"
    r"(?:hãy\s*)?xác\s*định\s*nghiệm\s*(?:của\s*phương\s*trình)?\s*<EQUATION>\s*[.?:]?",
]

SUPPORTED_STEM_REGEX = re.compile(
    r"^(?:" + "|".join(f"(?:{p})" for p in SUPPORTED_STEM_PATTERNS) + r")$",
    re.IGNORECASE,
)

_MATH_SEGMENTS = re.compile(r"\$\$([^$]+)\$\$|\$([^$]+)\$|\\\[(.*?)\\\]|\\\((.*?)\\\)")
_RECIPROCAL_MINIMUM_STEM = re.compile(
    r"(?:cho|với)\s+(?:(?:các|hai)\s+)?số\s+(?:thực\s+)?dương\s+"
    r"(?P<first>[a-z])\s*(?:,|\bvà\b)\s*(?P<second>[a-z])\s+"
    r"(?:thỏa(?:\s+mãn)?|thoả\s+mãn|sao\s+cho)\s+"
    r"(?P<sum_left>[a-z])\s*\+\s*(?P<sum_right>[a-z])\s*=\s*(?P<total>[0-9]+)\s*[,.;]?\s*"
    r"(?:tìm\s+)?(?:giá\s+trị\s+nhỏ\s+nhất|gtnn)\s+của\s+(?:biểu\s+thức\s+)?"
    r"(?:(?P<label>[a-z])\s*=\s*)?(?P<expression>.+?)\s*(?:là(?:\s+bao\s+nhiêu)?\s*[:.?]?|[.?])",
    re.IGNORECASE,
)
_RECIPROCAL_FRACTION_COMMAND = r"\\[dt]?frac\s*"
_RECIPROCAL_TERM = re.compile(
    rf"1\s*/\s*([a-zA-Z])|{_RECIPROCAL_FRACTION_COMMAND}" r"\{\s*1\s*\}\s*\{\s*([a-zA-Z])\s*\}"
)
_EXACT_NUMBER = re.compile(r"[+-]?[0-9]+(?:\.[0-9]+|\s*/\s*[0-9]+)?")
_EXACT_LATEX_FRACTION = re.compile(
    rf"([+-]?){_RECIPROCAL_FRACTION_COMMAND}" r"\{\s*([+-]?[0-9]+)\s*\}\s*\{\s*([0-9]+)\s*\}"
)


def _reciprocal_minimum_total(question_text: str) -> int | None:
    """Recognize the entire positive-variable stem, including its domain."""
    if len(question_text) > MAX_EXPRESSION_LENGTH:
        return None
    unwrapped = _MATH_SEGMENTS.sub(
        lambda match: next(part for part in match.groups() if part is not None), question_text
    )
    stem = _RECIPROCAL_MINIMUM_STEM.fullmatch(" ".join(unwrapped.split()))
    if stem is None:
        return None

    variables = {stem["first"], stem["second"]}
    if len(variables) != 2 or variables != {stem["sum_left"], stem["sum_right"]}:
        return None
    if stem["label"] in variables:
        return None
    terms = stem["expression"].split("+")
    if len(terms) != 2:
        return None
    denominators = set()
    for term in terms:
        reciprocal = _RECIPROCAL_TERM.fullmatch(term.strip())
        if reciprocal is None:
            return None
        denominators.add(reciprocal[1] or reciprocal[2])
    total = int(stem["total"])
    return total if denominators == variables and total > 0 else None


def _verify_reciprocal_minimum_answer(total: int, correct_answer: str) -> EvaluationResult:
    # Keep the option grammar finite and use exact SymPy rationals, not general parsing.
    if len(correct_answer) <= MAX_EXPRESSION_LENGTH:
        from sympy import Rational  # type: ignore[import-untyped]

        answer = clean_latex(correct_answer)
        fraction = _EXACT_LATEX_FRACTION.fullmatch(answer)
        try:
            value = None
            if fraction is not None:
                sign, numerator, denominator = fraction.groups()
                value = Rational((-1 if sign == "-" else 1) * int(numerator), int(denominator))
            elif _EXACT_NUMBER.fullmatch(answer):
                value = Rational(re.sub(r"\s+", "", answer))
        except (ValueError, ZeroDivisionError):
            value = None

        if value is not None and value.is_Rational:
            # For x,y > 0 with x+y=S, xy <= S²/4. Equality is attained at x=y=S/2.
            expected = Rational(4, total)
            matches = value == expected
            return EvaluationResult(
                status=EvaluationStatus.VERIFIED if matches else EvaluationStatus.FAILED,
                passed=matches,
                confidence="sympy_verified",
                detail=f"The minimum of the reciprocal sum is {expected}. The selected option is {value}.",
            )

    return EvaluationResult(
        status=EvaluationStatus.UNSUPPORTED, passed=False, confidence="rule_only",
        detail="The selected reciprocal-sum answer is not a supported exact number.",
    )


def verify_question_math(
    question_text: str,
    correct_answer: str,
    timeout: float = DEFAULT_EVALUATION_TIMEOUT,
    options: Sequence[str] | None = None,
) -> EvaluationResult:
    """
    Attempt formal mathematical verification of a question stem and its correct answer.
    Matches an entire supported equation-solving or positive reciprocal-sum
    minimum question without extra conditions.

    If question contains extra formulas, root selection conditions, intervals,
    or unsupported math, gracefully returns UNSUPPORTED with confidence 'rule_only'
    for Rule Fallback Checker (VAL-04 / TV7).

    Explicit full-set wording (`Giải [phương trình]`, `tập nghiệm`, `toàn bộ`,
    `tất cả`) and explicit single-root wording (`một nghiệm`) take precedence
    over option structure. For ambiguous stems, all options jointly determine
    scalar membership versus set equality; callers must pass the same context
    for designated and other options. Without options, ambiguous scalar answers
    retain the legacy membership-check contract.
    """
    if not question_text or not question_text.strip():
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail="Question text is empty.",
        )

    total = _reciprocal_minimum_total(question_text)
    if total is not None:
        return _verify_reciprocal_minimum_answer(total, correct_answer)

    # 1. Extract all mathematical segments (inline $...$, $$, \(...\), \[...\])
    math_segments = list(_MATH_SEGMENTS.finditer(question_text))
    if len(math_segments) == 0:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail="No mathematical equation found in question stem. Fallback to rule checking.",
        )

    if len(math_segments) > 1:
        # Multiple formulas -> supplementary condition (e.g. $x \in (0, 2)$, $x > 1/2$, $x \ne -1$)
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=(
                f"Question contains multiple mathematical segments ({len(math_segments)} found). "
                "Only single-equation root finding without additional conditions is supported in VAL-03. "
                "Fallback to rule checking."
            ),
        )

    # Single formula found
    seg = math_segments[0]
    formula = (seg.group(1) or seg.group(2) or seg.group(3) or seg.group(4) or "").strip()

    # Must contain exactly one '=' sign
    if formula.count("=") != 1:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=f"Mathematical segment '{formula}' is not a single algebraic equation. Fallback to rule checking.",
        )

    # Must not contain condition or inequality symbols inside formula (e.g. \in, \ne, >, <, comma)
    disallowed_symbol = DISALLOWED_MATH_SYMBOLS.search(formula)
    if disallowed_symbol:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=(
                f"Equation formula contains condition/inequality symbol ('{disallowed_symbol.group(0)}'). "
                "Fallback to rule checking."
            ),
        )

    # 2. Check surrounding natural language text for calculation/condition words
    stem_text = question_text[: seg.start()] + " " + question_text[seg.end() :]
    found_word = CALCULATION_OR_CONDITION_WORDS.search(stem_text)
    if found_word:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=(
                f"Question contains calculation or condition word ('{found_word.group(0)}'). "
                "Fallback to rule checking."
            ),
        )

    # 3. Full-stem whitelist verification: The entire question structure must match supported patterns
    normalized_replaced = re.sub(
        r"\s+", " ", question_text[: seg.start()] + "<EQUATION>" + question_text[seg.end() :]
    ).strip()
    domain = "complex" if re.search(r"trong\s+(?:tập\s+)?(?:số\s+)?phức", normalized_replaced, re.IGNORECASE) else "real"
    normalized_replaced = re.sub(r"\s*trong\s+(?:tập\s+)?(?:số\s+)?(?:thực|phức)\b", "", normalized_replaced, flags=re.IGNORECASE)
    one_solution_stem = re.fullmatch(r"(?:hãy\s*)?(?:tìm\s*một\s*nghiệm\s*(?:của\s*phương\s*trình)?|(?:cho\s*)?phương\s*trình)\s*<EQUATION>\s*(?:có\s*một\s*nghiệm\s*(?:là)?)?\s*[.?:]?", normalized_replaced, re.IGNORECASE)
    one_solution_stem = one_solution_stem if re.search(r"\bmột\s+nghiệm\b", normalized_replaced, re.IGNORECASE) else None
    if not SUPPORTED_STEM_REGEX.fullmatch(normalized_replaced) and not one_solution_stem:
        return EvaluationResult(
            status=EvaluationStatus.UNSUPPORTED,
            passed=False,
            confidence="rule_only",
            detail=(
                f"Question structure '{normalized_replaced}' did not match supported single-equation question patterns. "
                "Any additional conditions outside math delimiters or unclassified phrasing require rule fallback."
            ),
        )

    # Explicit stem semantics take precedence over option structure.
    explicit_solve_stem = bool(
        re.fullmatch(
            r"(?:hãy\s*)?giải\s*(?:phương\s*trình)?\s*<EQUATION>\s*[.?:]?",
            normalized_replaced,
            re.IGNORECASE,
        )
    )
    explicit_full_set = explicit_solve_stem or bool(
        re.search(r"\btập\s+nghiệm\b|\btoàn\s+bộ\b|\btất\s+cả\b", normalized_replaced, re.IGNORECASE)
    )
    if explicit_full_set:
        solution_mode = "all_solutions"
    elif one_solution_stem:
        solution_mode = "one_solution"
    else:
        # Resolve ambiguous legacy wording once from the whole option set. Distractors
        # must use the same semantics as the designated answer, regardless of order.
        from app.services.validator.logic_checker import _parse_set_expr

        choices = options if options else [correct_answer]
        set_shapes = [_parse_set_expr(clean_latex(str(value))) is not None for value in choices]
        if all(set_shapes):
            solution_mode = "all_solutions"
        elif not any(set_shapes):
            # Legacy scalar-only helpers check membership. For MCQ context require
            # every option to be a proven scalar, never infer from the selected key.
            if options:
                for choice in choices:
                    scalar_text = clean_latex(str(choice))
                    scalar_text = re.sub(r"^x\s*=\s*", "", scalar_text)
                    scalar, _ = parse_to_sympy(scalar_text)
                    if scalar is None or getattr(scalar, "is_number", False) is not True:
                        return EvaluationResult(
                            status=EvaluationStatus.UNSUPPORTED,
                            passed=False,
                            confidence="rule_only",
                            detail="Options do not establish scalar root semantics.",
                        )
            solution_mode = "one_solution"
        else:
            return EvaluationResult(
                status=EvaluationStatus.UNSUPPORTED,
                passed=False,
                confidence="rule_only",
                detail="Mixed scalar and set options leave solution semantics ambiguous.",
            )

    # 4. Perform CAS verification in isolated process
    return verify_equation_solution(
        equation_str=formula,
        candidate_answer_str=correct_answer,
        timeout=timeout,
        solution_mode=solution_mode,
        domain=domain,
    )


def verify_variant_math(
    variant: Any,
    timeout: float = DEFAULT_EVALUATION_TIMEOUT,
) -> EvaluationResult:
    """
    Convenience wrapper to verify a GeneratedVariant, SourceQuestion,
    or duck-typed dictionary.
    """
    if isinstance(variant, dict):
        q_text = variant.get("question_text") or variant.get("stem_latex") or ""
        options = variant.get("options")
        ans = variant.get("correct_answer") or variant.get("correct_option") or ""
    else:
        options = getattr(variant, "options", None)
        q_text = (
            getattr(variant, "question_text", None) or getattr(variant, "stem_latex", None) or ""
        )
        ans = (
            getattr(variant, "correct_answer", None)
            or getattr(variant, "correct_option", None)
            or ""
        )

    return verify_question_math(
        question_text=q_text,
        correct_answer=ans,
        timeout=timeout,
        options=options,
    )
