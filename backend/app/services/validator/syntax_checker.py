"""
Syntax & Option Integrity Checker (VAL-01).

Validates:
1. Question text is non-empty.
2. Exactly 4 non-empty options (A, B, C, D).
3. LaTeX delimiter balancing (braces '{}', dollar signs '$', and math environments).
   Enforces strict stack-based ordering for '\\[' / '\\]' and '\\(' / '\\)'.
"""

import re
from typing import Any, List, Optional, Sequence, Tuple

from app.services.validator.base import CheckResult

_MATH_COMMANDS = frozenset(
    {r"\frac", r"\dfrac", r"\tfrac", r"\cfrac", r"\sqrt", r"\binom", r"\sum", r"\prod", r"\int", r"\lim",
     r"\times", r"\alpha", r"\beta", r"\theta", r"\rho", r"\nu", r"\nabla"}
)
# Only explicit single-letter scripts/equalities; identifiers and filenames are prose.
_BARE_MATH = r"(?<![\w./\\])(?:[A-Za-z][_^](?:\{[A-Za-z0-9+ -]+\}|[A-Za-z0-9]+)|[A-Za-z]\s*=\s*-?\d+(?:\.\d+)?)(?!\w|\.[A-Za-z])"
_FORMATTING_TOKEN = re.compile(r"\$+|`+|~{3,}|\\[A-Za-z]+|\\.|" + _BARE_MATH)
_MATH_CLOSERS = {"$": "$", "$$": "$$", r"\(": r"\)", r"\[": r"\]"}


_RAW_DELIMITER = re.compile(r"\\.|\$+")


def normalize_solution_latex(value: str | None) -> str | None:
    """Remove one whole-expression wrapper, rejecting nested/multiple math regions.

    Called for newly generated content only, never during stored-model loading.
    """
    if value is None:
        return None
    raw = value.strip()
    for opening, closing in sorted(_MATH_CLOSERS.items(), key=lambda pair: -len(pair[0])):
        tokens = list(_RAW_DELIMITER.finditer(raw))
        if (tokens and tokens[0].start() == 0 and tokens[0].group() == opening
                and tokens[-1].end() == len(raw) and tokens[-1].group() == closing
                and len(raw) >= len(opening) + len(closing)):
            raw = raw[len(opening):-len(closing)].strip()
            if not raw:
                raise ValueError("Empty wrapped solution expression.")
            break
    if any(m.group().startswith("$") or m.group() in {r"\(", r"\)", r"\[", r"\]"}
           for m in _RAW_DELIMITER.finditer(raw)):
        raise ValueError("step.latex must contain one raw expression without math delimiters.")
    return raw


def check_generated_math_delimiters(text: str, field_name: str = "text") -> CheckResult:
    """Flag clear math commands in prose, allowing math and Markdown code spans."""
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", text):
        detail = f"Invalid control character in {field_name}; JSON-escape LaTeX backslashes."
        return CheckResult(
            check_name="generated_math_delimiters", passed=False, status="failed",
            detail=detail, errors=[detail],
        )
    closing = None
    pending_command = None
    bare_command = None
    for match in _FORMATTING_TOKEN.finditer(text):
        token = match.group()
        if closing is not None:
            if token == closing:
                closing = None
                pending_command = None
            elif pending_command is None and token in _MATH_COMMANDS:
                pending_command = token
        elif token in _MATH_COMMANDS or re.fullmatch(_BARE_MATH, token):
            bare_command = token
            break
        elif token.startswith(("`", "~")):
            closing = token
        else:
            closing = _MATH_CLOSERS.get(token)

    # An unmatched opener does not protect commands through the end of the field.
    if command := bare_command or pending_command:
        detail = f"Wrap the LaTeX command {command} in {field_name} in math delimiters."
        return CheckResult(
            check_name="generated_math_delimiters", passed=False, status="failed",
            detail=detail, errors=[detail],
        )
    return CheckResult(check_name="generated_math_delimiters", passed=True)


def check_question_not_empty(question_text: Optional[str]) -> CheckResult:
    """Check that the question stem is not empty or whitespace only."""
    if not question_text or not question_text.strip():
        return CheckResult(
            check_name="syntax_valid",
            passed=False,
            detail="Question text must not be empty.",
            errors=["Question text is empty or contains only whitespace."],
        )
    return CheckResult(check_name="syntax_valid", passed=True)


def check_four_options(options: Optional[Sequence[str]]) -> CheckResult:
    """Check that there are exactly four non-empty options."""
    if options is None:
        return CheckResult(
            check_name="four_options",
            passed=False,
            detail="Options list is missing.",
            errors=["Options list cannot be None."],
        )

    if len(options) != 4:
        return CheckResult(
            check_name="four_options",
            passed=False,
            detail=f"Expected exactly 4 options, got {len(options)}.",
            errors=[f"Invalid option count: {len(options)} (expected 4)."],
        )

    empty_indices = [idx + 1 for idx, opt in enumerate(options) if not opt or not str(opt).strip()]
    if empty_indices:
        indices_str = ", ".join(f"Option {i}" for i in empty_indices)
        return CheckResult(
            check_name="four_options",
            passed=False,
            detail=f"Empty option detected: {indices_str}.",
            errors=[f"Option {i} must not be empty." for i in empty_indices],
        )

    return CheckResult(check_name="four_options", passed=True)


def check_latex_delimiters(text: str, field_name: str = "text") -> CheckResult:
    """
    Validate LaTeX brace balancing and dollar sign parity.
    Ignores escaped braces '\\{' and '\\}', and escaped dollars '\\$'.
    Enforces stack-based ordering and nesting for '\\[' / '\\]' and '\\(' / '\\)'.
    """
    errors: List[str] = []

    # 1. Check brace balancing '{}'
    # We strip escaped braces '\\{' and '\\}'
    sanitized = re.sub(r"\\[{}]", "", text)

    depth = 0
    brace_error = False
    for char in sanitized:
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth < 0:
                brace_error = True
                errors.append(f"Unmatched closing brace '}}' in {field_name}.")
                break

    if not brace_error and depth > 0:
        errors.append(f"Unclosed opening brace '{{' in {field_name} (depth={depth}).")

    # 2. Check dollar sign '$' parity
    no_escaped_dollars = re.sub(r"\\\$", "", text)
    no_display_math = re.sub(r"\$\$", "", no_escaped_dollars)
    single_dollar_count = no_display_math.count("$")
    if single_dollar_count % 2 != 0:
        errors.append(
            f"Unmatched inline math delimiter '$' in {field_name} (found {single_dollar_count} unescaped '$')."
        )

    double_dollar_count = len(re.findall(r"\$\$", no_escaped_dollars))
    if double_dollar_count % 2 != 0:
        errors.append(f"Unmatched display math delimiter '$$' in {field_name}.")

    # 3. Stack-based check for '\[' / '\]' and '\(' / '\)' delimiter ordering and nesting
    delim_tokens = list(re.finditer(r"(?<!\\)(\\\[|\\\]|\\\(|\\\))", text))
    delim_stack: List[Tuple[str, int]] = []
    close_to_open = {r"\]": r"\[", r"\)": r"\("}

    for m in delim_tokens:
        tok = m.group(1)
        pos = m.start()
        if tok in (r"\[", r"\("):
            delim_stack.append((tok, pos))
        elif tok in close_to_open:
            expected_open = close_to_open[tok]
            if not delim_stack:
                errors.append(
                    f"Unmatched closing delimiter '{tok}' at character {pos} in {field_name} (no preceding opening delimiter)."
                )
                break
            last_open, last_pos = delim_stack.pop()
            if last_open != expected_open:
                errors.append(
                    f"Mismatched delimiter '{tok}' at character {pos} does not match '{last_open}' opened at {last_pos} in {field_name}."
                )
                break

    if delim_stack and not any("delimiter" in e for e in errors):
        unclosed_tok, pos = delim_stack[-1]
        desc = (
            "unmatched display brackets"
            if unclosed_tok == r"\["
            else "unmatched inline parentheses"
        )
        errors.append(
            f"Unclosed delimiter '{unclosed_tok}' ({desc}) opened at character {pos} in {field_name}."
        )

    if errors:
        return CheckResult(
            check_name="latex_syntax",
            passed=False,
            detail="; ".join(errors),
            errors=errors,
        )

    return CheckResult(check_name="latex_syntax", passed=True)


def check_syntax(
    question_text: Optional[str],
    options: Optional[Sequence[str]],
    solution: Optional[str] = None,
) -> CheckResult:
    """
    Composite syntax validator (VAL-01).
    Evaluates:
    - Question text non-empty
    - Exactly 4 non-empty options
    - LaTeX delimiter balancing across question, options, and solution (if present).
    """
    errors: List[str] = []

    # Question stem check
    q_res = check_question_not_empty(question_text)
    if not q_res.passed:
        errors.extend(q_res.errors)

    # Options count and non-empty check
    opt_res = check_four_options(options)
    if not opt_res.passed:
        errors.extend(opt_res.errors)

    # LaTeX delimiters in question text
    if question_text:
        latex_q = check_latex_delimiters(question_text, field_name="question_text")
        if not latex_q.passed:
            errors.extend(latex_q.errors)

    # LaTeX delimiters in options
    if options:
        for idx, opt in enumerate(options):
            if opt:
                latex_opt = check_latex_delimiters(str(opt), field_name=f"options[{idx}]")
                if not latex_opt.passed:
                    errors.extend(latex_opt.errors)

    # LaTeX delimiters in solution (optional)
    if solution:
        latex_sol = check_latex_delimiters(solution, field_name="solution")
        if not latex_sol.passed:
            errors.extend(latex_sol.errors)

    if errors:
        return CheckResult(
            check_name="syntax_valid",
            passed=False,
            detail="; ".join(errors),
            errors=errors,
        )

    return CheckResult(
        check_name="syntax_valid",
        passed=True,
        detail="All syntax and structural checks passed.",
    )


def validate_syntax_variant(variant: Any) -> CheckResult:
    """
    Convenience adapter to validate a GeneratedVariant, SourceQuestion,
    or duck-typed dictionary / object.
    """
    if isinstance(variant, dict):
        q_text = variant.get("question_text") or variant.get("stem_latex")
        opts = variant.get("options")
        sol = variant.get("solution_steps") or variant.get("solution") or variant.get("solution_md")
    else:
        q_text = getattr(variant, "question_text", None) or getattr(variant, "stem_latex", None)
        opts = getattr(variant, "options", None)
        sol = (
            getattr(variant, "solution_steps", None)
            or getattr(variant, "solution", None)
            or getattr(variant, "solution_md", None)
        )

    return check_syntax(question_text=q_text, options=opts, solution=sol)
