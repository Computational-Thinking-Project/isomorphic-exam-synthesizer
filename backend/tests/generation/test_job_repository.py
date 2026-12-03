"""Offline RPC contract checks; live PostgREST/RLS remains a separate gate."""

import json
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from postgrest.exceptions import APIError

from app.models.generation import (
    CandidatePayload,
    GeneratedQuestion,
    QuestionResult,
    ValidationReport,
    render_solution,
)
from app.services.generation.ai_batch_adapter import AIBatchInputs
from app.services.generation.ai_mapping import PreparedAIResult
from app.services.generation.events import GenerationEventBroker
from app.services.generation.job_contracts import (
    ConfirmedSourceFallback,
    GeneratedDraft,
    GenerationJobError,
)
from app.services.generation.job_repository import (
    CloneJobInputs,
    GenerationJobRepository,
    _rpc_error,
)
from app.services.generation.jobs import GenerationJobRunner
from app.services.observability.runtime_registry import RuntimeRegistry


class FakeRPCClient:
    def __init__(self, responses):
        self.responses = responses
        self.calls = []

    def rpc(self, name, params):
        self.calls.append((name, params))
        value = self.responses[name]
        if isinstance(value, list):
            value = value.pop(0)
        if isinstance(value, Exception):
            raise value
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=value))


@pytest.mark.parametrize(
    ("details", "status", "numbers"),
    [
        ('{"question_numbers":[1,3]}', 422, (1, 3)),
        ('{"question_numbers":[3,1]}', 503, ()),
        ('{"question_numbers":[1,1]}', 503, ()),
        ('{"question_numbers":[true]}', 503, ()),
        ('{"question_numbers":[]}', 503, ()),
        ("bad detail", 503, ()),
    ],
)
def test_q01_sql_error_detail_is_validated(details, status, numbers):
    error = _rpc_error(APIError({
        "code": "22023", "message": "ERR_SOURCE_SOLUTION_REQUIRED", "details": details,
    }))
    assert error.status_code == status
    assert error.question_numbers == numbers


def claim_fixture(*, clone=True):
    session, job, snapshot, source, source_revision, blueprint_revision, confirmation = (
        uuid4() for _ in range(7)
    )
    frozen = {
        "source_question_id": str(source),
        "question_no": 1,
        "source_revision_id": str(source_revision),
        "blueprint_revision_id": str(blueprint_revision),
        "source_fingerprint": "a" * 64,
        "blueprint_fingerprint": "b" * 64,
        "confirmed_input": {
            "id": str(source),
            "question_text": "Find x.",
            "options": ["1", "2", "3", "4"],
            "correct_answer": "A",
            "solution": "x=1",
        },
        "canonical_blueprint": {},
    }
    context = {
        "session_id": str(session),
        "confirmation_id": str(confirmation),
        "ready": True,
        "reason": None,
        "confirmed_sources": [frozen],
        "canonical_dimensions": [] if clone else ["values"],
        "public_modes": [] if clone else ["NUMERICAL", "parameter_variation"],
        "n_versions": 2,
        "ordering_preferences": {"shuffle_questions": False, "shuffle_options": False},
        "mapping_version": "1.0",
        "confirmed_source_hash": "c" * 64,
        "base_seed": 100,
    }
    update_source_manifest(context)
    claim = {
        "session_id": str(session),
        "job_id": str(job),
        "snapshot_id": str(snapshot),
        "status": "generating",
        "context": context,
        "gemini_call_count": 7,
        "config": {
            "n_versions": 2,
            "active_variation_modes": list(context["public_modes"]),
            "ordering_preferences": dict(context["ordering_preferences"]),
        },
        "committed_targets": [],
    }
    loaded = {
        "session_id": str(session),
        "snapshot_id": str(snapshot),
        "context": context,
        "completed": [],
        "failures": [],
    }
    return session, job, snapshot, source, claim, loaded


def update_source_manifest(context):
    sources = context["confirmed_sources"]
    context["source_order"] = [row["source_question_id"] for row in sources]
    context["manifest"] = {
        "confirmation_id": context["confirmation_id"],
        "sources": [
            {
                key: row[key]
                for key in ("source_question_id", "question_no", "source_revision_id", "blueprint_revision_id")
            }
            for row in sources
        ],
    }


@pytest.mark.asyncio
async def test_unconfirmed_fallback_write_does_not_replay_or_count_historical_receipt(monkeypatch):
    session, _, snapshot, source, claim, loaded = claim_fixture(clone=False)
    historical = {**loaded, "fallback_receipts": [
        {"snapshot_id": str(snapshot), "source_question_id": str(source), "version_index": 1},
    ]}
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient({
        "load_generation_completed_results": [loaded, historical],
        "persist_generation_result": TimeoutError("Lost write reply"),
    })
    monkeypatch.setattr("app.services.generation.job_repository.get_service_role_client", lambda: worker)
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=False)

    with pytest.raises(GenerationJobError) as exc:
        await repo.save_fallback(plan, ConfirmedSourceFallback(plan.targets[0], "d" * 64, "VALIDATION_FAILED"))

    assert exc.value.code == "ERR_GENERATION_STORAGE_FAILURE"
    assert [name for name, _ in worker.calls] == [
        "load_generation_completed_results", "persist_generation_result", "load_generation_completed_results",
    ]


@pytest.mark.asyncio
async def test_clone_claim_resume_persists_only_missing_frozen_slot(monkeypatch):
    session, job, snapshot, source, claim, loaded = claim_fixture()
    first = claim["context"]["confirmed_sources"][0]
    record = {
        "result_kind": "ORIGINAL_CLONE",
        "snapshot_id": str(snapshot),
        "version_index": 1,
        "source_question_id": str(source),
        "question_no": 1,
        "source_revision_id": first["source_revision_id"],
        "source_fingerprint": first["source_fingerprint"],
        "blueprint_revision_id": first["blueprint_revision_id"],
        "confirmed_source_hash": "c" * 64,
        "seed": 1100,
        "content": "Find x.",
        "options": ["1", "2", "3", "4"],
        "correct_key": "A",
        "solution_md": "x=1",
    }
    loaded["completed"] = [
        {
            "snapshot_id": str(snapshot),
            "version_index": 1,
            "source_question_id": str(source),
            "question_no": 1,
            "result_kind": "ORIGINAL_CLONE",
            "raw_result": record,
        }
    ]
    claim["committed_targets"] = [
        {
            "version_index": 1,
            "source_question_id": str(source),
            "question_no": 1,
            "result_kind": "ORIGINAL_CLONE",
        }
    ]
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient(
        {
            "load_generation_completed_results": loaded,
            "fail_stale_generation_job": {
                "session_id": str(session),
                "stale_job_recovered": False,
            },
            "persist_generation_clone": {
                "success": True,
                "session_id": str(session),
                "snapshot_id": str(snapshot),
                "result_kind": "ORIGINAL_CLONE",
                "version_index": 2,
                "source_question_id": str(source),
            },
            "finish_generation_job": {
                "session_id": str(session),
                "snapshot_id": str(snapshot),
                "status": "generated",
            },
        }
    )
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    events = GenerationEventBroker()
    registry = RuntimeRegistry()
    registry.start()

    def unexpected_ai_batch():
        pytest.fail("Original Clone must not construct an AI batch")

    runner = GenerationJobRunner(None, events, registry, batch=unexpected_ai_batch)
    plan = await runner.claim(repo, session, retry=True)
    assert isinstance(plan.inputs, CloneJobInputs)
    assert plan.saved == {plan.targets[0]}
    outcome = await runner.run(plan, repo)
    assert outcome.status == "generated" and outcome.completed == 2
    assert [name for name, _ in worker.calls].count("persist_generation_clone") == 1
    assert not any(name == "reserve_generation_quota" for name, _ in worker.calls)
    assert worker.calls[-2][1]["p_clone_record"] == {**record, "version_index": 2, "seed": 2100}
    assert owner.calls[0][1] == {"p_session_id": str(session), "p_is_retry": True}


@pytest.mark.asyncio
async def test_quota_and_stale_use_fenced_rpc(monkeypatch):
    session, job, snapshot, _, claim, loaded = claim_fixture()
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient(
        {
            "load_generation_completed_results": loaded,
            "reserve_generation_quota": {
                "session_id": str(session),
                "job_id": str(job),
                "reserved_calls": 1,
                "new_total_calls": 8,
            },
            "fail_stale_generation_job": {
                "session_id": str(session),
                "stale_job_recovered": True,
            },
        }
    )
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=True)
    assert await repo.reserve_gemini_call(plan) == 8
    assert await repo.fail_stale(session, cutoff=datetime.now(timezone.utc)) is True
    assert worker.calls[1][1] == {
        "p_session_id": str(session),
        "p_calls_requested": 1,
        "p_job_token": str(job),
    }


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "outcome,code",
    [("failed", "ERR_GENERATION_INTERRUPTED"), ("partial_generated", "ERR_GENERATION_INCOMPLETE")],
)
async def test_finish_persists_error_code_with_frozen_token(monkeypatch, outcome, code):
    session, job, snapshot, _, claim, loaded = claim_fixture()
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient(
        {
            "load_generation_completed_results": loaded,
            "finish_generation_job_with_error": {
                "session_id": str(session),
                "snapshot_id": str(snapshot),
                "status": outcome,
                "generation_error_code": code,
            },
        }
    )
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=False)
    await repo.finish(plan, outcome, error_code=code)
    assert worker.calls[-1] == (
        "finish_generation_job_with_error",
        {
            "p_session_id": str(session),
            "p_outcome": outcome,
            "p_job_token": str(job),
            "p_error_code": code,
        },
    )


@pytest.mark.asyncio
async def test_finish_rejects_wrong_durable_error_receipt(monkeypatch):
    session, _, snapshot, _, claim, loaded = claim_fixture()
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient(
        {
            "load_generation_completed_results": loaded,
            "finish_generation_job_with_error": {
                "session_id": str(session),
                "snapshot_id": str(snapshot),
                "status": "failed",
                "generation_error_code": "ERR_OTHER",
            },
        }
    )
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=False)
    with pytest.raises(Exception, match="Invalid finish receipt"):
        await repo.finish(plan, "failed", error_code="ERR_GENERATION_INTERRUPTED")


@pytest.mark.asyncio
async def test_claim_rejects_disagreement_between_claim_and_durable_results(monkeypatch):
    session, _, _, _, claim, loaded = claim_fixture()
    claim["committed_targets"] = [
        {
            "version_index": 1,
            "source_question_id": str(uuid4()),
            "question_no": 1,
            "result_kind": "ORIGINAL_CLONE",
        }
    ]
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient({"load_generation_completed_results": loaded})
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    with pytest.raises(Exception, match="Generation snapshot could not be verified"):
        await repo.claim(session, retry=False)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "damage",
    [
        "claim_object", "status", "mode_mismatch", "unknown_alias", "wrong_dimension",
        "duplicate_dimensions", "wrong_order", "wrong_revision", "mapping_version",
        "config_version", "ordering_type", "duplicate_committed", "load_object",
        "load_snapshot", "load_context", "load_slot_bool", "load_result_kind",
        "load_failed_result_as_completed",
    ],
)
async def test_invalid_frozen_claim_returns_storage_error_without_worker_writes(monkeypatch, damage):
    session, _, snapshot, source, claim, loaded = claim_fixture(clone=False)
    context = claim["context"]
    if damage == "claim_object":
        claim = None
    elif damage == "status":
        claim["status"] = "failed"
    elif damage == "mode_mismatch":
        claim["config"]["active_variation_modes"] = []
    elif damage == "unknown_alias":
        context["public_modes"] = claim["config"]["active_variation_modes"] = ["UNKNOWN"]
    elif damage == "wrong_dimension":
        context["canonical_dimensions"] = ["context"]
    elif damage == "duplicate_dimensions":
        context["canonical_dimensions"] = ["values", "values"]
    elif damage == "wrong_order":
        context["source_order"] = [str(uuid4())]
    elif damage == "wrong_revision":
        context["manifest"]["sources"][0]["source_revision_id"] = str(uuid4())
    elif damage == "mapping_version":
        context["mapping_version"] = "2.0"
    elif damage == "config_version":
        context["n_versions"] = 3
    elif damage == "ordering_type":
        context["ordering_preferences"]["shuffle_questions"] = 0
    elif damage == "load_object":
        loaded = None
    elif damage == "load_snapshot":
        loaded["snapshot_id"] = str(uuid4())
    elif damage == "load_context":
        loaded["context"] = {**context, "base_seed": 101}
    else:
        slot = {
            "version_index": 1,
            "source_question_id": str(source),
            "question_no": 1,
            "result_kind": "AI_RESULT",
        }
        claim["committed_targets"] = [slot]
        if damage == "duplicate_committed":
            claim["committed_targets"].append(dict(slot))
        elif damage == "load_slot_bool":
            loaded["completed"] = [{**slot, "snapshot_id": str(snapshot), "version_index": True}]
        elif damage == "load_failed_result_as_completed":
            loaded["completed"] = [{
                **slot,
                "snapshot_id": str(snapshot),
                "request_fingerprint": "d" * 64,
                "raw_result": QuestionResult(
                    version_index=1,
                    source_question_id=str(source),
                    request_fingerprint="d" * 64,
                    error_code="PROVIDER_FAILED",
                    attempts=4,
                ).model_dump(),
            }]
        else:
            loaded["completed"] = [
                {**slot, "snapshot_id": str(snapshot), "result_kind": "ORIGINAL_CLONE"}
            ]

    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient({"load_generation_completed_results": loaded})
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    with pytest.raises(GenerationJobError) as exc:
        await GenerationJobRepository(owner).claim(session, retry=False)

    assert exc.value.status_code == 503
    assert exc.value.code == "ERR_GENERATION_STORAGE_FAILURE"
    assert [name for name, _ in owner.calls] == ["claim_generation_job"]
    assert all(name == "load_generation_completed_results" for name, _ in worker.calls)


@pytest.mark.asyncio
async def test_ai_result_rpc_receives_full_raw_result_and_projection(monkeypatch):
    session, job, snapshot, source, claim, loaded = claim_fixture(clone=False)
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient(
        {
            "load_generation_completed_results": loaded,
            "persist_generation_result": {
                "success": True,
                "session_id": str(session),
                "snapshot_id": str(snapshot),
                "version_index": 1,
                "source_question_id": str(source),
            },
        }
    )
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=False)
    assert isinstance(plan.inputs, AIBatchInputs)
    assert plan.inputs.variation_modes == ("values",)
    fixture = json.loads(
        (Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8")
    )
    payload = CandidatePayload.model_validate(fixture["candidates"][0])
    candidate = GeneratedQuestion(
        **payload.model_dump(),
        variant_id="variant-1",
        source_question_id=str(source),
        blueprint_fingerprint="b" * 64,
        seed=1100,
        solution_md=render_solution(payload.solution),
        has_warning=False,
    )
    raw = QuestionResult(
        version_index=1,
        source_question_id=str(source),
        request_fingerprint="d" * 64,
        candidate=candidate,
        validation=ValidationReport(checks=[]),
        attempts=2,
    )
    draft = GeneratedDraft(
        content=candidate.question_text,
        options=dict(zip("ABCD", candidate.options, strict=True)),
        correct_key=candidate.correct_key,
        solution_md=candidate.solution_md,
        retry_count=1,
    )
    await repo.save_result(plan, PreparedAIResult(plan.targets[0], draft, raw))
    name, args = worker.calls[-1]
    assert name == "persist_generation_result"
    assert args["p_job_token"] == str(job) and args["p_seed"] == 1100
    assert args["p_raw_result"] == raw.model_dump(mode="json")
    assert args["p_options"] == candidate.options
    assert args["p_request_fingerprint"] == "d" * 64


@pytest.mark.asyncio
@pytest.mark.parametrize("n_versions", [1, 2, 3, 4])
@pytest.mark.parametrize("is_success", [True, False])
async def test_ai_result_seed_uses_frozen_source_ordinal_after_resume(
    monkeypatch, n_versions, is_success
):
    session, job, snapshot, first_source, claim, loaded = claim_fixture(clone=False)
    first = claim["context"]["confirmed_sources"][0]
    second_source = uuid4()
    second = deepcopy(first)
    second["source_question_id"] = str(second_source)
    second["question_no"] = 2
    second["source_revision_id"] = str(uuid4())
    second["blueprint_revision_id"] = str(uuid4())
    second["confirmed_input"]["id"] = str(second_source)
    claim["context"]["confirmed_sources"].append(second)
    update_source_manifest(claim["context"])
    claim["config"]["n_versions"] = n_versions
    claim["context"]["n_versions"] = n_versions
    # Migration 015 kept the selected alias and ordered dimensions alphabetically.
    w2_modes = ["NUMERICAL", "context_swap"]
    claim["config"]["active_variation_modes"] = w2_modes
    claim["context"]["public_modes"] = list(w2_modes)
    claim["context"]["canonical_dimensions"] = ["context", "values"]

    fixture = json.loads(
        (Path(__file__).parents[1] / "fixtures/ai_pipeline.json").read_text(encoding="utf-8")
    )
    payload = CandidatePayload.model_validate(fixture["candidates"][0])

    def make_candidate(source_id, seed):
        return GeneratedQuestion(
            **payload.model_dump(),
            variant_id="variant-1",
            source_question_id=str(source_id),
            blueprint_fingerprint="b" * 64,
            seed=seed,
            solution_md=render_solution(payload.solution),
            has_warning=False,
        )

    committed = QuestionResult(
        version_index=1,
        source_question_id=str(first_source),
        request_fingerprint="d" * 64,
        candidate=make_candidate(first_source, 1100),
        validation=ValidationReport(checks=[]),
        attempts=1,
    )
    loaded["completed"] = [
        {
            "snapshot_id": str(snapshot),
            "version_index": 1,
            "source_question_id": str(first_source),
            "question_no": 1,
            "result_kind": "AI_RESULT",
            "request_fingerprint": committed.request_fingerprint,
            "raw_result": committed.model_dump(mode="json"),
        }
    ]
    claim["committed_targets"] = [
        {
            "version_index": 1,
            "source_question_id": str(first_source),
            "question_no": 1,
            "result_kind": "AI_RESULT",
        }
    ]
    owner = FakeRPCClient({"claim_generation_job": claim})
    worker = FakeRPCClient({"load_generation_completed_results": loaded})
    monkeypatch.setattr(
        "app.services.generation.job_repository.get_service_role_client", lambda: worker
    )
    repo = GenerationJobRepository(owner)
    plan = await repo.claim(session, retry=True)
    assert plan.saved == {plan.targets[0]}
    assert isinstance(plan.inputs, AIBatchInputs)
    assert plan.inputs.variation_modes == ("context", "values")
    assert plan.inputs.completed == (committed,)

    for version in range(1, n_versions + 1):
        expected_seed = 100 + version * 1000 + 1
        target = next(
            target
            for target in plan.targets
            if target.source_question_id == second_source and target.version_index == version
        )
        candidate = make_candidate(second_source, expected_seed) if is_success else None
        raw = QuestionResult(
            version_index=version,
            source_question_id=str(second_source),
            request_fingerprint="e" * 64,
            candidate=candidate,
            validation=ValidationReport(checks=[]) if is_success else None,
            attempts=1,
            error_code=None if is_success else "API_TIMEOUT",
        )
        draft = (
            GeneratedDraft(
                content=candidate.question_text,
                options=dict(zip("ABCD", candidate.options, strict=True)),
                correct_key=candidate.correct_key,
                solution_md=candidate.solution_md,
                retry_count=0,
            )
            if candidate is not None
            else None
        )
        worker.responses["persist_generation_result"] = {
            "success": True,
            "session_id": str(session),
            "snapshot_id": str(snapshot),
            "version_index": version,
            "source_question_id": str(second_source),
        }
        await repo.save_result(plan, PreparedAIResult(target, draft, raw))
        name, params = worker.calls[-1]
        assert name == "persist_generation_result"
        assert params["p_seed"] == expected_seed
        assert params["p_version_index"] == version
        assert params["p_source_question_id"] == str(second_source)
        assert params["p_is_success"] is is_success
        assert params["p_raw_result"] == raw.model_dump(mode="json")


@pytest.mark.parametrize("solution", [None, "", " ", "\t\n", "\u00a0\u2003\u3000"])
def test_source_reuse_notice(solution):
    from app.services.generation.job_repository import _require_frozen_solution
    assert _require_frozen_solution({"solution": solution}) == "Không có lời giải cho câu hỏi này."


def test_source_reuse_preserves_real_solution_and_rejects_invalid_type():
    from app.services.generation.job_contracts import IncompleteGenerationSource
    from app.services.generation.job_repository import _require_frozen_solution
    assert _require_frozen_solution({"solution": "  explanation\n"}) == "  explanation\n"
    with pytest.raises(IncompleteGenerationSource):
        _require_frozen_solution({"solution": 1})


@pytest.mark.parametrize("canonical_key", list("ABCD"))
@pytest.mark.parametrize("display_key", list("ABCD"))
def test_source_notice_survives_shuffle_and_export_boundary(canonical_key, display_key):
    from app.services.exporter.bundle_models import DisplayQuestion
    from app.services.generation.job_repository import MISSING_SOURCE_SOLUTION
    from app.services.shuffler.service import sync_solution_text
    text = sync_solution_text(MISSING_SOURCE_SOLUTION, canonical_key, display_key)
    assert text == MISSING_SOURCE_SOLUTION
    fields = dict(id=uuid4(), question_no=1, content="Question",
        options=("one", "two", "three", "four"), correct_key=display_key,
        solution_md=text, status="approved")
    # R09: the placeholder is a missing solution, so export needs verified provenance.
    question = DisplayQuestion.model_validate(
        fields, context={"verified_empty_solution_ids": {fields["id"]}})
    assert question.solution_md == MISSING_SOURCE_SOLUTION
    with pytest.raises(ValueError, match="verified fallback/clone provenance"):
        DisplayQuestion(**fields)
