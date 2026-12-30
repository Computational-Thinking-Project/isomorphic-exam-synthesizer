"""Read exams printed in three parts (2025+ national format).

Part I keeps using the original single-choice parsers. This module finds the
parts, reads true/false groups and short answers, and numbers the questions
1..N across the exam. Every part is numbered from 1 on paper, so errors carry the
printed location. A question that does not match its part is an error, never a guess.
"""

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

from app.core.config import settings
from app.models.question_type import (
    LABELS,
    PART_NUMERALS,
    PARTS,
    STATEMENT_LABELS,
    QuestionType,
    normalize_short_answer,
    normalize_truth,
)
from app.models.schemas import ParsedQuestionItem, ParserErrorItem
from app.services.parser.utils import (
    check_prompt_injection,
    extract_options_from_text,
    mask_markdown_code_blocks,
    mask_math_blocks,
)

_MARK = r"(?:\*{1,3}|_{1,3}|\\[a-zA-Z]+\*?\s*\{)"
# "Phần I là trắc nghiệm..." is a sentence, not a heading.
_PART = re.compile(
    rf"^\s*(?:#{{1,6}}\s*)?{_MARK}*\s*phần\s+(III|II|I|[1-3])(?!\w)"
    r"(?=\s*(?:[.:)(}*_\-–]|$|(?:câu|trắc nghiệm|đúng sai|trả lời|thí sinh)\b))",
    re.IGNORECASE,
)
_ANSWERS = re.compile(
    rf"^\s*(?:#{{1,6}}\s*)?{_MARK}*\s*(?:bảng\s+đáp\s+án|đáp\s+án|hướng\s+dẫn\s+chấm|answer\s+key|answers)"
    r"\s*[*_}]*\s*:?\s*[*_}]*\s*$", re.IGNORECASE,
)
_QUESTION = re.compile(
    r"^\s*(?:#{1,6}\s*)?(?:\*{1,2}|_{1,2})?(?:câu|bài)\s+(?P<no>\d+)(?:\*{1,2}|_{1,2})?\s*[.:\-)](?:\*{1,2}|_{1,2})?\s*",
    re.IGNORECASE,
)
_SOLUTION = re.compile(
    r"\n[ \t]*(?:\*{1,2}|_{1,2})?(?:lời\s+giải|hướng\s+dẫn\s+giải|giải\s+thích|solution)\b[ \t]*:?(?:\*{1,2}|_{1,2})?[ \t]*:?",
    re.IGNORECASE,
)
_INLINE_ANSWER = re.compile(
    r"\n[ \t]*(?:\*{1,2}|_{1,2})?(?:đáp\s+án|đáp\s+số|kết\s+quả|trả\s+lời)[ \t]*(?:\*{1,2}|_{1,2})?[ \t]*:[ \t]*(?:\*{1,2}|_{1,2})?(?P<value>[^\n]*)",
    re.IGNORECASE,
)
_LABEL = r"(?:\*{{1,2}}|_{{1,2}})?(?P<label>[{chars}])(?:\*{{1,2}}|_{{1,2}})?[.)](?:\*{{1,2}}|_{{1,2}})?(?=\s|~|$)"
_NUMBER_CELL = re.compile(r"^(?:câu\s*)?(\d{1,3})\s*[.:)]?$", re.IGNORECASE)
# Word turns "1 - 3" into "1 – 3", so every dash can separate a number from its answer.
_KEY_START = re.compile(
    r"^(?:câu\s*)?(\d{1,3})\s*[.:)\-–—−]?(?:\s+|(?<=[:)\-–—−]))(?P<rest>.*)$", re.IGNORECASE)
# "1 -3" is question 1 with the answer 3 or -3.
_UNCLEAR_SIGN = re.compile(r"^(?:câu\s*)?\d{1,3}\s+[-–—−]\$?\d", re.IGNORECASE)
_TRUTH = re.compile(
    r"\s*[,;|\-–]*\s*(?:(?P<label>[a-dA-D])\s*[).:]\s*)?(?P<value>đúng|sai|true|false|[đstf])\s*[.]?", re.IGNORECASE,
)
_SHORT_PAIRS = re.compile(r"(?:câu\s*)?(\d{1,3})\s*(?:[.:)]\s+|[:)])(\$?[-−]?\d+(?:(?:[.,]|\{,\})\d+)?\$?)(?=[\s;]|$)", re.IGNORECASE)


@dataclass(slots=True)
class Lines:
    """Document lines; the flags mark unreadable Word equations and pictures."""

    text: list[str]
    omml: list[bool] = field(default_factory=list)
    image: list[bool] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.omml = self.omml or [False] * len(self.text)
        self.image = self.image or [False] * len(self.text)

    def cut(self, start: int, end: int) -> "Lines":
        return Lines(self.text[start:end], self.omml[start:end], self.image[start:end])


@dataclass(slots=True)
class _Part:
    kind: QuestionType
    body: Lines
    explicit: bool
    answers: list[str] = field(default_factory=list)


Parsed = tuple[list[ParsedQuestionItem], list[ParserErrorItem]]
PartOneParser = Callable[[Lines], Parsed]
# Rewrites the markup of a Part II/III block (or its answers) to plain lines.
Clean = Callable[[Lines, bool], Lines]


def _kind_of(numeral: str, text: str) -> tuple[QuestionType, bool]:
    """Type named by the heading or its instruction; the part numeral is the default."""
    text = text.lower()
    if re.search(r"đúng\s*(?:hoặc|hay|/|,|-|–)?\s*sai", text):
        return "true_false", True
    if "trả lời ngắn" in text or "điền đáp số" in text:
        return "short_answer", True
    if "nhiều phương án" in text or "nhiều lựa chọn" in text or "một phương án" in text:
        return "single_choice", True
    return PARTS[{"I": 0, "II": 1, "III": 2, "1": 0, "2": 1, "3": 2}[numeral.upper()]], False


def _headings(lines: Sequence[str]) -> list[tuple[int, str]]:
    found = []
    for index, line in enumerate(lines):
        if match := _PART.match(line):
            found.append((index, match.group(1)))
    return found


def is_answer_heading(line: str) -> bool:
    return _ANSWERS.match(line) is not None


def _question_starts(lines: Sequence[str]) -> list[int]:
    return [index for index, line in enumerate(lines) if _QUESTION.match(line)]


def _intro(lines: Sequence[str], start: int, end: int) -> str:
    """Heading plus the instruction lines before the first question."""
    first = next((i for i in range(start + 1, end) if _QUESTION.match(lines[i])), end)
    return " ".join(lines[start:first])


def split_parts(lines: Lines, masked: Sequence[str]) -> tuple[list[_Part], list[ParserErrorItem]] | None:
    """Return the parts, or None when this is not a multi-part exam."""
    headings = _headings(masked)
    if not headings:
        return None
    first = headings[0][0]
    answer_at = next((i for i in range(first + 1, len(masked)) if _ANSWERS.match(masked[i])), len(masked))
    body = [item for item in headings if item[0] < answer_at]
    parts: list[_Part] = []
    for position, (index, numeral) in enumerate(body):
        end = body[position + 1][0] if position + 1 < len(body) else answer_at
        kind, explicit = _kind_of(numeral, _intro(masked, index, end))
        block = lines.cut(index + 1, end)
        starts = _question_starts(masked[index + 1:end])
        if kind != "single_choice" and not explicit and starts:
            # "PHẦN II. GIẢI TÍCH" over ordinary A-D questions is still multiple choice.
            stops = [*starts[1:], len(block.text)]
            if all(len(extract_options_from_text("\n".join(block.text[a:b])).options) == 4
                   for a, b in zip(starts, stops, strict=True)):
                kind = "single_choice"
        parts.append(_Part(kind, block, explicit))
    if all(part.kind == "single_choice" for part in parts):
        return None

    errors: list[ParserErrorItem] = []
    if _question_starts(masked[:first]):
        errors.append(_error(0, "AMBIGUOUS_FORMAT", "Có câu hỏi nằm trước tiêu đề phần đầu tiên."))
    kinds = [part.kind for part in parts]
    if len(set(kinds)) != len(kinds) or kinds != sorted(kinds, key=PARTS.index):
        errors.append(_error(0, "AMBIGUOUS_FORMAT",
                             "Mỗi phần chỉ xuất hiện một lần, theo thứ tự Phần I, Phần II, Phần III."))
        return parts, errors

    tail_headings = [item for item in headings if item[0] > answer_at]
    if not tail_headings:
        if len(parts) == 1:
            parts[0].answers = lines.text[answer_at + 1:]
        elif answer_at < len(masked):
            errors.append(_error(0, "AMBIGUOUS_FORMAT",
                                 "Mục đáp án phải ghi riêng dưới từng tiêu đề Phần I, Phần II, Phần III."))
    by_kind = {part.kind: part for part in parts}
    numerals = {body[i][1].upper(): part for i, part in enumerate(parts)}
    for position, (index, numeral) in enumerate(tail_headings):
        end = tail_headings[position + 1][0] if position + 1 < len(tail_headings) else len(masked)
        kind, explicit = _kind_of(numeral, masked[index])
        target = by_kind.get(kind) if explicit else numerals.get(numeral.upper()) or by_kind.get(kind)
        if target is None or target.answers:
            errors.append(_error(0, "AMBIGUOUS_FORMAT",
                                 f"Mục đáp án có Phần {numeral.upper()} không khớp với các phần của đề. "
                                 "Đặt toàn bộ đáp án ở cuối đề, mỗi phần một mục."))
            continue
        target.answers = lines.text[index + 1:end] or [""]
    return parts, errors


def _error(number: int, code: str, message: str, location: str | None = None) -> ParserErrorItem:
    return ParserErrorItem.model_validate(
        {"question_no": number, "error_type": code, "message": message, "location": location})


# --- Answer section -----------------------------------------------------------

def _cells(line: str) -> list[str] | None:
    if "|" not in line:
        return None
    cells = [re.sub(r"^[*_\s]+|[*_\s]+$", "", cell) for cell in line.strip().strip("|").split("|")]
    return None if all(re.fullmatch(r":?-*:?", cell) for cell in cells) else cells


def read_truths(text: str) -> str | None:
    """"a) Đúng b) Sai ..." or "Đ S S Đ" as T/F letters; None if anything else is present."""
    text = re.sub(r"[*_$]", "", text).strip()
    result, position = "", 0
    while position < len(text):
        match = _TRUTH.match(text, position)
        if match is None or len(result) == 4:
            return None
        if match["label"] and match["label"].lower() != STATEMENT_LABELS[len(result)]:
            return None
        result += normalize_truth(match["value"])
        position = match.end()
    return result


def _numbers(cells: Sequence[str]) -> list[int] | None:
    matches = [_NUMBER_CELL.match(cell) for cell in cells]
    return [int(m.group(1)) for m in matches if m] if cells and all(matches) else None


def _consecutive(values: Sequence[int]) -> bool:
    return all(b == a + 1 for a, b in zip(values, values[1:], strict=False))


def _statement(cell: str) -> str:
    match = re.fullmatch(r"(?:(?:ý|mệnh đề|câu)\s*)?([a-d])\s*[).:]?", cell.strip(), re.IGNORECASE)
    return match.group(1).lower() if match else ""


def _read_table(rows: list[list[str]], kind: QuestionType) -> list[tuple[int, str]]:
    """Read the usual answer tables; return nothing if the layout has two readings."""
    if kind == "true_false":
        pairs = []
        columns: list[int] | None = None
        pending: dict[int, str] = {}
        by_row = False
        for row in rows:
            if [_statement(cell) for cell in row[1:]] == list(STATEMENT_LABELS):
                by_row = True
            elif by_row and len(row) == 5 and (number := _numbers(row[:1])):
                pairs.append((number[0], "".join(normalize_truth(cell) or "?" for cell in row[1:])))
            elif len(row) > 1 and (header := _numbers(row[1:])):
                columns, pending = header, dict.fromkeys(header, "")
            elif columns and len(row) == len(columns) + 1 and _statement(row[0]):
                expected = STATEMENT_LABELS.index(_statement(row[0]))
                for column, cell in zip(columns, row[1:], strict=True):
                    if len(pending[column]) == expected:
                        pending[column] += normalize_truth(cell) or "?"
        if pairs or any(pending.values()):
            return pairs + list(pending.items())
    # A header row of numbers above a row of answers.
    grid: list[tuple[int, str]] = []
    labelled = False
    for head, values in zip(rows, rows[1:], strict=False):
        if len(head) != len(values) or len(head) < 2:
            continue
        if re.fullmatch(r"câu(?:\s*(?:hỏi|số))?", head[0], re.IGNORECASE) and (numbers := _numbers(head[1:])):
            grid += zip(numbers, values[1:], strict=True)
            labelled = True
    if labelled:
        return grid
    # Alternating cells: number, answer, number, answer.
    alternating: list[tuple[int, str]] = []
    data = [row for row in rows if not re.match(r"^(?:câu|stt)(?:\s*(?:hỏi|số))?$", row[0], re.IGNORECASE)]
    fits = bool(data)
    for row in data:
        numbers = _numbers(row[::2])
        if len(row) % 2 or numbers is None:
            fits = False
            break
        alternating += zip(numbers, row[1::2], strict=True)
    if fits and kind == "short_answer" and len(data) == len(rows) and len(rows) % 2 == 0:
        # Numbers over numbers: without a header the table could also be a grid.
        heads = [_numbers(row) for row in rows[::2]]
        if all(head and _consecutive(head) for head in heads):
            fits = False
    if fits:
        return alternating
    if len(rows) % 2 == 0:
        for head, values in zip(rows[::2], rows[1::2], strict=True):
            numbers = _numbers(head)
            if numbers is None or len(head) != len(values):
                return []
            if kind == "short_answer" and _numbers(values):
                return []
            grid += zip(numbers, values, strict=True)
        return grid
    return []


def _read_line(line: str, kind: QuestionType) -> list[tuple[int, str]]:
    clean = re.sub(r"^[-*+•]\s+", "", re.sub(r"\*\*|__", "", line).strip())
    if kind == "single_choice":
        return [(int(no), key.upper()) for no, key in re.findall(
            r"(\d{1,3})\s*[.:)\-–—−/]?\s*[(\[]?([A-Da-d])[)\]]?(?![\w])", clean)]
    if kind == "short_answer":
        matches = list(_SHORT_PAIRS.finditer(clean))
        if matches and not re.sub(r"[\s;]", "", _SHORT_PAIRS.sub("", clean)):
            return [(int(m.group(1)), m.group(2)) for m in matches]
    pairs = []
    for chunk in re.split(r"\s{2,}(?=(?:câu\s*)?\d{1,3}\s*[.:)])|;\s*(?=(?:câu\s*)?\d{1,3}\s*[.:)])", clean, flags=re.IGNORECASE):
        if match := _KEY_START.match(chunk.strip() + " "):
            unclear = kind == "short_answer" and _UNCLEAR_SIGN.match(chunk.strip())
            # The whole chunk is not a number, so the question is reported, never guessed.
            pairs.append((int(match.group(1)), chunk.strip() if unclear else match["rest"].strip()))
    return pairs


def read_answers(lines: Sequence[str], kind: QuestionType) -> list[tuple[int, str]]:
    """(printed number, raw answer) pairs of one part, in document order."""
    pairs: list[tuple[int, str]] = []
    table: list[list[str]] = []
    current: int | None = None
    for line in [*lines, ""]:
        cells = _cells(line)
        if cells is not None:
            table.append(cells)
            continue
        if "|" in line:  # Markdown separator row
            continue
        if table:
            pairs += _read_table(table, kind)
            table = []
        if not line.strip():
            continue
        if kind == "true_false" and current is not None and re.match(r"^\s*[-*+•]?\s*[*_]*[a-dA-D][*_]*\s*[).:]", line):
            # Statements listed on their own lines below "Câu 1:".
            number, text = pairs[-1]
            pairs[-1] = (number, f"{text} {re.sub(r'^[-*+•] +', '', line.strip())}".strip())
            continue
        found = _read_line(line, kind)
        pairs += found
        current = found[-1][0] if found else None
    return pairs


# --- Part II and Part III questions -------------------------------------------

def _split_statements(text: str) -> tuple[str, dict[str, str]]:
    """Split a true/false group at its a) b) c) d) labels."""
    masked = mask_math_blocks(text)
    for chars in ("abcd", "ABCD"):
        label = _LABEL.format(chars=chars)
        for prefix in (r"^[ \t]*(?:[-*+]\s+)?", r"(?:^|(?<=\s))"):
            matches = list(re.finditer(prefix + label, masked, re.MULTILINE))
            if "".join(m["label"] for m in matches) != chars:
                continue
            ends = [m.start() for m in matches[1:]] + [len(text)]
            values = [re.sub(r"^[*_\s]+|[*_\s]+$", "", text[m.end():end])
                      for m, end in zip(matches, ends, strict=True)]
            return text[:matches[0].start()].strip(), dict(zip(LABELS, values, strict=True))
    return text.strip(), {}


def _normalize(raw: str, kind: QuestionType) -> str:
    if kind == "short_answer":
        return normalize_short_answer(re.sub(r"[*_]", "", raw))
    truths = read_truths(raw)
    return truths if truths and len(truths) == 4 else ""


def _parse_part(part: _Part, offset: int) -> Parsed:
    questions: list[ParsedQuestionItem] = []
    errors: list[ParserErrorItem] = []
    numeral = PART_NUMERALS[part.kind]
    starts = _question_starts(mask_markdown_code_blocks("\n".join(part.body.text)).split("\n"))
    if not starts:
        errors.append(_error(0, "INVALID_FORMAT", f"Phần {numeral} không có câu hỏi nào. Mỗi câu bắt đầu bằng “Câu 1:”.", f"Phần {numeral}"))
    answers: dict[int, list[str]] = {}
    for printed, raw in read_answers(part.answers, part.kind):
        answers.setdefault(printed, []).append(raw)
    printed_numbers = set()
    for position, start in enumerate(starts):
        end = starts[position + 1] if position + 1 < len(starts) else len(part.body.text)
        block = part.body.cut(start, end)
        header = _QUESTION.match(block.text[0])
        assert header is not None
        printed = int(header["no"])
        printed_numbers.add(printed)
        number = offset + position + 1
        location = f"Phần {numeral}, câu {printed}"

        def fail(code: str, message: str, number: int = number, location: str = location) -> None:
            errors.append(_error(number, code, f"{location}: {message}", location))

        if position and printed != questions[-1].printed_no + 1:
            fail("INVALID_QUESTION_NO", "số câu không liên tiếp trong phần.")
        text = "\n".join([block.text[0][header.end():], *block.text[1:]]).strip()
        whole = text
        solution = None
        if match := _SOLUTION.search(text):
            solution = text[match.end():].strip() or None
            text = text[:match.start()].strip()
        inline = ""
        if match := _INLINE_ANSWER.search(text):
            inline = re.sub(r"[.…_*\s]+$", "", match["value"]).strip()
            text = (text[:match.start()] + text[match.end():]).strip()

        options: dict[str, str] = {}
        stem = text
        if part.kind == "true_false":
            stem, options = _split_statements(text)
            if len(options) != 4 or any(not value for value in options.values()):
                fail("INVALID_FORMAT", "cần đủ bốn ý a), b), c), d), mỗi ý một dòng.")
        elif extract_options_from_text(text).options:
            fail("INVALID_FORMAT", "câu trả lời ngắn không có phương án A, B, C, D.")
        if not stem:
            fail("EMPTY_STEM", "chưa có nội dung câu hỏi.")

        raw_answers = answers.get(printed, []) + ([inline] if inline else [])
        keys = {_normalize(raw, part.kind) for raw in raw_answers}
        key = ""
        if not raw_answers:
            fail("MISSING_ANSWER", "chưa có đáp án.")
        elif "" in keys:
            fail("MISSING_ANSWER", (
                f"đáp số “{raw_answers[0][:40]}” không tô được trên phiếu. Đáp số là số nguyên hoặc số thập phân, "
                "tối đa 4 ký tự kể cả dấu âm và dấu phẩy."
                if part.kind == "short_answer" else "cần ghi Đúng hoặc Sai cho đủ bốn ý a), b), c), d)."))
        elif len(keys) > 1:
            fail("CONFLICTING_ANSWER_KEY", "có nhiều đáp án khác nhau.")
        else:
            key = keys.pop()
        if any(block.omml):
            fail("UNPARSED_OMML", "có công thức Word không đọc được.")
        if any(block.image):
            fail("UNPARSED_IMAGE", "có hình ảnh, hiện chưa hỗ trợ.")
        questions.append(ParsedQuestionItem(
            question_no=number, raw_content=stem, options=options, correct_key=key, solution_md=solution,
            has_missing_answer=not key, has_unparsed_omml=any(block.omml), has_unparsed_image=any(block.image),
            is_empty_stem=not stem, has_security_warning=check_prompt_injection(whole),
            question_type=part.kind, printed_no=printed,
        ))
    for printed in sorted(set(answers) - printed_numbers):
        errors.append(_error(0, "SURPLUS_ANSWER_KEY", f"Phần {numeral}: đáp án câu {printed} không có câu hỏi tương ứng.",
                             f"Phần {numeral}, câu {printed}"))
    return questions, errors


def parse_parts(lines: Lines, part_one: PartOneParser, clean: Clean | None = None) -> Parsed | None:
    """Parse a multi-part exam; None means the original parser should handle it."""
    if not settings.QUESTION_TYPES_ENABLED:
        return None
    # A Word paragraph can hold several lines (Shift+Enter).
    rows = [(row, omml, image) for text, omml, image in zip(lines.text, lines.omml, lines.image, strict=True)
            for row in text.split("\n")]
    lines = Lines([row[0] for row in rows], [row[1] for row in rows], [row[2] for row in rows])
    masked = mask_markdown_code_blocks("\n".join(lines.text)).split("\n")
    split = split_parts(lines, masked)
    if split is None:
        return None
    parts, errors = split
    if errors:
        return [], errors
    questions: list[ParsedQuestionItem] = []
    for part in parts:
        offset = len(questions)
        if clean is not None:
            part.answers = clean(Lines(part.answers), True).text if part.answers else []
        if part.kind != "single_choice":
            if clean is not None:
                part.body = clean(part.body, False)
            found, problems = _parse_part(part, offset)
            questions += found
            errors += problems
            continue
        keys = read_answers(part.answers, part.kind)
        body = Lines([*part.body.text], [*part.body.omml], [*part.body.image])
        if keys:
            extra = ["", "Đáp án:", *(f"{number}. {key}" for number, key in keys)]
            body = Lines(body.text + extra, body.omml + [False] * len(extra), body.image + [False] * len(extra))
        found, problems = part_one(body)
        renumber: dict[int, int] = {}
        for position, question in enumerate(found, start=1):
            if question.question_no != position:
                errors.append(_error(position, "INVALID_QUESTION_NO",
                                     f"Phần I, câu {question.question_no}: các câu phải đánh số liên tiếp từ 1.",
                                     f"Phần I, câu {question.question_no}"))
            renumber.setdefault(question.question_no, position)
            question.printed_no = question.question_no
            question.question_no = position
        for problem in problems:
            problem.location = f"Phần I, câu {problem.question_no}" if problem.question_no > 0 else "Phần I"
            problem.question_no = renumber.get(problem.question_no, 0)
        if not found and not problems:
            errors.append(_error(0, "INVALID_FORMAT", "Phần I không có câu hỏi nào.", "Phần I"))
        questions += found
        errors += problems
    errors.sort(key=lambda item: item.question_no)
    return questions, errors
