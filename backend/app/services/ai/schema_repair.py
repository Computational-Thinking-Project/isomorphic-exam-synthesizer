import json
import logging
import math
import re
from typing import Any, Optional, Type, TypeVar

from google.genai import types
from pydantic import BaseModel

from app.services.blueprint.common import MAX_RESPONSE_BYTES, ToolError, strict_json

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


class SchemaRepairFailedError(Exception):
    """Ném ra khi việc sửa lỗi JSON/Schema thất bại sau số lần thử tối đa."""
    pass


# Work on JSON string lexemes so escaped quotes and existing escaped slashes
# remain byte-for-byte intact. This is deliberately not a Markdown parser.
_JSON_STRING = re.compile(r'"(?:\\.|[^"\\])*"', re.DOTALL)


def _math_context(content: str, raw_math: bool) -> set[int]:
    # Collapse only doubled backslashes for context inspection, keeping a map
    # back to offsets in the original JSON spelling.
    units = list(re.finditer(r"\\\\|\\.|[^\\]", content, re.DOTALL))
    visible = "".join("\\" if m.group() == "\\\\" else m.group() for m in units)
    offsets: list[int] = []
    for unit in units:
        offsets.extend([unit.start()] * (1 if unit.group() == "\\\\" else len(unit.group())))
    protected: set[int] = set()
    closing = None
    for token in re.finditer(r"`+|~{3,}", visible):
        if closing is None:
            closing = (token.group(), token.start())
        elif token.group() == closing[0]:
            protected.update(range(closing[1], token.end()))
            closing = None
    if closing:
        protected.update(range(closing[1], len(visible)))
    if raw_math:
        return {offsets[i] for i in range(len(visible)) if i not in protected}
    closers = {"$": "$", "$$": "$$", r"\(": r"\)", r"\[": r"\]"}
    opener = None
    spans = []
    for token in re.finditer(r"\\\\|\\[()\[\]$]|\$+", visible):
        if token.start() in protected or token.group() in {r"\$", r"\\"}:
            continue
        value = token.group()
        if opener is None and value in closers:
            opener = (value, token.start())
        elif opener is not None and value == closers[opener[0]]:
            spans.append((opener[1], token.end()))
            opener = None
        else:
            # Mixed/nested/repeated delimiters are ambiguous. Leave this whole
            # field to strict parsing and the existing repair/retry mechanism.
            return set()
    if opener is not None:
        return set()
    return {offsets[i] for start, end in spans for i in range(start, end) if i not in protected}


def sanitize_latex_backslashes(json_str: str) -> str:
    """Repair single LaTeX slashes only in explicit, balanced math contexts."""
    previous_end = 0
    previous_string = ""

    def repair(match: re.Match[str]) -> str:
        nonlocal previous_end, previous_string
        content = match.group()[1:-1]
        raw_math = previous_string == '"latex"' and json_str[previous_end:match.start()].strip() == ":"
        previous_end, previous_string = match.end(), match.group()
        if "\\" not in content:
            return match.group()
        # Unicode spellings of context markers can hide code or escaped math.
        # Keep those ambiguous fields intact rather than guessing intent.
        if re.search(r"\\u(?:002[489]|005[bcd]|0060|007e)", content, re.IGNORECASE):
            return match.group()
        math_offsets = _math_context(content, raw_math)
        output = []
        index = 0
        while index < len(content):
            char = content[index]
            if char == "\\" and index + 1 < len(content):
                following = content[index + 1]
                if following == "\\":
                    output.append(content[index:index + 2])
                    index += 2
                    continue
                unicode_escape = following == "u" and re.match(r"[0-9a-fA-F]{4}", content[index + 2:index + 6])
                invalid = following not in '/"\\bfnrtu' or following == "u" and not unicode_escape
                in_math = index in math_offsets
                ambiguous_control = following in "bf" or (
                    following in "nrt" and index + 2 < len(content)
                    and content[index + 2].isalpha()
                )
                if in_math and ambiguous_control:
                    raise ToolError(
                        "AI_AMBIGUOUS_MATH_ESCAPE",
                        "Ambiguous JSON control escape in math; JSON-escape LaTeX backslashes.",
                    )
                repair_slash = in_math and invalid and not unicode_escape
                output.append("\\\\" if repair_slash else "\\")
                output.append(following)
                index += 2
                continue
            output.append(char)
            index += 1
        return '"' + "".join(output) + '"'

    return _JSON_STRING.sub(repair, json_str)


def extract_json_str(text: str) -> str:
    """Strip an outer JSON fence, never a fence embedded in a JSON string."""
    text = text.strip()
    if not text.startswith(("{", "[", '"')):
        # Permit the legacy client's explanatory prose around a standalone
        # fenced document, but require fence boundaries on their own lines.
        match = re.search(r"(?m)^```(?:json)?[ \t]*\r?\n", text)
        if match:
            closing = re.search(r"(?m)^[ \t]*```[ \t]*$", text[match.end():])
            if closing:
                text = text[match.end():match.end() + closing.start()].strip()
    return sanitize_latex_backslashes(text)


def decode_model_json(text: str) -> Any:
    """One bounded strict JSON boundary shared by generation and repair."""
    if len(text.encode("utf-8")) > MAX_RESPONSE_BYTES:
        raise ToolError("AI_OUTPUT_TOO_LARGE", "Output AI vượt giới hạn kích thước.")
    data = strict_json(extract_json_str(text))
    pending = [(None, data)]
    while pending:
        field, value = pending.pop()
        if isinstance(value, float) and not math.isfinite(value):
            raise ToolError("INVALID_JSON", "JSON must not contain nonfinite numbers.")
        if isinstance(value, str):
            # Decode Unicode context markers first, then inspect their actual
            # math/code context. Re-encoding protects literal LaTeX slashes.
            sanitize_latex_backslashes(json.dumps(
                {"latex" if field == "latex" else "text": value}, ensure_ascii=False,
            ))
        elif isinstance(value, dict):
            pending.extend(value.items())
        elif isinstance(value, list):
            pending.extend((field, item) for item in value)
    return data


def repair_json_output(
    raw_text: str,
    error_details: str,
    target_schema: Type[T],
    ai_client: Optional[Any] = None,
    max_attempts: int = 2
) -> T:
    """
    Tự động sửa chuỗi JSON/Pydantic bị lỗi thông qua:
    1. Heuristic cleaning: Loại bỏ markdown code blocks, khoảng trắng thừa.
    2. AI-assisted repair pass: Gửi lại lỗi và chuỗi hỏng cho Gemini để tái cấu trúc JSON (tối đa max_attempts lần).

    :param raw_text: Chuỗi văn bản thô AI trả về bị lỗi
    :param error_details: Chi tiết lỗi (ValidationError hoặc JSONDecodeError)
    :param target_schema: Lớp Pydantic model đích cần parse
    :param ai_client: Đối tượng GeminiClient hoặc MockClient để thực hiện cuộc gọi repair
    :param max_attempts: Số lượt repair tối đa (mặc định: 2)
    :return: Đối tượng Pydantic đã được sửa hợp lệ
    :raises SchemaRepairFailedError: Khi không thể sửa sau số lần thử tối đa
    """
    logger.warning("Bắt đầu quy trình Schema Repair Pass. Lỗi ban đầu: %s", error_details)

    # Bước 1: Thử làm sạch cơ bản (Heuristic repair)
    if len(raw_text.encode("utf-8")) > MAX_RESPONSE_BYTES:
        raise SchemaRepairFailedError("AI_OUTPUT_TOO_LARGE: response exceeds the size limit.")
    try:
        data = decode_model_json(raw_text)
        return target_schema(**data)
    except Exception as e:
        logger.info("Heuristic repair không đủ, tiến hành gọi AI repair: %s", e)

    # Bước 2: AI-Assisted Repair Loop (tối đa max_attempts lượt)
    current_text = raw_text
    current_error = str(error_details)

    for attempt in range(1, max_attempts + 1):
        logger.info("Thực hiện AI Repair lượt %d/%d", attempt, max_attempts)

        repair_prompt = f"""Dưới đây là một phản hồi JSON bị lỗi khi parse vào Pydantic model `{target_schema.__name__}`:

[NỘI DUNG GẶP LỖI]
{current_text}

[CHI TIẾT LỖI GẶP PHẢI]
{current_error}

YÊU CẦU:
1. Hãy sửa lại chuỗi trên thành MỘT chuỗi JSON hợp lệ 100%, thỏa mãn đầy đủ các trường của `{target_schema.__name__}`.
2. Tuyệt đối giữ nguyên giá trị toán học, câu hỏi, các phương án và lời giải; chỉ sửa cấu trúc và định dạng cú pháp JSON.
3. Chỉ trả về duy nhất chuỗi JSON hợp lệ, không kèm văn bản giải thích.
"""

        try:
            if ai_client is not None and hasattr(ai_client, "client"):
                # Gọi qua SDK chính thức của GeminiClient
                config = types.GenerateContentConfig(
                    system_instruction="Bạn là chuyên gia sửa lỗi cú pháp JSON và Pydantic schema validation.",
                    response_mime_type="application/json",
                    response_schema=target_schema,
                )
                if callable(getattr(ai_client, "generate_content", None)):
                    response = ai_client.generate_content(contents=repair_prompt, config=config)
                else:
                    response = ai_client.client.models.generate_content(
                        model=ai_client.model_name,
                        contents=repair_prompt,
                        config=config,
                    )
                data = decode_model_json(response.text or "")
                repaired_obj = target_schema(**data)
                logger.info("AI Repair thành công ở lượt %d!", attempt)
                return repaired_obj

            elif ai_client is not None and hasattr(ai_client, "repair_response"):
                # Dành cho MockClient trong unit test
                repaired_raw = ai_client.repair_response(current_text)
                data = decode_model_json(repaired_raw)
                return target_schema(**data)

            else:
                # Không có client để gọi repair
                break

        except Exception as repair_exc:
            current_error = str(repair_exc)
            logger.warning("Lượt repair %d thất bại: %s", attempt, current_error)

    raise SchemaRepairFailedError(
        f"Schema Repair thất bại sau {max_attempts} lượt thử. Lỗi cuối cùng: {current_error}"
    )
