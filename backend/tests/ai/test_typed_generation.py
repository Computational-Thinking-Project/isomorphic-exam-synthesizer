"""Blueprint profile and generation loop for true/false and short-answer questions."""

import copy
import json
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.models.generation import ValidationReport
from app.models.schemas import SourceQuestion
from app.services.ai.gateway import RequestBudget, RequestContext
from app.services.blueprint.adapters import prepare_sources, source_to_item, validate_math_blueprint
from app.services.blueprint.common import ToolError, canonical
from app.services.blueprint.prompt_builder import type_note
from app.services.blueprint.service import source_fingerprint
from app.services.generation.prompts import SHORT_ANSWER_SYSTEM, TRUE_FALSE_SYSTEM, true_false_key
from app.services.generation.service import GenerationService
from app.services.validator.pipeline import validate_solution

FIXTURE = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))


def source(kind):
    typed = {"options": [f"Mệnh đề {i}" for i in range(4)], "correct_answer": "TFFT"} if kind == "true_false" \
        else {"options": [], "correct_answer": "1,5"}
    return SourceQuestion.model_validate({**FIXTURE["source"], **typed})


def blueprint(kind, item):
    """Turn the single-choice fixture into the typed response format."""
    value = copy.deepcopy(FIXTURE["blueprint"])
    old = value["requirement"]["source"]
    text = json.dumps(value, ensure_ascii=False)
    for option in old["options"]:  # keep every reference valid when options disappear
        if kind == "short_answer":
            text = text.replace(f'"{option["id"]}"', f'"{old["content"][0]["id"]}"')
    value = json.loads(text)
    value["requirement"]["source"] = copy.deepcopy(item["source"])
    response = value["requirement"]["response_spec"]
    if kind == "true_false":
        response.update(format="multiple_choice", correct_option_count=2)
        value["constraint"]["source_check"]["computed_answer"] = None
    else:
        response.update(format="numeric", option_count=None, correct_option_count=None, distractor_policy=None)
        response["grading"]["mode"] = "exact_value"
        value["constraint"]["source_check"]["computed_answer"] = None
    return value


def answer(kind, i, bad=False):
    if kind == "true_false":
        return {"question_text": f"Đề dẫn {i}.", "statements": [
            {"steps": [{"explanation": "Tính.", "latex": None}], "true_text": f"Đúng {i}{j}.",
             "false_text": f"Sai {i}{j}.", "why_false": "Sai."}
            for j in range(4)
        ]}
    return {"question_text": f"Câu {i}.", "steps": [{"explanation": "Tính.", "latex": None}],
            "exact_value": "12{,}25" if bad else f"{i}", "answer": "12,25" if bad else f"{i}"}


def service(replies):
    calls = []

    async def generate(**kwargs):
        await kwargs["context"].reserve_request()
        calls.append(kwargs)
        return SimpleNamespace(text=canonical(replies.pop(0)), candidates=[SimpleNamespace(finish_reason="STOP")],
                               model_version="offline", usage_metadata=None)

    async def validate(candidate, **_):
        return ValidationReport(checks=validate_solution(candidate))

    gateway = SimpleNamespace(model="offline", generate_content=AsyncMock(side_effect=generate))
    return GenerationService(gateway, SimpleNamespace(validate=AsyncMock(side_effect=validate))), calls


@pytest.mark.asyncio
@pytest.mark.parametrize("kind,system", [("true_false", TRUE_FALSE_SYSTEM), ("short_answer", SHORT_ANSWER_SYSTEM)])
async def test_batch_generates_typed_variants_in_one_request(kind, system):
    src = source(kind)
    item = source_to_item(src)
    svc, calls = service([{"variants": [{"version_index": i, "candidate": answer(kind, i)} for i in (1, 2, 3)]}])
    result = await svc.generate_exam_drafts(
        [src], {src.id: blueprint(kind, item)}, confirmed_source_hash=source_fingerprint(prepare_sources([src])),
        n_versions=3, context=RequestContext(time.monotonic() + 30, RequestBudget(5).reserve),
    )
    assert result.status == "generated" and len(calls) == 1
    assert calls[0]["config"].system_instruction == system
    keys = [r.candidate.correct_key for r in result.results]
    assert keys == ([true_false_key(100 + v * 1000) for v in (1, 2, 3)] if kind == "true_false" else ["1", "2", "3"])
    if kind == "true_false":  # code picks the statement that matches its key; the model never sees the key
        for result in result.results:
            assert [option.startswith("Đúng") for option in result.candidate.options] == [
                truth == "T" for truth in result.candidate.correct_key
            ]
            assert result.candidate.correct_key not in calls[0]["contents"]


@pytest.mark.asyncio
async def test_answer_that_does_not_fit_the_grid_is_requested_again_alone():
    src = source("short_answer")
    bp = blueprint("short_answer", source_to_item(src))
    svc, calls = service([
        {"variants": [{"version_index": 1, "candidate": answer("short_answer", 1)},
                      {"version_index": 2, "candidate": answer("short_answer", 2, bad=True)}]},
        answer("short_answer", 2, bad=True), answer("short_answer", 2),
    ])
    result = await svc.generate_exam_drafts(
        [src], {src.id: bp}, confirmed_source_hash=source_fingerprint(prepare_sources([src])),
        n_versions=2, context=RequestContext(time.monotonic() + 30, RequestBudget(5).reserve),
    )
    assert [r.candidate.correct_key for r in result.results] == ["1", "2"]
    assert len(calls) == 3 and "bốn ký tự" in calls[2]["contents"]


@pytest.mark.parametrize("kind", ["true_false", "short_answer"])
def test_blueprint_must_use_the_format_of_the_source(kind):
    svc, _ = service([])
    item = source_to_item(source(kind))
    good = blueprint(kind, item)
    validate_math_blueprint(good, item, svc.contracts, svc.schema)
    other = copy.deepcopy(good)
    if kind == "true_false":
        other["requirement"]["response_spec"].update(format="single_choice", correct_option_count=1)
    else:
        other["requirement"]["response_spec"].update(format="short_text")
    with pytest.raises(ToolError):
        validate_math_blueprint(other, item, svc.contracts, svc.schema)


def test_only_new_types_get_a_prompt_note_and_versions_get_distinct_truths():
    assert type_note(source_to_item(SourceQuestion.model_validate(FIXTURE["source"]))) == ""
    assert "đúng/sai" in type_note(source_to_item(source("true_false")))
    assert "trả lời ngắn" in type_note(source_to_item(source("short_answer")))
    for index in range(22):
        patterns = {true_false_key(100 + version * 1000 + index) for version in range(1, 5)}
        assert len(patterns) == 4 and all(1 <= p.count("T") <= 3 for p in patterns)
