import json

import pytest

from app.models.schemas import GeneratedVariant
from app.services.ai.schema_repair import (
    SchemaRepairFailedError,
    extract_json_str,
    repair_json_output,
)


@pytest.mark.parametrize("command", [
    "times", "frac", "sqrt", "alpha", "sum", "theta", "right", "beta", "underbrace",
    "tanh", "rangle", "rceil", "nexists", "not",
])
def test_latex_commands_survive_single_and_double_json_escaping(command):
    from pydantic import BaseModel

    from app.services.ai.structured_output import parse_model_output

    class MathText(BaseModel):
        text: str

    expected = "$4 \\" + command + "{2}$"
    raw = '{"text":"' + expected + '"}'
    assert parse_model_output(raw, MathText).text == expected
    correct = json.dumps({"text": expected})
    assert extract_json_str(correct) == correct
    assert parse_model_output(correct, MathText).text == expected

    fenced = 'literal ```json {"text":"different"} ``` end'
    assert parse_model_output(json.dumps({"text": fenced}), MathText).text == fenced


def test_latex_cleanup_preserves_json_newlines_quotes_and_roundtrip():
    from app.services.blueprint.common import canonical

    data = {"text": 'Dòng một\nDòng hai: "kết quả" $u_5 = 4 \\times 2$.'}
    encoded = canonical(data)
    assert json.loads(extract_json_str(encoded)) == data
    assert canonical(json.loads(extract_json_str(encoded))) == encoded


@pytest.mark.parametrize("prose", ["line one\nu", "column\text", "line\rightarrow", "line\frac", "$$x=1\ny=2$$", "$$x=1\nu=2$$", "$a\tb$", r"$\nu\ne 2\to x$"])
def test_prose_control_escapes_are_not_reinterpreted_as_math(prose):
    data = {"text": prose}
    encoded = json.dumps(data)
    assert json.loads(extract_json_str(encoded)) == data


@pytest.mark.parametrize("command", ["times", "tanh", "rangle", "rceil", "nexists", "not"])
def test_raw_solution_latex_field_is_math_before_delimiters_are_added(command):
    from pathlib import Path

    from app.models.generation import CandidatePayload, render_solution
    from app.services.ai.structured_output import parse_model_output
    from app.services.validator.pipeline import validate_solution

    data = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))["candidates"][0]
    expected = "4 \\" + command + " 2"
    data["solution"]["steps"][0]["latex"] = expected
    correct = json.dumps(data)
    raw = correct.replace("4 \\\\" + command + " 2", expected)
    parsed = parse_model_output(raw, CandidatePayload)
    assert parsed.solution.steps[0].latex == expected
    assert "$$" + expected + "$$" in render_solution(parsed.solution)
    assert all(check.passed for check in validate_solution(parsed))
    assert parse_model_output(correct, CandidatePayload) == parsed


def test_extract_json_str_with_markdown_fences():
    """Kiểm tra trích xuất JSON khi AI bọc trong markdown code fence."""
    raw = """```json
    {
      "variant_id": "v1",
      "source_question_id": "q1",
      "question_text": "Giải pt $x^2=4$?",
      "options": ["2", "-2", "0", "4"],
      "correct_answer": "2",
      "solution_steps": "$x = \\pm 2$"
    }
    ```"""
    cleaned = extract_json_str(raw)
    assert cleaned.startswith("{")
    assert cleaned.endswith("}")

    data = json.loads(cleaned)
    variant = GeneratedVariant(**data)
    assert variant.variant_id == "v1"


def test_heuristic_repair_success():
    """Kiểm tra trường hợp bọc markdown fence được tự sửa ở bước Heuristic mà chưa cần gọi AI."""
    raw = """Dưới đây là kết quả của bạn:
```json
{
  "variant_id": "var_auto_01",
  "source_question_id": "q10",
  "question_text": "Tìm $x$ biết $2x = 6$?",
  "options": ["1", "2", "3", "4"],
  "correct_answer": "3",
  "solution_steps": "$x = 3$",
  "seed": 99
}
```
Chúc bạn học tốt!"""

    variant = repair_json_output(
        raw_text=raw,
        error_details="Extra text outside JSON",
        target_schema=GeneratedVariant,
        max_attempts=2
    )

    assert isinstance(variant, GeneratedVariant)
    assert variant.variant_id == "var_auto_01"
    assert variant.correct_answer == "3"


class MockRepairAIClient:
    """Mock client giả lập Gemini sửa lỗi thành công ở lượt 1."""
    def __init__(self, fixed_data: dict):
        self.fixed_data = fixed_data
        self.call_count = 0

    def repair_response(self, text: str) -> str:
        self.call_count += 1
        return json.dumps(self.fixed_data)


def test_ai_repair_loop_success():
    """Kiểm tra vòng lặp AI repair khi JSON hỏng cú pháp hoàn toàn."""
    broken_json = '{"variant_id": "v2", "source_question_id": "q2", options: [broken'

    fixed_data = {
        "variant_id": "v2_repaired",
        "source_question_id": "q2",
        "question_text": "Tính $1+1=2$?",
        "options": ["1", "2", "3", "4"],
        "correct_answer": "2",
        "solution_steps": "1 + 1 = 2",
        "seed": 10
    }
    mock_ai = MockRepairAIClient(fixed_data=fixed_data)

    variant = repair_json_output(
        raw_text=broken_json,
        error_details="JSONDecodeError: Expecting property name enclosed in double quotes",
        target_schema=GeneratedVariant,
        ai_client=mock_ai,
        max_attempts=2
    )

    assert isinstance(variant, GeneratedVariant)
    assert variant.variant_id == "v2_repaired"
    assert mock_ai.call_count == 1


def test_repair_exceed_max_attempts_raises_error():
    """Kiểm tra khi vượt quá số lần thử tối đa (2 lần) thì ném SchemaRepairFailedError."""
    broken_json = "VĂN BẢN KHÔNG PHẢI LÀ JSON"

    with pytest.raises(SchemaRepairFailedError) as exc_info:
        repair_json_output(
            raw_text=broken_json,
            error_details="No JSON object could be decoded",
            target_schema=GeneratedVariant,
            ai_client=None,  # Không có client để cứu
            max_attempts=2
        )

    assert "Schema Repair thất bại" in str(exc_info.value)

@pytest.mark.parametrize('text', [
    r'`$\times$`', r'```latex $\frac{1}{2}$ ```',
    r'$\times', r'$$\times$ x$$', r'$\(\theta\)$',
    r'prose \geq 2',
])
def test_ambiguous_or_code_context_is_preserved(text):
    from app.services.ai.schema_repair import sanitize_latex_backslashes
    raw = '{"text":"' + text + '"}'
    assert sanitize_latex_backslashes(raw) == raw


def test_plain_json_fence_content_is_not_extracted():
    raw = json.dumps({'text': '```json {"wrong": true} ```'})
    assert extract_json_str(raw) == raw


@pytest.mark.parametrize('raw', ['{"text":"a","text":"b"}', '{"text":NaN}', '{"text":1e999}'])
def test_repair_rejects_strict_json_violations(raw):
    from pydantic import BaseModel

    class Text(BaseModel):
        text: str | float

    with pytest.raises(SchemaRepairFailedError):
        repair_json_output(raw, 'invalid', Text, max_attempts=0)

@pytest.mark.parametrize('command', ['times', 'frac', 'theta', 'neq', 'geq', 'cdot', 'nu', 'tau', 'ne', 'neg', 'to', 'tilde', 'triangle', 'tanh', 'rangle', 'rceil', 'nexists', 'not'])
@pytest.mark.parametrize("delimiter", ["$", "$$"])
def test_shared_boundary_repairs_math_idempotently(command, delimiter):
    from pydantic import BaseModel

    from app.services.ai.schema_repair import sanitize_latex_backslashes
    from app.services.ai.structured_output import parse_model_output

    class Text(BaseModel):
        text: str

    expected = (delimiter if command == 'nu' else delimiter + 'x ') + '\\' + command + ' 2' + delimiter
    raw = '{"text":"' + expected + '"}'
    cleaned = sanitize_latex_backslashes(raw)
    assert sanitize_latex_backslashes(cleaned) == cleaned
    assert parse_model_output(raw, Text).text == expected
    assert repair_json_output(raw, 'escape', Text).text == expected

    class RepairClient:
        def repair_response(self, text):
            return raw

    assert repair_json_output('broken', 'invalid', Text, ai_client=RepairClient()).text == expected


@pytest.mark.parametrize('text', [
    'line\neq', 'column\text', 'Tiếng Việt: "đúng"',
    r'`$\times$`', r'```latex $\frac{1}{2}$ ```', r'cost \$5',
])
def test_valid_json_code_and_prose_roundtrip(text):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    raw = json.dumps({'text': text}, ensure_ascii=False)
    assert sanitize_latex_backslashes(raw) == raw
    assert json.loads(extract_json_str(raw)) == {'text': text}


def test_all_boundaries_reject_oversized_response_without_repair_call():
    from pydantic import BaseModel

    from app.services.ai.structured_output import parse_model_output
    from app.services.blueprint.common import MAX_RESPONSE_BYTES, ToolError

    class Text(BaseModel):
        text: str

    raw = json.dumps({'text': 'x' * MAX_RESPONSE_BYTES})
    client = MockRepairAIClient({'text': 'small'})
    with pytest.raises(ToolError, match='kích thước'):
        parse_model_output(raw, Text)
    with pytest.raises(SchemaRepairFailedError, match='AI_OUTPUT_TOO_LARGE'):
        repair_json_output(raw, 'size', Text, ai_client=client)
    assert client.call_count == 0


@pytest.mark.parametrize('repaired', ['{"text":"a","text":"b"}', '{"text":NaN}', '{"text":1e999}'])
def test_ai_repair_output_cannot_bypass_strict_json(repaired):
    from pydantic import BaseModel

    class Text(BaseModel):
        text: str | float

    class RepairClient:
        def repair_response(self, text):
            return repaired

    with pytest.raises(SchemaRepairFailedError):
        repair_json_output('broken', 'invalid', Text, ai_client=RepairClient())

@pytest.mark.parametrize('opener,closer', [('(', ')'), ('[', ']')])
@pytest.mark.parametrize('slash_count', [2, 4])
def test_literal_slash_pairs_do_not_create_math_context(opener, closer, slash_count):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    text = '\\' * slash_count + opener + '\t' + 'imes' + '\\' * slash_count + closer
    raw = json.dumps({'text': text})
    assert sanitize_latex_backslashes(raw) == raw


@pytest.mark.parametrize('slash_count', [1, 3, 5])
def test_escaped_dollar_parity_does_not_create_math_context(slash_count):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    text = '\\' * slash_count + '$' + '\t' + 'imes' + '\\' * slash_count + '$'
    raw = json.dumps({'text': text})
    assert sanitize_latex_backslashes(raw) == raw


@pytest.mark.parametrize('slash_count', [2, 4])
def test_even_slash_pairs_allow_unescaped_dollar_math(slash_count):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    text = '\\' * slash_count + '$' + '\t' + 'imes' + '\\' * slash_count + '$'
    raw = json.dumps({'text': text})
    repaired = json.loads(sanitize_latex_backslashes(raw))
    assert repaired['text'] == text.replace('\t' + 'imes', r'\times')

@pytest.mark.parametrize('raw', [
    r'{"text":"\u0060$\times$\u0060"}',
    r'{"text":"\u005c$5 then \times$"}',
    r'{"text":"\u007e\u007e\u007e$\times$\u007e\u007e\u007e"}',
    r'{"text":"$\times\u0024"}',
])
def test_unicode_context_characters_are_not_guessed(raw):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    assert sanitize_latex_backslashes(raw) == raw


def test_unicode_prose_does_not_prevent_explicit_math_repair():
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    raw = r'{"text":"Ti\u1ebfng Vi\u1ec7t $2 \times 3$"}'
    repaired = json.loads(sanitize_latex_backslashes(raw))
    assert repaired['text'] == 'Tiếng Việt $2 \\times 3$'

@pytest.mark.parametrize('command', ['nu', 'tau', 'ne', 'neg', 'to', 'tilde', 'triangle', 'tanh', 'rangle', 'rceil', 'nexists', 'not'])
def test_collision_commands_remain_controls_in_prose(command):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    raw = '{"text":"line \\' + command + ' next"}'
    assert sanitize_latex_backslashes(raw) == raw

@pytest.mark.parametrize('text', ['$x={1}\nu=2$', '$f(x)\nu=2$', '$x=1 \nu=2$'])
def test_ambiguous_newline_after_operand_is_preserved(text):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    raw = json.dumps({'text': text})
    assert sanitize_latex_backslashes(raw) == raw

@pytest.mark.parametrize('command', ['tanh', 'rangle', 'rceil', 'nexists', 'not'])
@pytest.mark.parametrize('code_marker', ['`', '```'])
def test_remaining_collision_commands_in_code_are_preserved(command, code_marker):
    from app.services.ai.schema_repair import sanitize_latex_backslashes

    text = code_marker + '$\\' + command + '$' + code_marker
    raw = '{"text":"' + text + '"}'
    assert sanitize_latex_backslashes(raw) == raw
    escaped = json.dumps({'text': text})
    assert sanitize_latex_backslashes(escaped) == escaped
