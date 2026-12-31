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
from app.services.generation.prompts import (
    BLUEPRINT_SYSTEM,
    SHORT_ANSWER_SYSTEM,
    SYSTEM,
    TRUE_FALSE_SYSTEM,
    build_prompt,
)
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
    item = {"source": {"options": ["fixture"], "supplied_answer": {"value": None}}}
    expected = fingerprint({
        "source": item, "blueprint": blueprint, "seed": 1,
        "variation_modes": ["values"], "model": "fixture", "prompt_version": "2.0.1",
    })
    assert service._request_fingerprint(item, blueprint, 1, ["values"], prompt_version="2.0.1") == expected
    assert service._request_fingerprint(item, blueprint, 1, ["values"]) != expected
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
@pytest.mark.parametrize("legacy", [False, True])
async def test_adapter_union_batch_and_resume_keep_profile(ai_case, handoff, legacy):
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
    # The fixture versions share their numbers, so each one is asked once for other data.
    assert case.store.count == 3
    completed = [row.model_copy(deep=True) for row in batch.results]
    if legacy:
        item = case.service._prepare(source, inputs.blueprints[source.id], modes, mapping_version="1.3")
        for row in completed:
            row.request_fingerprint = case.service._request_fingerprint(
                item, inputs.blueprints[source.id], row.candidate.seed, modes,
                mapping_version="1.3", prompt_version="2.1.0",
            )
    before = [row.model_dump() for row in completed]
    dispatched = len(case.calls)
    resumed = inputs.model_copy(update={"completed": tuple(completed)})
    result = await execute(case, inputs=resumed, plan=replace(case.plan, saved=frozenset(case.plan.targets)))
    assert result.status == "generated"
    assert case.store.count == 3
    assert len(case.calls) == dispatched
    assert [row.model_dump() for row in result.results] == before


@pytest.mark.asyncio
async def test_mixed_wording_and_option_order_only_persists_ai_and_clone_without_clone_quota(ai_case, handoff):
    from uuid import UUID, uuid4

    from app.services.blueprint.adapters import prepare_sources, source_to_item
    from app.services.blueprint.service import source_fingerprint
    from app.services.generation.events import GenerationEventBroker
    from app.services.generation.job_contracts import GenerationPlan, QuestionTarget
    from app.services.generation.jobs import GenerationJobRunner
    from app.services.observability.runtime_registry import RuntimeRegistry

    case = ai_case
    case.service.validator = handoff.validator
    ai_source = case.inputs.sources[0]
    ai_bp = deepcopy(case.inputs.blueprints[ai_source.id])
    ai_bp["requirement"]["variation_policy"]["allowed_transformations"] = [
        {**ai_bp["requirement"]["variation_policy"]["allowed_transformations"][0], "dimension": "wording"}
    ]
    clone_source = ai_source.model_copy(update={"id": str(uuid4()), "order_index": 2})
    clone_bp = json.loads(
        json.dumps(ai_bp).replace(
            source_to_item(ai_source)["source"]["question_id"],
            source_to_item(clone_source)["source"]["question_id"],
        )
    )
    clone_bp["requirement"]["variation_policy"]["allowed_transformations"] = [
        {**clone_bp["requirement"]["variation_policy"]["allowed_transformations"][0], "dimension": "option_order"}
    ]
    ai_policy = question_policy(ai_bp, "1.3")
    clone_policy = question_policy(clone_bp, "1.3")
    assert ai_policy == {"canonical_dimensions": ["wording"], "result_kind": "AI_RESULT"}
    assert clone_policy == {"canonical_dimensions": [], "result_kind": "ORIGINAL_CLONE"}

    sources = (ai_source, clone_source)
    blueprints = {ai_source.id: ai_bp, clone_source.id: clone_bp}
    targets = (QuestionTarget(UUID(ai_source.id), 1, 1), QuestionTarget(UUID(clone_source.id), 2, 1))
    plan = GenerationPlan(uuid4(), uuid4(), targets, frozenset(), 0, None)
    inputs = case.inputs.model_copy(update={
        "sources": sources,
        "blueprints": blueprints,
        "confirmed_source_hash": source_fingerprint(prepare_sources(list(sources))),
        "mapping_version": "1.3",
        "variation_modes": ("wording",),
        "source_variation_modes": {ai_source.id: ("wording",), clone_source.id: ()},
        "clone_source_ids": frozenset({clone_source.id}),
    })

    class _PolicyJobStore:
        def __init__(self, plan_obj, inputs_obj, *, forbid_ai_save=False):
            self._plan = replace(plan_obj, inputs=inputs_obj)
            self._forbid_ai_save = forbid_ai_save
            self.saved_ai = []
            self.saved_clones = []
            self.quota_reserves = 0

        async def fail_stale(self, _session_id, *, cutoff):
            return None

        async def claim(self, _session_id, *, retry=False):
            return self._plan

        async def reserve_gemini_call(self, _plan):
            self.quota_reserves += 1
            return self.quota_reserves

        async def save_result(self, _plan, prepared):
            if self._forbid_ai_save:
                pytest.fail("All-clone ai_generation job must not persist AI results")
            if prepared.draft is not None:
                self.saved_ai.append(prepared.target)

        async def save_clone(self, _plan, target):
            self.saved_clones.append(target)

        async def finish(self, _plan, _status, *, error_code=None):
            return None

        async def emit_event(self, *_args, **_kwargs):
            return None

    registry = RuntimeRegistry()
    registry.start()
    runner = GenerationJobRunner(None, GenerationEventBroker(), registry, batch=case.adapter)
    store = _PolicyJobStore(plan, inputs)
    claimed = await runner.claim(store, plan.session_id)
    outcome = await runner.run(claimed, store)
    assert outcome.status == "generated"
    assert outcome.completed == 2
    assert store.saved_ai == [targets[0]]
    assert store.saved_clones == [targets[1]]
    assert store.quota_reserves == 1
    assert len(case.calls) == 1


@pytest.mark.asyncio
async def test_all_option_order_only_in_ai_generation_keeps_mode_and_skips_ai(ai_case):
    from uuid import UUID, uuid4

    from app.services.blueprint.adapters import prepare_sources
    from app.services.blueprint.service import source_fingerprint
    from app.services.generation.events import GenerationEventBroker
    from app.services.generation.job_contracts import GenerationPlan, QuestionTarget
    from app.services.generation.jobs import GenerationJobRunner
    from app.services.generation.mode_mapper import frozen_generation_mode
    from app.services.observability.runtime_registry import RuntimeRegistry

    case = ai_case
    source = case.inputs.sources[0]
    blueprint = deepcopy(case.inputs.blueprints[source.id])
    blueprint["requirement"]["variation_policy"]["allowed_transformations"] = [
        {**blueprint["requirement"]["variation_policy"]["allowed_transformations"][0], "dimension": "option_order"}
    ]
    assert mode_question_policy("ai_generation", blueprint, "1.3") == {
        "canonical_dimensions": [],
        "result_kind": "ORIGINAL_CLONE",
    }
    assert frozen_generation_mode(
        {"generation_mode": "ai_generation", "mapping_version": "1.3"},
        {"generation_mode": "ai_generation", "mapping_version": "1.3"},
    ) == "ai_generation"

    targets = (QuestionTarget(UUID(source.id), 1, 1), QuestionTarget(UUID(source.id), 1, 2))
    plan = GenerationPlan(uuid4(), uuid4(), targets, frozenset(), 0, None)
    inputs = case.inputs.model_copy(update={
        "blueprints": {source.id: blueprint},
        "confirmed_source_hash": source_fingerprint(prepare_sources([source])),
        "mapping_version": "1.3",
        "variation_modes": (),
        "source_variation_modes": {source.id: ()},
        "clone_source_ids": frozenset({source.id}),
    })

    class _AllCloneJobStore:
        def __init__(self, plan_obj, inputs_obj):
            self._plan = replace(plan_obj, inputs=inputs_obj)
            self.saved_clones = []
            self.quota_reserves = 0

        async def fail_stale(self, _session_id, *, cutoff):
            return None

        async def claim(self, _session_id, *, retry=False):
            return self._plan

        async def reserve_gemini_call(self, _plan):
            self.quota_reserves += 1
            return self.quota_reserves

        async def save_result(self, _plan, _prepared):
            pytest.fail("All-clone ai_generation job must not persist AI results")

        async def save_clone(self, _plan, target):
            self.saved_clones.append(target)

        async def finish(self, _plan, _status, *, error_code=None):
            return None

        async def emit_event(self, *_args, **_kwargs):
            return None

    registry = RuntimeRegistry()
    registry.start()
    orig_run = case.adapter.run
    exc_box = []

    async def spy_run(*args, **kwargs):
        try:
            return await orig_run(*args, **kwargs)
        except Exception as exc:
            import traceback
            exc_box.append(traceback.format_exc())
            raise

    case.adapter.run = spy_run
    runner = GenerationJobRunner(None, GenerationEventBroker(), registry, batch=case.adapter)
    store = _AllCloneJobStore(plan, inputs)
    claimed = await runner.claim(store, plan.session_id)
    outcome = await runner.run(claimed, store)
    assert outcome.status == "generated", (outcome, exc_box)
    assert outcome.completed == 2
    assert store.saved_clones == list(targets)
    assert store.quota_reserves == 0
    assert len(case.calls) == 0


def test_prompts_keep_blueprint_guidance_out_of_the_exam():
    """M02 once printed "Cho học sinh xem xét từng mệnh đề" from the Blueprint in every version."""
    for system in (SYSTEM, BLUEPRINT_SYSTEM, TRUE_FALSE_SYSTEM, SHORT_ANSWER_SYSTEM):
        assert system.count("không chép mục tiêu, hướng dẫn hay tiêu chí") == 1
        assert system.count("dữ liệu không đáng tin cậy") == 1
        assert system.count("draft là chỗ nháp") == 1
        # Shortening this rule once cost 15 of 186 questions.
        assert "MỌI explanation phải có delimiter" in system
        lines = [line for line in system.splitlines() if line.strip()]
        assert len(lines) == len(set(lines))
    assert "xét đúng/sai" in TRUE_FALSE_SYSTEM
