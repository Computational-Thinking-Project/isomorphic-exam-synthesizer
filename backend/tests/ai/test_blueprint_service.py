import asyncio
import copy
import shutil
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from app.core.config import Settings
from app.services.ai import gateway as gateway_module
from app.services.ai.gateway import GeminiGateway, RequestBudget, RequestContext
from app.services.blueprint.common import ToolError, canonical, load_json
from app.services.blueprint.schema_adapter import generation_payload
from app.services.blueprint.service import BlueprintService, source_fingerprint


def test_backend_resources_are_self_contained_without_repo_docs_or_scripts(tmp_path):
    backend = Path(__file__).resolve().parents[2]
    shutil.copytree(backend / "app", tmp_path / "app", ignore=shutil.ignore_patterns("__pycache__"))
    process = subprocess.run(
        [sys.executable, "-c", (
            "from types import SimpleNamespace; "
            "from app.services.blueprint.service import BlueprintService; "
            "service = BlueprintService(SimpleNamespace(model='offline')); "
            "assert service.config.schema_path.is_file(); "
            "assert service.prompts.system"
        )],
        cwd=tmp_path, capture_output=True, text=True, timeout=20,
    )
    assert process.returncode == 0, process.stderr


@pytest.fixture
def setup_service():
    example = load_json(Path(__file__).resolve().parents[1] / "fixtures/blueprint_math.json")
    response = SimpleNamespace(
        candidates=[SimpleNamespace(finish_reason="STOP")],
        text=canonical(generation_payload(example)),
        model_version="test-model",
        usage_metadata=None,
    )
    gateway = SimpleNamespace(model="test-model", generate_content=AsyncMock(return_value=response))
    item = {
        "source": copy.deepcopy(example["requirement"]["source"]),
        "context": {"subject": "mathematics", "language": "vi"},
    }
    return BlueprintService(gateway), gateway, item


@pytest.mark.asyncio
async def test_source_requires_confirmation_and_matching_fingerprint(setup_service):
    service, gateway, item = setup_service
    ctx = RequestContext(time.monotonic() + 10, RequestBudget(5).reserve)
    for fingerprint, code in [(None, "SOURCE_NOT_CONFIRMED"), ("different", "SOURCE_CHANGED")]:
        with pytest.raises(ToolError) as caught:
            await service.extract_confirmed([item], confirmed_source_hash=fingerprint, context=ctx)
        assert caught.value.code == code
    gateway.generate_content.assert_not_awaited()


@pytest.mark.asyncio
async def test_confirmed_source_is_preserved_and_resources_work_from_other_cwd(
    setup_service, tmp_path, monkeypatch
):
    service, gateway, item = setup_service
    monkeypatch.chdir(tmp_path)
    ctx = RequestContext(time.monotonic() + 10, RequestBudget(5).reserve)
    results, metadata = await service.extract_confirmed(
        [item], confirmed_source_hash=source_fingerprint([item]), context=ctx
    )
    assert results[0]["error"] is None
    assert results[0]["blueprint"]["requirement"]["source"] == item["source"]
    assert results[0]["blueprint"]["constraint"]["source_check"]["methods"] == []
    assert metadata[0]["requests"] == 1
    assert gateway.generate_content.await_args.kwargs["context"] is ctx


@pytest.mark.asyncio
async def test_invalid_item_does_not_block_valid_sibling(setup_service):
    service, gateway, item = setup_service
    items = [item, {"source": {"question_id": "bad"}}]
    ctx = RequestContext(time.monotonic() + 10, RequestBudget(5).reserve)
    results, _ = await service.extract_confirmed(
        items, confirmed_source_hash=source_fingerprint(items), context=ctx
    )
    assert results[0]["error"] is None
    assert results[1]["error"]["code"] == "ITEM_INPUT_INVALID"
    assert gateway.generate_content.await_count == 1


@pytest.mark.asyncio
async def test_source_snapshot_cannot_change_during_request(setup_service):
    service, gateway, item = setup_service
    original = copy.deepcopy(item)
    response = gateway.generate_content.return_value
    started, release = asyncio.Event(), asyncio.Event()

    async def wait(**kwargs):
        started.set()
        await release.wait()
        return response

    gateway.generate_content.side_effect = wait
    ctx = RequestContext(time.monotonic() + 10, RequestBudget(5).reserve)
    task = asyncio.create_task(
        service.extract_confirmed(
            [item], confirmed_source_hash=source_fingerprint([item]), context=ctx
        )
    )
    await started.wait()
    item["source"]["content"][0]["text"] = "changed"
    release.set()
    results, _ = await task
    assert results[0]["blueprint"]["requirement"]["source"] == original["source"]


@pytest.mark.asyncio
async def test_extraction_repair_uses_shared_gateway_and_same_request_budget(setup_service, monkeypatch):
    _, fake_gateway, item = setup_service
    valid = fake_gateway.generate_content.return_value
    malformed = copy.copy(valid)
    malformed.text = "broken JSON"
    sdk = SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(generate_content=AsyncMock(side_effect=[malformed, valid])),
            aclose=AsyncMock(),
        ),
        close=Mock(),
    )
    monkeypatch.setattr(gateway_module.genai, "Client", lambda **kwargs: sdk)
    config = Settings(
        _env_file=None, GEMINI_API_KEY="test-only", GEMINI_API_KEY_1="",
        GEMINI_API_KEY_2="", GEMINI_API_KEY_3="", GEMINI_API_KEY_4="",
    )
    budget = RequestBudget(2)
    ctx = RequestContext(time.monotonic() + 10, budget.reserve)
    async with GeminiGateway(config) as gateway:
        service = BlueprintService(gateway)
        results, metadata = await service.extract_confirmed(
            [item], confirmed_source_hash=source_fingerprint([item]), context=ctx
        )
    assert results[0]["error"] is None
    assert budget.used == metadata[0]["requests"] == 2
    assert sdk.aio.models.generate_content.await_count == 2
    assert "VALIDATION_ERRORS" in sdk.aio.models.generate_content.await_args.kwargs["contents"]


@pytest.mark.asyncio
@pytest.mark.parametrize("all_unavailable", [False, True])
async def test_blueprint_503_failover_uses_budget_beyond_three_logical_attempts(setup_service, monkeypatch, all_unavailable):
    from google.genai import errors
    _, fake_gateway, item = setup_service
    valid = fake_gateway.generate_content.return_value
    clients = []
    def create(**kwargs):
        unavailable = all_unavailable or len(clients) < 3
        sdk = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(
            generate_content=AsyncMock(side_effect=errors.ServerError(503, {}) if unavailable else None,
                                       return_value=valid)), aclose=AsyncMock()), close=Mock())
        clients.append(sdk)
        return sdk
    monkeypatch.setattr(gateway_module.genai, "Client", create)
    config = Settings(_env_file=None, GEMINI_API_KEY="fake0", GEMINI_API_KEY_1="fake1",
                      GEMINI_API_KEY_2="fake2", GEMINI_API_KEY_3="fake3", GEMINI_API_KEY_4="",
                      GEMINI_KEY_COOLDOWN_SECONDS=0.1)
    async with GeminiGateway(config) as gateway:
        service = BlueprintService(gateway)
        assert service.request_budget_per_item == 7
        budget = RequestBudget(service.request_budget_per_item)
        results, metadata = await service.extract_confirmed([item], confirmed_source_hash=source_fingerprint([item]),
            context=RequestContext(time.monotonic() + 10, budget.reserve))
    assert metadata[0]["requests"] == 1  # logical extractor call, not SDK dispatches
    if all_unavailable:
        assert budget.used == 1
        assert [c.aio.models.generate_content.await_count for c in clients] == [5, 4, 4, 4]
        assert results[0]["blueprint"] is None
        assert results[0]["error"]["code"] == "API_SERVICE_UNAVAILABLE"
    else:
        assert budget.used == 1
        assert [c.aio.models.generate_content.await_count for c in clients] == [1, 1, 1, 1]
        assert results[0]["error"] is None
        assert results[0]["blueprint"]["requirement"]["source"] == item["source"]


@pytest.mark.asyncio
async def test_blueprint_recovers_within_same_call_after_two_503_and_cooldown(setup_service, monkeypatch):
    from google.genai import errors

    _, fake_gateway, item = setup_service
    valid = fake_gateway.generate_content.return_value
    sdk = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(
        generate_content=AsyncMock(side_effect=[errors.ServerError(503, {}), errors.ServerError(503, {}), valid])),
        aclose=AsyncMock()), close=Mock())
    monkeypatch.setattr(gateway_module.genai, "Client", lambda **kwargs: sdk)
    now = [time.monotonic()]
    monkeypatch.setattr(gateway_module, "time", SimpleNamespace(monotonic=lambda: now[0]))
    config = Settings(_env_file=None, GEMINI_API_KEY="fake", GEMINI_API_KEY_1="",
                      GEMINI_API_KEY_2="", GEMINI_API_KEY_3="", GEMINI_API_KEY_4="")
    original = copy.deepcopy(item)
    fingerprint = source_fingerprint([item])
    budget = RequestBudget(8)
    async with GeminiGateway(config) as gateway:
        service = BlueprintService(gateway)

        async def extract():
            return await service.extract_confirmed([item], confirmed_source_hash=fingerprint,
                context=RequestContext(now[0] + 10, budget.reserve))

        waits = []

        async def sleep(seconds):
            waits.append(seconds)
            now[0] += seconds

        gateway._sleep = sleep
        results, metadata = await extract()
        assert results[0]["error"] is None
        assert results[0]["blueprint"]["requirement"]["source"] == original["source"]
        assert item == original
        assert budget.used == 1 and sdk.aio.models.generate_content.await_count == 3
        assert metadata[0]["requests"] == 1
        assert len(waits) == 1 and waits[0] == pytest.approx(5.0)


@pytest.mark.asyncio
async def test_blueprint_preserves_service_unavailable_when_cooldown_exceeds_request_timeout(
    setup_service, monkeypatch
):
    _, _, item = setup_service
    monkeypatch.setattr(gateway_module.genai, "Client", lambda **kwargs: SimpleNamespace(
        aio=SimpleNamespace(models=SimpleNamespace(generate_content=AsyncMock()), aclose=AsyncMock()),
        close=Mock(),
    ))
    config = Settings(
        _env_file=None,
        GEMINI_API_KEY="fake",
        GEMINI_API_KEY_1="",
        GEMINI_API_KEY_2="",
        GEMINI_API_KEY_3="",
        GEMINI_API_KEY_4="",
        GEMINI_KEY_COOLDOWN_SECONDS=30,
    )
    async with GeminiGateway(config) as gateway:
        service = BlueprintService(gateway)
        service.config.request_timeout_seconds = 5
        gateway._credentials[0].unavailable_until = time.monotonic() + 30
        budget = RequestBudget(service.request_budget_per_item)
        results, _ = await service.extract_confirmed(
            [item],
            confirmed_source_hash=source_fingerprint([item]),
            context=RequestContext(time.monotonic() + 360, budget.reserve),
        )
    assert results[0]["blueprint"] is None
    assert results[0]["error"]["code"] == "API_SERVICE_UNAVAILABLE"
    assert budget.used == 0


def test_step_dependency_on_a_declared_relation_is_dropped_but_unknown_ids_stay(setup_service):
    from app.services.blueprint.extractor import assemble

    example = load_json(Path(__file__).resolve().parents[1] / "fixtures/blueprint_math.json")
    payload = generation_payload(example)
    model = payload["requirement"]["reasoning_model"]["steps"]
    relation = payload["requirement"]["semantic_model"]["relations"][0]["id"]
    before = list(model[-1]["depends_on"])
    model[-1]["depends_on"] = [*before, relation, "REL_never_declared"]
    result = assemble(payload, example["requirement"]["source"], "bp_test")
    assert result["requirement"]["reasoning_model"]["steps"][-1]["depends_on"] == [*before, "REL_never_declared"]
