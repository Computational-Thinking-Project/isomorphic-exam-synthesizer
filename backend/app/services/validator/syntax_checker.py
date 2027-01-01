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
    "\\" + name for name in (
        "frac dfrac tfrac cfrac sqrt binom sum prod int iint oint lim sup inf max min "
        "times cdot div pm mp le leq ge geq ne neq approx equiv infty "
        "sin cos tan cot sec csc arcsin arccos arctan log ln lg exp "
        "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta lambda mu nu xi pi "
        "rho sigma tau phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega nabla "
        "mathbb mathrm mathbf mathcal left right "
        "in notin subset subseteq supset supseteq cup cap setminus emptyset varnothing "
        "Rightarrow Leftarrow Leftrightarrow implies iff to rightarrow leftarrow leftrightarrow mapsto "
        "forall exists neg land lor overline underline widehat widetilde vec dot bar hat tilde "
        "text mathrm mathbf mathit left right big Big bigg Bigg begin end degree angle perp parallel triangle cong sim"
    ).split()
)
# Scripts that never occur in a Vietnamese mathematics exam. Gemini has returned Cyrillic
# letters in place of \\Leftrightarrow; Typst then rejects the whole export package.
_FOREIGN_SCRIPT = re.compile(
    "[\u0400-\u052f\u0590-\u06ff\u0900-\u0e7f\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+"
)
# Deliberately narrow: dates, paths and multi-letter identifiers remain prose.
_BARE_MATH = (
    r"(?<![\w./\\])(?:[A-Za-z][_^](?:\{[A-Za-z0-9+ -]+\}|[A-Za-z0-9]+)"
    r"|[A-Za-z](?:\([A-Za-z]\))?\s*=\s*(?:-?\d+(?:\.\d+)?|[A-Za-z](?!\w))"
    r"|\d{1,3}/\d{1,3}\s*[+\-]\s*\d{1,3}/\d{1,3})(?!\w|\.[A-Za-z])"
)
_AMBIGUOUS_MATH_CONTROL = re.compile(r"[\b\f]|[\n\r\t](?=[^\W\d_])")
_FORMATTING_TOKEN = re.compile(_AMBIGUOUS_MATH_CONTROL.pattern + r"|https?://[^\s`$]+|\$+|`+|~{3,}|\\[A-Za-z]+|\\.|" + _BARE_MATH)
_MATH_CLOSERS = {"$": "$", "$$": "$$", r"\(": r"\)", r"\[": r"\]"}
_RAW_DELIMITER = re.compile(r"\\.|\$+")


def normalize_solution_latex(value: str | None) -> str | None:
    """Remove one whole-expression wrapper, rejecting nested/multiple math regions.

    Called for newly generated content only, never during stored-model loading.
    """
    if value is None:
        return None
    if _AMBIGUOUS_MATH_CONTROL.search(value):
        raise ValueError("Ambiguous control escape in raw solution math; JSON-escape LaTeX backslashes.")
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
    """Validate generated math regions, skipping Markdown code content."""
    error = None
    issue = "unknown"
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", text):
        issue = "control_character"
        error = "Invalid control character; JSON-escape LaTeX backslashes."
    closing = None
    code = None
    for match in _FORMATTING_TOKEN.finditer(text):
        token = match.group()
        if token.startswith(("https://", "http://")):
            continue
        if code is not None:
            if token == code:
                code = None
            continue
        if closing is not None and _AMBIGUOUS_MATH_CONTROL.match(token + text[match.end():match.end() + 1]):
            issue = "ambiguous_escape"
            error = "Ambiguous control escape in math; JSON-escape LaTeX backslashes."
            break
        if closing is None and token.startswith(("`", "~")):
            line_start = text.rfind("\n", 0, match.start()) + 1
            fence = len(token) >= 3 and re.fullmatch(r" {0,3}", text[line_start:match.start()])
            if token.startswith("`") and not fence and not re.search(
                r"(?<!`)" + re.escape(token) + r"(?!`)", text[match.end():]
            ):
                # An unmatched inline backtick run is literal prose, not code.
                continue
            code = token
            continue
        delimiter = token in _MATH_CLOSERS or token in {r"\)", r"\]"} or token.startswith("$")
        if delimiter:
            if closing is not None and token == closing:
                closing = None
            elif closing is None and token in _MATH_CLOSERS:
                closing = _MATH_CLOSERS[token]
            else:
                issue = "invalid_or_nested"
                error = f"Invalid or nested math delimiter {token}."
                break
        elif closing is None and (token in _MATH_COMMANDS or re.fullmatch(_BARE_MATH, token)):
            issue = "bare_math"
            error = f"Wrap the math expression {token} in math delimiters."
            break
    if closing is not None and error is None:
        issue = "unclosed"
        error = f"Unclosed math delimiter (expected {closing})."
    if error:
        detail = f"{field_name}: {error}"
        check = CheckResult(check_name="generated_math_delimiters", passed=False, status="failed",
                            detail=detail, errors=[detail])
        check._format_issue = issue
        return check
    return CheckResult(check_name="generated_math_delimiters", passed=True)


_MATH_REGION = re.compile(r"\$\$(.+?)\$\$|\$(.+?)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]", re.DOTALL)
_MATH_TEXT = re.compile(r"\\(?:text|textbf|textit|textrm|mathrm|mbox|operatorname)\s*\{[^{}]*\}")
# Accented Latin letters, which cover Vietnamese; the signs × and ÷ sit in the same block.
_ACCENTED = re.compile("[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff]")


def math_regions(text: str) -> List[str]:
    """The formulas of a text, without their delimiters."""
    return [next(group for group in match.groups() if group is not None) for match in _MATH_REGION.finditer(text)]


def strip_math(text: str) -> str:
    """The text around the formulas."""
    return _MATH_REGION.sub(" ", text)


def check_drafting_notes(text: str, field_name: str = "text") -> CheckResult:
    """Reject the model's own notes left in a question.

    Gemini once returned "$y = x^3 - 3tuấn_biến_đổi$ -> thay bằng $y = x^3 - 48x + m$":
    words inside a formula, then an ASCII arrow to the corrected version.
    """
    note = next(
        (region.group() for region in _MATH_REGION.finditer(text)
         if _ACCENTED.search(_MATH_TEXT.sub("", region.group()))), None,
    )
    if note is None and "->" in _MATH_REGION.sub(" ", text):
        note = "->"
    if note is None:
        return CheckResult(check_name="generated_math_delimiters", passed=True)
    detail = f"{field_name}: Remove drafting notes such as {note[:80]}."
    check = CheckResult(check_name="generated_math_delimiters", passed=False, status="failed",
                        detail=detail, errors=[detail])
    check._format_issue = "drafting_note"
    return check


# "nhầm" alone is normal when a solution explains why a statement is false.
_SELF_CORRECTION = re.compile(
    r"(?:kiểm\s*tra|tính|xem|sửa|giải|chỉnh)\s+lại\b|\bnhầm\s+hệ\s+số,|\.{3}\s*(?:à|không|nhưng)\b|có\s+sai\s+sót", re.IGNORECASE)


def check_solution_notes(explanations: Sequence[str]) -> CheckResult | None:
    """A solution that corrects itself midway: its later steps often use the wrong line."""
    for text in explanations:
        if found := _SELF_CORRECTION.search(text):
            detail = "Lời giải còn chỗ tự sửa: ..." + text[max(0, found.start() - 40):found.end() + 40]
            return CheckResult(check_name="solution_notes", passed=False, status="failed", detail=detail, errors=[detail])
    return None


_WRAP_TOKEN = re.compile(
    r"\\\$|\$\$|\$|\\[()\[\]]|(?P<bare>\\[dt]?frac\s*\{[^{}$]*\}\s*\{[^{}$]*\}|\\sqrt\s*\{[^{}$]*\}|" + _BARE_MATH + ")"
)


def wrap_bare_math(text: str) -> str:
    """Put short formulas such as "x = 4" in $...$ when that alone makes the text valid.

    Only delimiters are added, so the content cannot change. Anything else is returned
    as it was, for the usual repair request.
    """
    if check_generated_math_delimiters(text)._format_issue != "bare_math" or "`" in text or "://" in text:
        return text
    pieces: List[str] = []
    position = 0
    closing: Optional[str] = None
    for match in _WRAP_TOKEN.finditer(text):
        token = match.group()
        if match.group("bare") is not None:
            if closing is None:
                around = text[:match.start()].rstrip()[-1:] + text[match.end():].lstrip()[:1]
                if re.search(r"[\^_={}()+\-*/<>\\]", around):
                    return text  # part of a longer formula, such as "t=3^x"
                pieces += [text[position:match.start()], f"${token}$"]
                position = match.end()
        elif closing is not None:
            closing = None if token == closing else closing
        else:
            closing = _MATH_CLOSERS.get(token)
    wrapped = "".join(pieces) + text[position:]
    return wrapped if check_generated_math_delimiters(wrapped).passed else text


def wrap_formula_option(option: str) -> str:
    """Put an option that is one whole LaTeX formula, such as "\\mathbb{R}", in $...$."""
    if "\\" not in option or re.search(r"[$`]|\\[()\[\]]|://", option) or option.count("{") != option.count("}"):
        return option
    if re.search(r"[^\W\d_]{2,}|[^\x00-\x7f]", re.sub(r"\\[A-Za-z]+", " ", option)):
        return option  # prose, not a formula
    wrapped = f"${option.strip()}$"
    return wrapped if check_generated_math_delimiters(wrapped).passed else option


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

    if match := _FOREIGN_SCRIPT.search(text):
        errors.append(f"Unexpected characters '{match.group()}' in {field_name}.")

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
