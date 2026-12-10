"""Union permissions never rewrite Blueprint evidence or historical policy."""

import json
from copy import deepcopy
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.models.generation import CandidatePayload
from app.services.blueprint.common import ToolError, canonical
from app.services.generation.mode_mapper import mode_question_policy, question_policy
from app.services.generation.prompts import BLUEPRINT_SYSTEM, SYSTEM, build_prompt
from app.services.generation.service import GenerationService, fingerprint
from tests.ai.test_targeted_regeneration import handoff as handoff  # noqa: F401
from tests.generation.test_ai_batch_integration import ai_case as ai_case  # noqa: F401
from tests.generation.test_ai_batch_integration import execute
from tests.generation.test_per_question_policy import fixture_sources


@pytest.mark.parametrize("dimension", ["values", "context", "wording", "names", "representation", "option_order"])
def test_union_and_historical_policy_are_distinct_and_immutable(dimension):
    sources, blueprints = fixture_sources()
    blueprint = blueprints[sources[3].id]
    blueprint["requirement"]["variation_policy"]["allowed_transformations"][0]["dimension"] = dimension
    original = deepcopy(blueprint)
    expected = [] if dimension == "option_order" else [dimension]
    expected_kind = "ORIGINAL_CLONE" if dimension == "option_order" else "AI_RESULT"
    assert question_policy(blueprint, "1.3") == {"canonical_dimensions": expected, "result_kind": expected_kind}
    for version in ("1.1", "1.2"):
        old = question_policy(blueprint, version)
        assert old["result_kind"] == ("AI_RESULT" if dimension in {"values", "context"} else "ORIGINAL_CLONE")
    assert mode_question_policy("shuffle_only", blueprint, "1.3") == {
        "canonical_dimensions": [], "result_kind": "ORIGINAL_CLONE",
    }
    service = GenerationService(SimpleNamespace(model="fixture"))
    if expected:
        service._prepare(sources[3], blueprint, expected, mapping_version="1.3")
        assert "forbidden_changes" in build_prompt(blueprint=blueprint, seed=1, variation_modes=expected)
    assert blueprint == original


def test_union_does_not_grant_unlisted_non_baseline_dimension():
    sources, blueprints = fixture_sources()
    service = GenerationService(SimpleNamespace(model="fixture"))
    with pytest.raises(ToolError):
        service._prepare(sources[3], blueprints[sources[3].id], ["values", "context", "names"], mapping_version="1.3")


@pytest.mark.parametrize("transforms", [None, [], [{}]])
def test_union_never_rescues_malformed_policy(transforms):
    sources, blueprints = fixture_sources()
    blueprint = blueprints[sources[3].id]
    blueprint["requirement"]["variation_policy"]["allowed_transformations"] = transforms
    with pytest.raises(ValueError):
        question_policy(blueprint, "1.3")


def test_prompt_keeps_constraints_above_permissions():
    assert "MỌI invariants, forbidden_changes, constraints" in BLUEPRINT_SYSTEM
    assert "Không bắt buộc áp dụng tất cả" in BLUEPRINT_SYSTEM


def test_old_profile_rejects_union_and_preserves_cached_fingerprint():
    sources, blueprints = fixture_sources()
    blueprint = blueprints[sources[3].id]
    service = GenerationService(SimpleNamespace(model="fixture"))
    with pytest.raises(ToolError):
        service._prepare(sources[3], blueprint, ["values", "context", "wording"])
    item = {"test": "source"}
    expected = fingerprint({
        "source": item, "blueprint": blueprint, "seed": 1,
        "variation_modes": ["values"], "model": "fixture", "prompt_version": "2.0.1",
    })
    assert service._request_fingerprint(item, blueprint, 1, ["values"]) == expected
    assert service._request_fingerprint(item, blueprint, 1, ["values"], mapping_version="1.3") != expected


@pytest.mark.asyncio
@pytest.mark.parametrize("version,system", [("1.2", SYSTEM), ("1.3", BLUEPRINT_SYSTEM)])
async def test_single_repair_and_batch_use_the_frozen_prompt(version, system):
    data = json.loads((Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8"))
    candidate = data["candidates"][0]
    def response(value):
        return SimpleNamespace(text=canonical(value), candidates=[SimpleNamespace(finish_reason="STOP")],
                               model_version="offline", usage_metadata=None)
    gateway = SimpleNamespace(model="fixture", generate_content=AsyncMock(side_effect=[
        response(candidate), response(candidate["solution"]),
        response({"variants": [{"version_index": 1, "candidate": candidate}]}),
    ]))
    service = GenerationService(gateway)
    payload = CandidatePayload.model_validate(candidate)
    await service._request_candidate("fixture", None, None, mapping_version=version)
    await service._request_candidate("fixture", None, payload, mapping_version=version)
    await service._request_versions(data["blueprint"], ["values", "context"], {1: 1100}, None,
                                    mapping_version=version)
    assert len(gateway.generate_content.await_args_list) == 3
    assert all(call.kwargs["config"].system_instruction == system
               for call in gateway.generate_content.await_args_list)


@pytest.mark.asyncio
async def test_targeted_regeneration_uses_union_prompt(handoff):
    handoff.args.update(mapping_version="1.3", variation_modes=question_policy(handoff.args["blueprint"], "1.3")["canonical_dimensions"])
    await handoff.adapter(**handoff.args)
    assert handoff.gateway.generate_content.await_args.kwargs["config"].system_instruction == BLUEPRINT_SYSTEM


@pytest.mark.asyncio
async def test_adapter_union_batch_and_resume_keep_profile(ai_case, handoff):
    case = ai_case
    # This test checks dispatch/persistence, not CAS timing (covered separately).
    case.service.validator = handoff.validator
    source = case.inputs.sources[0]
    modes = question_policy(case.inputs.blueprints[source.id], "1.3")["canonical_dimensions"]
    inputs = case.inputs.model_copy(update={
        "mapping_version": "1.3", "variation_modes": tuple(modes),
        "source_variation_modes": {source.id: tuple(modes)},
    })
    batch = await execute(case, inputs=inputs)
    assert batch.status == "generated"
    assert case.calls[0]["config"].system_instruction == BLUEPRINT_SYSTEM
    assert case.store.count == 1
    resumed = inputs.model_copy(update={"completed": tuple(batch.results)})
    result = await execute(case, inputs=resumed, plan=replace(case.plan, saved=frozenset(case.plan.targets)))
    assert result.status == "generated"
    assert case.store.count == 1
