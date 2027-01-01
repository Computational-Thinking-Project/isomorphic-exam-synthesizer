"""
Answer Logic & Duplicate Checker (VAL-02).

Validates:
1. Designated correct answer is valid, unambiguous, and matches one of the 4 options.
2. The 4 options are mutually unique, with no textual or symbolic duplicates
   (e.g., verifying '1/2' vs '0.5' or equivalent expressions using SymPy).

Note:
Checking that an answer matches an option confirms option integrity.
It does NOT mathematically prove that this designated answer is the correct
solution to the problem stem (which is verified by VAL-03 SymPy Evaluator / VAL-04 Rule Checker).
"""

import ast
import builtins
import logging
import re
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from typing import Any, List, Optional, Sequence, Set, Tuple

from app.services.validator.base import CheckResult
from app.services.validator.rational import literal_fraction

logger = logging.getLogger(__name__)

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


def is_natural_language_text(s: str) -> bool:
    """Check if string is natural language text rather than a pure math expression."""
    return bool(re.search(r"[a-zA-ZÀ-ỹ]{2,}\s+[a-zA-ZÀ-ỹ]{2,}", s))


def normalize_latex_string(text: str) -> str:
    """
    Clean and normalize math/LaTeX strings for textual comparison:
    - Strip outer math delimiters ('$', '$$', '\\(', '\\)')
    - Normalize whitespace
    - Normalize common LaTeX macros like '\\dfrac' -> '\\frac'
    """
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

    # Normalize common macros
    s = re.sub(r"\\dfrac(?={)", r"\\frac", s)
    s = re.sub(r"\\left|\\right", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def _extract_balanced_group(text: str, start_pos: int, open_ch: str = "{", close_ch: str = "}") -> Optional[Tuple[str, int]]:
    """Extract balanced delimiter content starting at start_pos."""
    if start_pos >= len(text) or text[start_pos] != open_ch:
        return None
    depth = 0
    for i in range(start_pos, len(text)):
        ch = text[i]
        if ch == open_ch and (i == 0 or text[i - 1] != "\\"):
            depth += 1
        elif ch == close_ch and (i == 0 or text[i - 1] != "\\"):
            depth -= 1
            if depth == 0:
                return text[start_pos + 1 : i], i + 1
    return None


def _split_top_level(text: str, sep: str) -> List[str]:
    """Split text on separator only at depth 0 of (), [], {}."""
    parts: List[str] = []
    depth_paren = depth_brack = depth_brace = 0
    start = 0
    i = 0
    n = len(text)
    sep_len = len(sep)
    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n:
            nxt = text[i + 1]
            if nxt in "{}":
                # Escaped brace delimiter inside set/math
                if nxt == "{":
                    depth_brace += 1
                else:
                    depth_brace = max(0, depth_brace - 1)
                i += 2
                continue
        if ch == "(":
            depth_paren += 1
        elif ch == ")":
            depth_paren = max(0, depth_paren - 1)
        elif ch == "[":
            depth_brack += 1
        elif ch == "]":
            depth_brack = max(0, depth_brack - 1)
        elif ch == "{":
            depth_brace += 1
        elif ch == "}":
            depth_brace = max(0, depth_brace - 1)
        elif (
            depth_paren == 0
            and depth_brack == 0
            and depth_brace == 0
            and text.startswith(sep, i)
        ):
            parts.append(text[start:i].strip())
            i += sep_len
            start = i
            continue
        i += 1
    parts.append(text[start:].strip())
    return parts


def _convert_latex_to_python(cleaned: str) -> Optional[str]:
    """Convert common LaTeX expressions (with nested braces and standard functions)
    into safe Python syntax for AST-checked SymPy parsing."""
    py_str = cleaned

    # 1. \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b} with nested braces
    frac_pat = re.compile(r"\\(?:d|t)?frac(?=[^a-zA-Z]|$)")
    while True:
        m = frac_pat.search(py_str)
        if not m:
            break
        idx = m.end()
        while idx < len(py_str) and py_str[idx].isspace():
            idx += 1
        num_res = _extract_balanced_group(py_str, idx, "{", "}")
        if not num_res:
            return None
        num_str, idx2 = num_res
        while idx2 < len(py_str) and py_str[idx2].isspace():
            idx2 += 1
        den_res = _extract_balanced_group(py_str, idx2, "{", "}")
        if not den_res:
            return None
        den_str, end_idx = den_res
        py_str = py_str[: m.start()] + f"(({num_str})/({den_str}))" + py_str[end_idx:]

    # 2. \sqrt[n]{a} and \sqrt{a} with nested braces
    sqrt_pat = re.compile(r"\\sqrt(?=[^a-zA-Z]|$)")
    while True:
        m = sqrt_pat.search(py_str)
        if not m:
            break
        idx = m.end()
        degree: Optional[str] = None
        while idx < len(py_str) and py_str[idx].isspace():
            idx += 1
        if idx < len(py_str) and py_str[idx] == "[":
            end_br = py_str.find("]", idx)
            if end_br == -1:
                return None
            degree = py_str[idx + 1 : end_br].strip()
            idx = end_br + 1
            while idx < len(py_str) and py_str[idx].isspace():
                idx += 1
        rad_res = _extract_balanced_group(py_str, idx, "{", "}")
        if not rad_res:
            return None
        rad_str, end_idx = rad_res
        if degree and degree != "2":
            rep = f"(({rad_str})**(1/({degree})))"
        else:
            rep = f"sqrt({rad_str})"
        py_str = py_str[: m.start()] + rep + py_str[end_idx:]

    # 3. \log_{b}(a), \log_b(a), \log(a), \ln(a)
    log_pat = re.compile(r"\\log(?=[^a-zA-Z]|$)")
    while True:
        m = log_pat.search(py_str)
        if not m:
            break
        idx = m.end()
        base_str: Optional[str] = None
        while idx < len(py_str) and py_str[idx].isspace():
            idx += 1
        if idx < len(py_str) and py_str[idx] == "_":
            idx += 1
            while idx < len(py_str) and py_str[idx].isspace():
                idx += 1
            if idx < len(py_str) and py_str[idx] == "{":
                b_res = _extract_balanced_group(py_str, idx, "{", "}")
                if not b_res:
                    return None
                base_str, idx = b_res
            else:
                m_b = re.match(r"([0-9]+|[a-zA-Z])", py_str[idx:])
                if not m_b:
                    return None
                base_str = m_b.group(1)
                idx += m_b.end()
            while idx < len(py_str) and py_str[idx].isspace():
                idx += 1
        if idx < len(py_str) and py_str[idx] == "(":
            a_res = _extract_balanced_group(py_str, idx, "(", ")")
        elif idx < len(py_str) and py_str[idx] == "{":
            a_res = _extract_balanced_group(py_str, idx, "{", "}")
        else:
            m_a = re.match(r"([0-9]+(?:\.[0-9]+)?|\\?[a-zA-Z]+)", py_str[idx:])
            if not m_a:
                return None
            a_res = (m_a.group(1), idx + m_a.end())
        if not a_res:
            return None
        arg_str, end_idx = a_res
        rep = f"log(({arg_str}), ({base_str}))" if base_str is not None else f"log(({arg_str}), 10)"
        py_str = py_str[: m.start()] + rep + py_str[end_idx:]

    # 4. \ln and trigonometric functions
    for cmd, py_fn in (
        ("ln", "log"),
        ("arcsin", "asin"),
        ("arccos", "acos"),
        ("arctan", "atan"),
        ("sin", "sin"),
        ("cos", "cos"),
        ("tan", "tan"),
        ("cot", "cot"),
    ):
        fn_pat = re.compile(rf"\\{cmd}(?=[^a-zA-Z]|$)")
        while True:
            m = fn_pat.search(py_str)
            if not m:
                break
            idx = m.end()
            while idx < len(py_str) and py_str[idx].isspace():
                idx += 1
            if idx < len(py_str) and py_str[idx] == "(":
                a_res = _extract_balanced_group(py_str, idx, "(", ")")
            elif idx < len(py_str) and py_str[idx] == "{":
                a_res = _extract_balanced_group(py_str, idx, "{", "}")
            else:
                m_a = re.match(r"([0-9]+(?:\.[0-9]+)?|\\?[a-zA-Z]+)", py_str[idx:])
                if not m_a:
                    return None
                a_res = (m_a.group(1), idx + m_a.end())
            if not a_res:
                return None
            arg_str, end_idx = a_res
            py_str = py_str[: m.start()] + f"{py_fn}({arg_str})" + py_str[end_idx:]

    # 5. Constants and operators
    py_str = re.sub(r"\\pi(?![a-zA-Z])", " pi ", py_str)
    py_str = re.sub(r"\\infty(?![a-zA-Z])", " oo ", py_str)
    py_str = re.sub(r"\\(?:cdot|times)(?![a-zA-Z])", " * ", py_str)
    py_str = py_str.replace("{", "(").replace("}", ")").replace("^", "**")

    # Implicit multiplication: digit followed by identifier/paren (never inside log2/log10)
    py_str = re.sub(r"(?<!log)(\d)\s*([a-zA-Z])", r"\1*\2", py_str)
    py_str = re.sub(r"(\d)\s*\(", r"\1*(", py_str)
    py_str = re.sub(r"\)\s*\(", ")*(", py_str)
    py_str = re.sub(r"\)\s*([a-zA-Z])", r")*\1", py_str)
    py_str = re.sub(r"\bpi\s*\(", "pi*(", py_str)
    return py_str.strip()


def _try_parse_to_sympy(expr_str: str) -> Optional[Any]:
    """
    Attempt to parse a LaTeX or math expression string into a SymPy expression.
    Enforces strict parsing and AST whitelisting to prevent partial parsing and RCE.
    Returns None if parsing fails or expression is invalid/unsafe.
    """
    cleaned = normalize_latex_string(expr_str)
    if not cleaned:
        return None

    # Reject dangling operators or unclosed expressions (e.g. "x +", "2 -", "3 *")
    if re.search(r"[+\-*/^=,\\]\s*$", cleaned):
        return None

    # First attempt: parse_latex with strict=True
    try:
        from sympy.parsing.latex import parse_latex  # type: ignore[import-untyped]

        # strict=True rejects expressions with trailing unparsed tokens (e.g. "x +")
        return parse_latex(cleaned, strict=True)
    except Exception:
        pass

    # Second attempt: convert common LaTeX patterns to sympy syntax
    try:
        from sympy import sympify  # type: ignore[import-untyped]

        py_str = _convert_latex_to_python(cleaned)
        if py_str is None:
            return None

        # If any backslash remains, it is unparsed LaTeX, do not pass to Python parser
        if "\\" in py_str:
            return None

        # Reject trailing operators again after substitution
        if re.search(r"[+\-*/^=,\\]\s*$", py_str):
            return None

        # Verify AST safety before passing to sympify to prevent RCE
        if not is_safe_math_ast(py_str):
            return None

        return sympify(py_str)
    except Exception:
        pass

    return None


_UNSAFE_CODE_TOKEN = re.compile(r"(?:__|\b(?:import|eval|exec|open|getattr|setattr|delattr)\b)")


def _has_balanced_parens_and_brackets(norm: str) -> bool:
    """Verify () and [] are properly nested and matched."""
    stack: List[str] = []
    pairs = {")": "(", "]": "["}
    for ch in norm:
        if ch in "([":
            stack.append(ch)
        elif ch in ")]":
            if not stack or stack[-1] != pairs[ch]:
                return False
            stack.pop()
    return not stack


def _has_malformed_math_syntax(raw: str, norm: str, *, allow_interval_brackets: bool = False) -> bool:
    """Detect malformed or unsafe math expressions that must remain inconclusive."""
    if not norm:
        return True
    if _UNSAFE_CODE_TOKEN.search(raw):
        return True
    # Trailing/dangling operator or bare backslash (e.g., "x +", "2 -", "3 *")
    if re.search(r"[+\-*/^=,\\]\s*$", norm):
        return True
    # Check curly brace balance (ignoring escaped braces \{ and \})
    sanitized = re.sub(r"\\[{}]", "", norm)
    depth = 0
    for ch in sanitized:
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                return True
    if depth != 0:
        return True
    # Check () and [] balance unless explicitly validated as an interval/union
    if not allow_interval_brackets and not _has_balanced_parens_and_brackets(norm):
        return True
    # Check unescaped '$' parity on raw string
    no_escaped = re.sub(r"\\\$", "", raw)
    no_display = re.sub(r"\$\$", "", no_escaped)
    if no_display.count("$") % 2 != 0:
        return True
    return False


def _parse_set_expr(norm: str) -> Optional[List[str]]:
    """Parse a finite set such as '\\{1; 2\\}' or '{1; 2}' into element strings."""
    norm = re.sub(r"^S\s*=\s*", "", norm).strip()
    if norm.startswith(r"\{") and norm.endswith(r"\}") and len(norm) >= 4:
        inner = norm[2:-2].strip()
    elif norm.startswith("{") and norm.endswith("}") and len(norm) >= 2:
        inner = norm[1:-1].strip()
    else:
        return None
    if not inner:
        return []
    elements = _split_top_level(inner, ";" if len(_split_top_level(inner, ";")) > 1 else ",")
    if any(not elem for elem in elements):
        return None
    return elements


def _parse_interval_union(norm: str) -> Optional[List[Tuple[str, str, str, str]]]:
    """Parse an interval or '\\cup'-union of intervals into (left_br, left, right, right_br)."""
    segments = _split_top_level(norm, r"\cup")
    if not segments:
        return None
    intervals: List[Tuple[str, str, str, str]] = []
    for seg in segments:
        s = seg.strip()
        if len(s) < 5 or s[0] not in "([" or s[-1] not in ")]":
            return None
        left_br, right_br = s[0], s[-1]
        inner = s[1:-1].strip()
        if not _has_balanced_parens_and_brackets(inner):
            return None
        parts = _split_top_level(inner, ";")
        if len(parts) != 2 or not parts[0] or not parts[1]:
            return None
        intervals.append((left_br, parts[0], parts[1], right_br))
    return intervals


def _parse_tuple_or_point(norm: str) -> Optional[Tuple[str, List[str]]]:
    """Parse an ordered coordinate/vector tuple like 'A(1; 2; -3)' or '(1; 2; 3)'."""
    m = re.match(r"^((?:\\vec\s*\{[^{}]+\}|[A-Za-z](?:_[0-9a-zA-Z]+)?))?\s*\((.+)\)$", norm)
    if not m:
        return None
    prefix = re.sub(r"\s+", "", m.group(1) or "")
    inner = m.group(2).strip()
    if not _has_balanced_parens_and_brackets(inner):
        return None
    parts = _split_top_level(inner, ";")
    if len(parts) < 2 or any(not p for p in parts):
        return None
    # Unlabeled 2-tuples like (0; 2) are indistinguishable from open intervals
    # without context; require a point/vector label or >= 3 components here.
    if not prefix and len(parts) < 3:
        return None
    return prefix, parts


def _parse_degree_expr(norm: str) -> Optional[str]:
    """Parse an angle in degrees like '30^\\circ', '(15+15)^{\\circ}', or '30\\degree'."""
    m = re.fullmatch(r"(.+?)\s*(?:\^\s*\{\s*\\circ\s*\}|\^\s*\\circ|\\degree|°)", norm)
    if not m:
        return None
    inner = m.group(1).strip()
    return inner if inner else None


def _infinity_kind(expr: str) -> Optional[str]:
    compact = re.sub(r"\s+", "", expr)
    if compact in {r"-\infty", "-inf", "-∞"}:
        return "-inf"
    if compact in {r"+\infty", r"\infty", "+inf", "inf", "+∞", "∞"}:
        return "+inf"
    return None


Endpoint = Fraction | float  # floats are used only for infinities
Interval = tuple[Endpoint, Endpoint, bool, bool]
_DIFFERENCE = re.compile(r"(?:\\mathbb\{R\}|ℝ)\s*(?:\\setminus|\\backslash|∖)\s*\\\{(.+?)\\\}")


def _real_intervals(text: str) -> tuple[Interval, ...] | None:
    """Canonical nonempty intervals, including R minus one exact rational."""
    if len(text) > 1024:
        return None
    inf = float("inf")
    if text in {r"\mathbb{R}", "ℝ"}:
        return ((-inf, inf, False, False),)
    difference = _DIFFERENCE.fullmatch(text)
    if difference:
        point = _scalar_rational(difference[1].strip())
        if point is None:
            return None
        return ((-inf, point, False, False), (point, inf, False, False))
    if not text.startswith(("(", "[")) or ";" not in text:
        return None
    # Split first because mixed brackets such as (a;b] are not nested pairs.
    segments = re.split(r"\\cup(?![A-Za-z])|∪", text)
    if len(segments) > 16:
        return None
    intervals: list[Interval] = []
    for segment in segments:
        parts = _parse_interval_union(segment.strip())
        if not parts or len(parts) != 1:
            return None
        left, a, b, right = parts[0]
        lo = -inf if _infinity_kind(a) == "-inf" else _scalar_rational(a)
        hi = inf if _infinity_kind(b) == "+inf" else _scalar_rational(b)
        if lo is None or hi is None or lo >= hi:
            return None
        if (lo == -inf and left != "(") or (hi == inf and right != ")"):
            return None
        intervals.append((lo, hi, left == "[", right == "]"))
    merged: list[Interval] = []
    for start, end, lc, rc in sorted(intervals, key=lambda iv: (iv[0], not iv[2])):
        if merged:
            x, y, closed_x, closed_y = merged[-1]
            if start < y or (start == y and (lc or closed_y)):
                if end > y or (end == y and rc):
                    merged[-1] = (x, end, closed_x, rc)
                continue
        merged.append((start, end, lc, rc))
    return tuple(merged)


def _compare_endpoints(
    ep_a: str,
    ep_b: str,
    sympy_cache: Optional[dict[str, Optional[Any]]],
) -> Optional[bool]:
    inf_a = _infinity_kind(ep_a)
    inf_b = _infinity_kind(ep_b)
    if inf_a is not None or inf_b is not None:
        return inf_a == inf_b
    return are_expressions_equivalent(ep_a, ep_b, _sympy_cache=sympy_cache)


def _compare_intervals(
    iv_a: Tuple[str, str, str, str],
    iv_b: Tuple[str, str, str, str],
    sympy_cache: Optional[dict[str, Optional[Any]]],
) -> Optional[bool]:
    if iv_a[0] != iv_b[0] or iv_a[3] != iv_b[3]:
        return False
    left_eq = _compare_endpoints(iv_a[1], iv_b[1], sympy_cache)
    if left_eq is False:
        return False
    right_eq = _compare_endpoints(iv_a[2], iv_b[2], sympy_cache)
    if right_eq is False:
        return False
    if left_eq is True and right_eq is True:
        return True
    return None


def _compare_unordered_collections(
    items_a: Sequence[Any],
    items_b: Sequence[Any],
    item_eq: Any,
) -> Optional[bool]:
    """Compare two finite collections up to permutation and semantic deduplication."""
    def dedup(items: Sequence[Any]) -> Optional[List[Any]]:
        unique: List[Any] = []
        for candidate in items:
            matched = False
            for existing in unique:
                eq = item_eq(candidate, existing)
                if eq is None:
                    return None
                if eq is True:
                    matched = True
                    break
            if not matched:
                unique.append(candidate)
        return unique

    uniq_a = dedup(items_a)
    uniq_b = dedup(items_b)
    if uniq_a is None or uniq_b is None:
        return None
    if len(uniq_a) != len(uniq_b):
        return False
    used: set[int] = set()
    for elem_a in uniq_a:
        matched_idx: Optional[int] = None
        saw_inconclusive = False
        for idx, elem_b in enumerate(uniq_b):
            if idx in used:
                continue
            eq = item_eq(elem_a, elem_b)
            if eq is True:
                matched_idx = idx
                break
            if eq is None:
                saw_inconclusive = True
        if matched_idx is not None:
            used.add(matched_idx)
        elif saw_inconclusive:
            return None
        else:
            return False
    return True


def _compare_structured_math(
    norm_a: str,
    norm_b: str,
    sympy_cache: Optional[dict[str, Optional[Any]]],
) -> Optional[bool]:
    """Compare typed non-CAS math structures semantically."""
    set_a, set_b = _parse_set_expr(norm_a), _parse_set_expr(norm_b)
    tup_a, tup_b = _parse_tuple_or_point(norm_a), _parse_tuple_or_point(norm_b)
    deg_a, deg_b = _parse_degree_expr(norm_a), _parse_degree_expr(norm_b)
    # Check interval/union only when not already classified as a labeled point/3D tuple
    iv_a = None if tup_a is not None else _parse_interval_union(norm_a)
    iv_b = None if tup_b is not None else _parse_interval_union(norm_b)

    def kind_of(s: Any, t: Any, iv: Any, d: Any) -> Optional[str]:
        if s is not None:
            return "set"
        if t is not None:
            return "tuple"
        if iv is not None:
            return "interval"
        if d is not None:
            return "degree"
        return None

    kind_a = kind_of(set_a, tup_a, iv_a, deg_a)
    kind_b = kind_of(set_b, tup_b, iv_b, deg_b)
    if kind_a is not None and kind_b is not None and kind_a != kind_b:
        return False

    if set_a is not None and set_b is not None:
        return _compare_unordered_collections(
            set_a,
            set_b,
            lambda x, y: are_expressions_equivalent(x, y, _sympy_cache=sympy_cache),
        )

    if tup_a is not None and tup_b is not None:
        prefix_a, parts_a = tup_a
        prefix_b, parts_b = tup_b
        if prefix_a != prefix_b or len(parts_a) != len(parts_b):
            return False
        saw_inconclusive = False
        for pa, pb in zip(parts_a, parts_b):
            eq = are_expressions_equivalent(pa, pb, _sympy_cache=sympy_cache)
            if eq is False:
                return False
            if eq is None:
                saw_inconclusive = True
        return None if saw_inconclusive else True

    if iv_a is not None and iv_b is not None:
        return _compare_unordered_collections(
            iv_a,
            iv_b,
            lambda x, y: _compare_intervals(x, y, sympy_cache),
        )

    if deg_a is not None and deg_b is not None:
        return are_expressions_equivalent(deg_a, deg_b, _sympy_cache=sympy_cache)

    return None


def _compare_equations(
    norm_a: str,
    norm_b: str,
    *,
    _sympy_cache: Optional[dict[str, Optional[Any]]] = None,
) -> Optional[bool]:
    """
    Compare two equation strings for mathematical equivalence.
    Returns:
    - True if proven mathematically equivalent.
    - False if proven distinct.
    - None if inconclusive (e.g. unsupported structure, unparseable, or different variables).
    """
    lhs_a_str, rhs_a_str = norm_a.split("=", 1)
    lhs_b_str, rhs_b_str = norm_b.split("=", 1)

    lhs_a_clean = lhs_a_str.strip()
    rhs_a_clean = rhs_a_str.strip()
    lhs_b_clean = lhs_b_str.strip()
    rhs_b_clean = rhs_b_str.strip()

    # 1. Fast path: exact same LHS string (e.g., y' = ..., S = {...}, x = ...)
    if lhs_a_clean == lhs_b_clean:
        if re.fullmatch(r"^[a-zA-Z]$", lhs_a_clean):
            return are_expressions_equivalent(rhs_a_clean, rhs_b_clean, _sympy_cache=_sympy_cache)
        eq_rhs = are_expressions_equivalent(rhs_a_clean, rhs_b_clean, _sympy_cache=_sympy_cache)
        if eq_rhs is True:
            return True
        elif eq_rhs is False:
            return False

    # 2. Parse both equations to SymPy: e_a = lhs_a - rhs_a, e_b = lhs_b - rhs_b
    sym_lhs_a = _try_parse_to_sympy(lhs_a_clean)
    sym_rhs_a = _try_parse_to_sympy(rhs_a_clean)
    sym_lhs_b = _try_parse_to_sympy(lhs_b_clean)
    sym_rhs_b = _try_parse_to_sympy(rhs_b_clean)

    if (
        sym_lhs_a is not None
        and sym_rhs_a is not None
        and sym_lhs_b is not None
        and sym_rhs_b is not None
    ):
        try:
            from sympy import simplify, solve  # type: ignore[import-untyped]

            e_a = sym_lhs_a - sym_rhs_a
            e_b = sym_lhs_b - sym_rhs_b

            # Direct difference: e_a - e_b == 0
            diff = simplify(e_a - e_b)
            if diff == 0 or getattr(diff, "is_zero", False) is True:
                return True

            # If both have the exact same set of free symbols
            syms_a: Set[Any] = set(getattr(e_a, "free_symbols", set()))
            syms_b: Set[Any] = set(getattr(e_b, "free_symbols", set()))
            if syms_a and syms_a == syms_b:
                # Proportional equations: e_a / e_b is a non-zero constant (e.g. x - 1 vs 2x - 2)
                try:
                    ratio = simplify(e_a / e_b)
                    if getattr(ratio, "is_number", False) and ratio != 0:
                        return True
                except Exception:
                    pass

                # If single variable, compare root sets
                if len(syms_a) == 1:
                    try:
                        var = next(iter(syms_a))
                        roots_a = solve(e_a, var)
                        roots_b = solve(e_b, var)
                        if roots_a is not None and roots_b is not None:
                            if sorted(str(r) for r in roots_a) == sorted(str(r) for r in roots_b):
                                return True
                            else:
                                return False
                    except Exception:
                        pass
        except Exception:
            pass

    # If cannot prove equivalent or distinct, return None (inconclusive)
    return None


def aggregate_statuses(results: Sequence[CheckResult]) -> Tuple[bool, str, str]:
    """
    Aggregate multiple CheckResult statuses following strict priority:
    failed > inconclusive > verified.

    Returns (passed, status, confidence).
    """
    has_failed = any(
        r.status == "failed" or (not r.passed and r.status != "inconclusive") for r in results
    )
    has_inconclusive = any(r.status == "inconclusive" for r in results)

    if has_failed:
        failed_conf = (
            "sympy_verified"
            if any(r.status == "failed" and r.confidence == "sympy_verified" for r in results)
            else "rule_only"
        )
        return False, "failed", failed_conf

    if has_inconclusive:
        return False, "inconclusive", "rule_only"

    all_sympy = all(r.confidence == "sympy_verified" for r in results)
    return True, "verified", "sympy_verified" if all_sympy else "rule_only"


def are_expressions_equivalent(
    expr_a: str,
    expr_b: str,
    *,
    _sympy_cache: Optional[dict[str, Optional[Any]]] = None,
    _reasons: Optional[list[str]] = None,
) -> Optional[bool]:
    """
    Check if two option expressions are mathematically or textually equivalent.
    Returns:
    - True if proven equivalent.
    - False if proven distinct.
    - None if inconclusive (e.g., unparseable mathematical markup).
    """
    norm_a = normalize_latex_string(expr_a)
    norm_b = normalize_latex_string(expr_b)

    # 1. Exact or normalized string identity
    if norm_a == norm_b:
        return True

    intervals_a, intervals_b = _real_intervals(norm_a), _real_intervals(norm_b)
    if intervals_a is not None and intervals_b is not None:
        return intervals_a == intervals_b
    if any(token in text for token in (r"\setminus", r"\backslash", "∖") for text in (norm_a, norm_b)):
        if _reasons is not None:
            _reasons.append("unparsed")
        return None

    # 2. Natural language text options (e.g. Vietnamese sentences)
    if is_natural_language_text(norm_a) or is_natural_language_text(norm_b):
        return norm_a == norm_b

    # 3. Handle equation-style options
    has_eq_a = norm_a.count("=") == 1
    has_eq_b = norm_b.count("=") == 1

    if has_eq_a and has_eq_b:
        result = _compare_equations(norm_a, norm_b, _sympy_cache=_sympy_cache)
        if result is None and _reasons is not None:
            _reasons.append("equation")
        return result
    elif has_eq_a ^ has_eq_b:
        eq_side, other_side = (norm_a, norm_b) if has_eq_a else (norm_b, norm_a)
        lhs, rhs = eq_side.split("=", 1)
        lhs_clean = lhs.strip()
        rhs_clean = rhs.strip()
        # Only unpack if LHS is a single standalone variable name (e.g. x = 2 matching 2)
        if re.fullmatch(r"^[a-zA-Z]$", lhs_clean):
            return are_expressions_equivalent(rhs_clean, other_side, _sympy_cache=_sympy_cache, _reasons=_reasons)
        else:
            # Complex equation like x+1=2 cannot match a scalar like 2
            return False

    # 4. Exact numeric conversion via Decimal (avoids float precision loss like 2^53 vs 2^53 + 1)
    try:
        dec_a = Decimal(norm_a)
        dec_b = Decimal(norm_b)
        if dec_a == dec_b:
            return True
        else:
            return False
    except (InvalidOperation, ValueError, TypeError):
        pass

    # Only compare complete scalar literals here. Keep structured math intact.
    left, right = _scalar_rational(norm_a), _scalar_rational(norm_b)
    if left is not None and right is not None:
        return left == right

    # 5. SymPy symbolic equivalence
    if _sympy_cache is not None:
        if expr_a not in _sympy_cache:
            _sympy_cache[expr_a] = _try_parse_to_sympy(expr_a)
        if expr_b not in _sympy_cache:
            _sympy_cache[expr_b] = _try_parse_to_sympy(expr_b)
        sym_a = _sympy_cache[expr_a]
        sym_b = _sympy_cache[expr_b]
    else:
        sym_a = _try_parse_to_sympy(expr_a)
        sym_b = _try_parse_to_sympy(expr_b)

    if sym_a is not None and sym_b is not None:
        try:
            from sympy import simplify  # type: ignore[import-untyped]

            diff = simplify(sym_a - sym_b)
            if diff == 0 or diff == 0.0 or getattr(diff, "is_zero", False) is True:
                return True
            return False
        except Exception:
            pass

    # 6. Plain text fallback: if neither expression contains math notation, they are distinct
    has_math_a = any(c in expr_a for c in ["\\", "$", "{", "}", "^", "_", "+", "-", "*", "/", "="])
    has_math_b = any(c in expr_b for c in ["\\", "$", "{", "}", "^", "_", "+", "-", "*", "/", "="])
    if not has_math_a and not has_math_b:
        return False

    # 7. Typed semantic structures (sets, intervals/unions, coordinates/tuples, degrees).
    # Unrecognized or malformed math stays None (inconclusive).
    allow_iv_a = _parse_interval_union(norm_a) is not None
    allow_iv_b = _parse_interval_union(norm_b) is not None
    if _has_malformed_math_syntax(expr_a, norm_a, allow_interval_brackets=allow_iv_a) or _has_malformed_math_syntax(
        expr_b, norm_b, allow_interval_brackets=allow_iv_b
    ):
        if _reasons is not None:
            _reasons.append("malformed")
        return None

    structured_eq = _compare_structured_math(norm_a, norm_b, _sympy_cache)
    if structured_eq is not None:
        return structured_eq

    # Inconclusive when mathematical expression cannot be verified
    if _reasons is not None:
        if re.search(r"[<>≤≥]|\\(?:le|ge|lt|gt)", norm_a + " " + norm_b):
            _reasons.append("relation")
        elif sym_a is None or sym_b is None:
            _reasons.append("unparsed")
        else:
            _reasons.append("symbolic")
    return None


def _scalar_rational(text: str) -> Fraction | None:
    """Accept bounded numbers with TeX spacing, a decimal mark or a leading minus."""
    text = text.removeprefix(r"\,").strip()
    if text.startswith("−"):
        text = "-" + text[1:].lstrip()
    # A plain comma can separate elements. Only accept the grouped decimal mark.
    if re.fullmatch(r"-?[0-9]{1,18}(?:(?:\.|\{,\})[0-9]{1,18})?", text):
        return Fraction(text.replace("{,}", "."))
    text = re.sub(r"^(-?)\\[dt]?frac\s*(?=\{)", r"\1\\frac", text)
    if text.startswith(r"-\frac{"):
        value = literal_fraction(text[1:])
        return -value if value is not None else None
    return literal_fraction(text)


def _resolve_option_letter(letter: str, options: Sequence[str]) -> Optional[Tuple[int, str]]:
    """
    Resolve option letter ('A', 'B', 'C', 'D' or 'A.', 'Option A', 'Phương án A') to (index, option_text).
    Requires full-string match to avoid falsely matching math expressions like 'x + a' as Option A.
    """
    cleaned = letter.strip()
    if cleaned.startswith("$") and cleaned.endswith("$") and len(cleaned) >= 2:
        cleaned = cleaned[1:-1].strip()

    match = re.fullmatch(
        r"^(?:(?:Option|Phương\s*án|Đáp\s*án|Câu)\s*)?\(?([A-Da-d])\)?\.?$",
        cleaned,
        re.IGNORECASE,
    )
    if match:
        letter_char = match.group(1).upper()
        idx = ord(letter_char) - ord("A")
        if 0 <= idx < len(options):
            return idx, options[idx]
    return None


def check_designated_answer(
    correct_answer: Optional[str],
    options: Optional[Sequence[str]],
) -> CheckResult:
    """
    Validate that the designated correct answer exists and matches one of the options.
    Accepts:
    - Direct option text match (exact or normalized math)
    - Letter identifier ('A', 'B', 'C', 'D')
    - Mathematical equivalence (e.g. '0.5' matching '$\\frac{1}{2}$')
    """
    if not correct_answer or not str(correct_answer).strip():
        return CheckResult(
            check_name="one_correct",
            passed=False,
            detail="Designated correct answer is empty.",
            errors=["Correct answer must not be empty."],
            status="failed",
            confidence="rule_only",
        )

    if not options or len(options) != 4:
        return CheckResult(
            check_name="one_correct",
            passed=False,
            detail=f"Cannot verify correct answer: expected 4 options, got {len(options) if options else 0}.",
            errors=["Valid 4 options required to verify correct answer."],
            status="failed",
            confidence="rule_only",
        )

    ans_str = str(correct_answer).strip()

    # 1. Check letter designation (e.g., 'A', 'B', 'C', 'D')
    letter_resolved = _resolve_option_letter(ans_str, options)
    if letter_resolved is not None:
        idx, opt_text = letter_resolved
        return CheckResult(
            check_name="one_correct",
            passed=True,
            detail=f"Correct answer letter '{ans_str}' designates Option {idx + 1} ('{opt_text}').",
            status="verified",
            confidence="sympy_verified",
        )

    # 2. Check direct / equivalent match against options
    matching_indices: List[int] = []
    inconclusive_indices: List[int] = []
    for idx, opt in enumerate(options):
        eq = are_expressions_equivalent(ans_str, str(opt))
        if eq is True:
            matching_indices.append(idx)
        elif eq is None:
            inconclusive_indices.append(idx)

    if not matching_indices:
        if inconclusive_indices:
            inconclusive_opts = ", ".join(f"Option {i + 1}" for i in inconclusive_indices)
            return CheckResult(
                check_name="one_correct",
                passed=False,
                detail=f"Designated correct answer '{ans_str}' could not be conclusively compared against {inconclusive_opts}.",
                errors=[f"Correct answer '{ans_str}' could not be resolved against options."],
                status="inconclusive",
                confidence="rule_only",
            )
        return CheckResult(
            check_name="one_correct",
            passed=False,
            detail=f"Designated correct answer '{ans_str}' does not match any of the 4 options.",
            errors=[f"Correct answer '{ans_str}' was not found among the provided options."],
            status="failed",
            confidence="rule_only",
        )

    if len(matching_indices) > 1:
        matched_str = ", ".join(f"Option {i + 1}" for i in matching_indices)
        return CheckResult(
            check_name="one_correct",
            passed=False,
            detail=f"Ambiguous correct answer: matches multiple options ({matched_str}).",
            errors=[f"Correct answer matches multiple options: {matched_str}."],
            status="failed",
            confidence="rule_only",
        )

    matched_idx = matching_indices[0]
    return CheckResult(
        check_name="one_correct",
        passed=True,
        detail=f"Correct answer matches Option {matched_idx + 1} ('{options[matched_idx]}').",
        status="verified",
        confidence="sympy_verified",
    )


_BOUND_OPERATOR = re.compile(r"<=|>=|[<>≤≥]|\\(?:leq?|geq?)(?![a-zA-Z])")


def _real_bound(option: str) -> tuple[str, str, Fraction] | None:
    """Canonical real half-line with a single variable and an exact finite endpoint."""
    text = normalize_latex_string(option)
    match = _BOUND_OPERATOR.search(text)
    if not match:
        return None
    left, right = text[:match.start()].strip(), text[match.end():].strip()
    op = match.group()
    if op in ("≤", r"\le", r"\leq"):
        op = "<="
    elif op in ("≥", r"\ge", r"\geq"):
        op = ">="
    if re.fullmatch("[a-zA-Z]", right):
        left, right = right, left
        op = {"<": ">", ">": "<", "<=": ">=", ">=": "<="}[op]
    if not re.fullmatch("[a-zA-Z]", left):
        return None
    if re.fullmatch(r"-?[0-9]{1,18}(?:\.[0-9]{1,18})?", right):
        value = Fraction(right)
    else:
        fraction = literal_fraction(right)
        if fraction is None:
            return None
        value = fraction
    return left, op, value


_INTEGER_NOTE = re.compile(r"[,(]?\\?\s*([a-z])\\in\\(?:mathbb\{?Z\}?|Z)\)?$")
_PI_TERM = re.compile(r"(\d*)\\pi|\\[dt]?frac\{(\d*)\\pi\}\{(\d+)\}")


def _periodic_solutions(option: str) -> tuple[frozenset[Fraction], Fraction] | None:
    """Read "x = a + k b (k in Z)" with a, b rational multiples of pi, as (a mod b, b) over pi."""
    text = re.sub(r"\\left|\\right|\\[,;:! ]|\$|\s", "", option).rstrip(".")
    note = _INTEGER_NOTE.search(text)
    if note is None:
        return None
    text = re.sub(r"^[a-z]=", "", text[:note.start()].rstrip(",("))
    offsets, period = [Fraction(0)], None
    for sign, body in re.findall(r"(\\pm|[+-]?)((?:\\(?!pm)|[^+\\-])+)", text):
        has_index = body.startswith(note.group(1))
        term = _PI_TERM.fullmatch(body.removeprefix(note.group(1)).removeprefix("\\cdot"))
        if term is None:
            return None
        value = Fraction(int(term.group(1) or term.group(2) or 1), int(term.group(3) or 1))
        if has_index:
            if period is not None or value == 0:
                return None
            period = value
        elif sign == "\\pm":
            offsets = [offset + change for offset in offsets for change in (value, -value)]
        else:
            offsets = [offset + (-value if sign == "-" else value) for offset in offsets]
    if period is None or re.sub(r"(\\pm|[+-]?)((?:\\(?!pm)|[^+\\-])+)", "", text):
        return None
    return frozenset(offset % period for offset in offsets), period


def _same_periodic(a: tuple[frozenset[Fraction], Fraction], b: tuple[frozenset[Fraction], Fraction]) -> bool:
    """Compare both families over one common period."""
    (left, p), (right, q) = a, b
    ratio = p / q
    common = p * ratio.denominator
    return ({offset + p * k for offset in left for k in range(int(common / p))}
            == {offset + q * k for offset in right for k in range(int(common / q))})


def check_duplicate_options(
    options: Optional[Sequence[str]], *, real_domain: bool = False,
) -> CheckResult:
    """
    Validate that all 4 options are mutually unique and distinct.
    Detects both textual duplicates and mathematical symbolic equivalents
    (e.g., '1/2' vs '0.5' using SymPy simplify).
    Fails if any pair is duplicate OR inconclusive (unparseable math).
    """
    if not options or len(options) != 4:
        return CheckResult(
            check_name="no_duplicates",
            passed=False,
            detail=f"Expected exactly 4 options to check uniqueness, got {len(options) if options else 0}.",
            errors=["Options list must contain exactly 4 items."],
            status="failed",
            confidence="rule_only",
        )

    errors: List[str] = []
    duplicates_found: List[Tuple[int, int]] = []
    inconclusive_found: List[Tuple[int, int]] = []
    pair_reasons: list[str] = []
    unparsed_pairs: list[str] = []
    sympy_cache: dict[str, Optional[Any]] = {}
    # Distinct real half-lines may coincide over integers or restricted domains.
    bounds = [_real_bound(str(opt)) for opt in options] if real_domain else []
    periodic = [_periodic_solutions(str(opt)) for opt in options]

    for i in range(len(options)):
        for j in range(i + 1, len(options)):
            opt_i = str(options[i])
            opt_j = str(options[j])

            a, b = (bounds[i], bounds[j]) if bounds else (None, None)
            if a is not None and b is not None and a[0] == b[0]:
                eq: Optional[bool] = a == b
            elif (left := periodic[i]) is not None and (right := periodic[j]) is not None:
                eq = _same_periodic(left, right)
            else:
                eq = are_expressions_equivalent(opt_i, opt_j, _sympy_cache=sympy_cache, _reasons=pair_reasons)
            if eq is True:
                duplicates_found.append((i, j))
                errors.append(
                    f"Option {i + 1} ('{opt_i}') and Option {j + 1} ('{opt_j}') have duplicate/equivalent values."
                )
            elif eq is None:
                inconclusive_found.append((i, j))
                if j < 4 and pair_reasons[-1:] == ["unparsed"]:
                    unparsed_pairs.append("ABCD"[i] + "ABCD"[j])
                errors.append(
                    f"Option {i + 1} ('{opt_i}') and Option {j + 1} ('{opt_j}') could not be verified for uniqueness (inconclusive expression)."
                )

    if duplicates_found:
        detail_msg = "; ".join(errors)
        return CheckResult(
            check_name="no_duplicates",
            passed=False,
            detail=f"Duplicate options detected: {detail_msg}",
            errors=errors,
            status="failed",
            confidence="sympy_verified",
        )

    if inconclusive_found:
        detail_msg = "; ".join(errors)
        check = CheckResult(
            check_name="no_duplicates",
            passed=False,
            detail=f"Inconclusive option uniqueness: {detail_msg}",
            errors=errors,
            status="inconclusive",
            confidence="rule_only",
        )
        check._pair_reasons = pair_reasons
        check._unparsed_pairs = unparsed_pairs
        return check

    return CheckResult(
        check_name="no_duplicates",
        passed=True,
        detail="All 4 options are distinct and mutually exclusive.",
        status="verified",
        confidence="sympy_verified",
    )


def check_logic(
    options: Optional[Sequence[str]],
    correct_answer: Optional[str],
) -> CheckResult:
    """
    Composite logic validator (VAL-02).
    Evaluates:
    - 4 options have no duplicates (textual or mathematical).
    - Exactly one designated correct answer matching an option.
    Follows strict priority: failed > inconclusive > verified.
    """
    dup_res = check_duplicate_options(options)
    ans_res = check_designated_answer(correct_answer, options)

    all_results = [dup_res, ans_res]
    errors: List[str] = []
    for res in all_results:
        if not res.passed:
            errors.extend(res.errors)

    passed, status, confidence = aggregate_statuses(all_results)
    detail = "; ".join(errors) if errors else "All logic and option integrity checks passed."

    return CheckResult(
        check_name="logic_valid",
        passed=passed,
        detail=detail,
        errors=errors,
        status=status,
        confidence=confidence,
    )


def validate_logic_variant(variant: Any) -> CheckResult:
    """
    Convenience adapter to validate a GeneratedVariant, SourceQuestion,
    or duck-typed dictionary / object.
    """
    if isinstance(variant, dict):
        opts = variant.get("options")
        ans = variant.get("correct_answer") or variant.get("correct_option")
    else:
        opts = getattr(variant, "options", None)
        ans = getattr(variant, "correct_answer", None) or getattr(variant, "correct_option", None)

    return check_logic(options=opts, correct_answer=ans)
