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


def test_raw_solution_latex_field_is_math_before_delimiters_are_added():
    from pathlib import Path

    from app.models.generation import CandidatePayload, render_solution
    from app.services.ai.structured_output import parse_model_output
    from app.services.validator.pipeline import validate_solution

    data = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))["candidates"][0]
    data["solution"]["steps"][0]["latex"] = r"4 \times 2"
    correct = json.dumps(data)
    raw = correct.replace(r"4 \\times 2", r"4 \times 2")
    parsed = parse_model_output(raw, CandidatePayload)
    assert parsed.solution.steps[0].latex == r"4 \times 2"
    assert r"$$4 \times 2$$" in render_solution(parsed.solution)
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
