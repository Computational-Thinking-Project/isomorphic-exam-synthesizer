"""Normalization and deduplication helpers for step-by-step math solutions."""

from __future__ import annotations

import re

_MATH_SEGMENT_RE = re.compile(
    r"(?<!\\)\$\$.*?(?<!\\)\$\$|(?<!\\)\\\[.*?(?<!\\)\\\]|(?<!\\)\\\(.*?(?<!\\)\\\)|(?<!\\)\$.*?(?<!\\)\$",
    re.DOTALL,
)
_OPERATOR_OR_CMD_RE = re.compile(
    r"[=<>+\-*/^_]|\\(?:le|ge|ne|approx|equiv|in|frac|sqrt|pm|mp|cdot|times)(?![A-Za-z])"
)
_LATEX_SPACING_RE = re.compile(r"\\[,;:!]|\\(?:quad|qquad|left|right)(?![A-Za-z])")
_TRAILING_PUNCT = ".,;:"

_LATEX_ALIASES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\\[dt]frac(?![A-Za-z])"), r"\\frac"),
    (re.compile(r"\\leq(?![A-Za-z])"), r"\\le"),
    (re.compile(r"\\geq(?![A-Za-z])"), r"\\ge"),
    (re.compile(r"\\neq(?![A-Za-z])"), r"\\ne"),
    (re.compile(r"\\rightarrow(?![A-Za-z])"), r"\\to"),
    (re.compile(r"\\Rightarrow(?![A-Za-z])"), r"\\implies"),
    (re.compile(r"\\Leftrightarrow(?![A-Za-z])"), r"\\iff"),
)


def _strip_outer_math_delimiters(expr: str) -> str:
    """Remove matched outer math delimiters such as $...$, $$...$$, \\(...\\), \\[...\\]."""
    text = expr.strip()
    while True:
        changed = False
        for opener, closer in (("$$", "$$"), (r"\[", r"\]"), (r"\(", r"\)"), ("$", "$")):
            if text.startswith(opener) and text.endswith(closer) and len(text) >= len(opener) + len(closer):
                inner = text[len(opener) : len(text) - len(closer)].strip()
                if opener in {"$", "$$"} and opener in inner:
                    continue
                text = inner
                changed = True
                break
        if not changed:
            return text


def _normalize_latex_aliases(text: str) -> str:
    """Normalize equivalent LaTeX command aliases and spacing macros."""
    out = _LATEX_SPACING_RE.sub(" ", text)
    for pattern, replacement in _LATEX_ALIASES:
        out = pattern.sub(replacement, out)
    return out


def _normalize_math_expr(expr: str) -> str:
    """Normalize a math expression for structural duplicate matching."""
    text = _strip_outer_math_delimiters(expr)
    text = text.rstrip(_TRAILING_PUNCT + " \t\r\n")
    text = _normalize_latex_aliases(text)
    text = re.sub(r"\s+", " ", text).strip()
    # Keep a single space between a TeX command and a following letter (e.g. "\sin x").
    text = re.sub(r"(\\[A-Za-z]+)\s+([A-Za-z])", "\\1\x00\\2", text)
    text = text.replace(" ", "").replace("\x00", " ")
    return text.rstrip(_TRAILING_PUNCT)


def _normalize_plain_prose_operators(text: str) -> str:
    """Collapse spacing around mathematical operators in plain prose while preserving word boundaries."""
    out = _normalize_latex_aliases(text)
    out = re.sub(r"\s+", " ", out).strip()
    out = re.sub(r"\s*([=<>+\-*/^_])\s*", r"\1", out)
    out = re.sub(
        r"\s*(\\(?:le|ge|ne|approx|equiv|in|pm|mp|cdot|times)(?![A-Za-z]))\s*(?![A-Za-z])",
        r"\1",
        out,
    )
    out = re.sub(
        r"\s*(\\(?:le|ge|ne|approx|equiv|in|pm|mp|cdot|times))(?=[A-Za-z])",
        r"\1",
        out,
    )
    return out


def _contains_bounded_formula(haystack: str, norm_formula: str) -> bool:
    """Match norm_formula inside haystack on non-alphanumeric boundaries."""
    pattern = rf"(?<![A-Za-z0-9\\]){re.escape(norm_formula)}(?![A-Za-z0-9])"
    return re.search(pattern, haystack) is not None


def is_formula_in_explanation(explanation: str, formula: str) -> bool:
    """Return True when explanation already presents the given formula."""
    if not explanation or not formula:
        return False
    norm_formula = _normalize_math_expr(formula)
    if not norm_formula:
        return False

    plain_parts: list[str] = []
    last = 0
    for match in _MATH_SEGMENT_RE.finditer(explanation):
        if match.start() > last:
            plain_parts.append(explanation[last : match.start()])
        norm_seg = _normalize_math_expr(match.group(0))
        if norm_seg and (norm_seg == norm_formula or _contains_bounded_formula(norm_seg, norm_formula)):
            return True
        last = match.end()
    if last < len(explanation):
        plain_parts.append(explanation[last:])

    # Fall back to plain-prose matching only for meaningful expressions with math operators/relations.
    if len(norm_formula) >= 3 and _OPERATOR_OR_CMD_RE.search(norm_formula):
        for plain in plain_parts:
            if not plain.strip():
                continue
            norm_plain = _normalize_plain_prose_operators(plain)
            if _contains_bounded_formula(norm_plain, norm_formula):
                return True

    return False


def _tokenize_solution_blocks(solution_md: str) -> list[tuple[str, list[str], str]]:
    """Split solution markdown into ('blank' | 'text' | 'display', raw_lines, inner_expr) blocks."""
    lines = solution_md.splitlines()
    tokens: list[tuple[str, list[str], str]] = []
    text_buf: list[str] = []
    i = 0

    def flush_text() -> None:
        if text_buf:
            tokens.append(("text", list(text_buf), ""))
            text_buf.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            flush_text()
            blank_buf = [line]
            i += 1
            while i < len(lines) and not lines[i].strip():
                blank_buf.append(lines[i])
                i += 1
            tokens.append(("blank", blank_buf, ""))
            continue

        # Single-line standalone display math block: $$...$$ or \[...\]
        if (
            stripped.startswith("$$")
            and stripped.endswith("$$")
            and len(stripped) > 4
            and stripped[2:-2].find("$$") == -1
        ):
            flush_text()
            tokens.append(("display", [line], stripped[2:-2].strip()))
            i += 1
            continue
        if (
            stripped.startswith(r"\[")
            and stripped.endswith(r"\]")
            and len(stripped) > 4
            and stripped[2:-2].find(r"\[") == -1
            and stripped[2:-2].find(r"\]") == -1
        ):
            flush_text()
            tokens.append(("display", [line], stripped[2:-2].strip()))
            i += 1
            continue

        # Multi-line standalone display math block starting with $$ or \[
        if stripped.startswith("$$") or stripped.startswith(r"\["):
            closer = "$$" if stripped.startswith("$$") else r"\]"
            opener = "$$" if closer == "$$" else r"\["
            if opener in stripped[len(opener) :] and stripped.endswith(closer):
                # Multiple formulas or unexpected inline closing; treat as text.
                text_buf.append(line)
                i += 1
                continue
            j = i + 1
            found_close = False
            while j < len(lines):
                cand = lines[j].strip()
                if cand.endswith(closer) and (closer not in cand[: -len(closer)]):
                    found_close = True
                    break
                j += 1
            if found_close:
                flush_text()
                raw_block = lines[i : j + 1]
                joined = "\n".join(raw_block).strip()
                inner = joined[len(opener) : len(joined) - len(closer)].strip()
                tokens.append(("display", raw_block, inner))
                i = j + 1
                continue

        text_buf.append(line)
        i += 1

    flush_text()
    return tokens


def deduplicate_solution_md(solution_md: str) -> str:
    """Remove standalone display-math blocks that repeat a formula in the preceding text."""
    if not solution_md or not solution_md.strip():
        return solution_md

    tokens = _tokenize_solution_blocks(solution_md)
    kept: list[tuple[str, list[str]]] = []
    prev_content_text: str | None = None

    for idx, (kind, raw_lines, inner_expr) in enumerate(tokens):
        if kind == "display":
            if prev_content_text is not None and is_formula_in_explanation(prev_content_text, inner_expr):
                has_next_blank = idx + 1 < len(tokens) and tokens[idx + 1][0] == "blank"
                at_end = idx + 1 == len(tokens)
                if kept and kept[-1][0] == "blank" and (has_next_blank or at_end):
                    kept.pop()
                continue
            kept.append(("display", raw_lines))
            prev_content_text = inner_expr
        elif kind == "text":
            kept.append(("text", raw_lines))
            prev_content_text = "\n".join(raw_lines)
        else:
            # Collapse consecutive blanks if a preceding block was dropped.
            if kept and kept[-1][0] == "blank":
                continue
            kept.append(("blank", raw_lines))

    while kept and kept[-1][0] == "blank":
        kept.pop()

    out = "\n".join(line for _, lines in kept for line in lines)
    if solution_md.endswith("\n") and out and not out.endswith("\n"):
        out += "\n"
    return out
