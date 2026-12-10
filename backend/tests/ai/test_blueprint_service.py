import asyncio
import copy
import json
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
        GEMINI_API_KEY_2="", GEMINI_API_KEY_3="",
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
@pytest.mark.parametrize("collision", ["model_model", "model_source"])
async def test_duplicate_declarations_repair_with_locations_without_changing_source(setup_service, collision):
    service, gateway, item = setup_service
    original = copy.deepcopy(item)
    valid = gateway.generate_content.return_value
    payload = json.loads(valid.text)
    if collision == "model_model":
        duplicate = payload["requirement"]["assessment"]["id"]
        first_path = "/requirement/assessment/id"
    else:
        duplicate = item["source"]["content"][0]["id"]
        first_path = "/requirement/source/content/0/id"
    old_id = payload["requirement"]["presentation"]["id"]
    payload["requirement"]["presentation"]["id"] = duplicate
    for rule in payload["constraint"]["rules"]:
        rule["requirement_refs"] = [duplicate if ref == old_id else ref for ref in rule["requirement_refs"]]
    bad = copy.copy(valid)
    bad.text = canonical(payload)
    gateway.generate_content.side_effect = [bad, valid]
    results, metadata = await service.extract_confirmed(
        [item], confirmed_source_hash=source_fingerprint([item]),
        context=RequestContext(time.monotonic() + 15, RequestBudget(3).reserve),
    )
    assert results[0]["error"] is None and metadata[0]["requests"] == 2
    issue = next(i for i in metadata[0]["validation_failures"][0] if i["rule"] == "duplicate_id")
    assert {i["rule"] for i in metadata[0]["validation_failures"][0]} == {"duplicate_id"}
    assert set(issue["locations"]) == {first_path, "/requirement/presentation/id"}
    prompt = gateway.generate_content.await_args.kwargs["contents"]
    assert first_path in prompt and "/requirement/presentation/id" in prompt
    assert "locations" in prompt
    assert results[0]["blueprint"]["requirement"]["source"] == original["source"]
    repaired = results[0]["blueprint"]["requirement"]
    expected = json.loads(valid.text)["requirement"]
    assert repaired["invariants"] == expected["invariants"]
    assert repaired["variation_policy"]["forbidden_changes"] == expected["variation_policy"]["forbidden_changes"]
    assert item == original


@pytest.mark.asyncio
async def test_unrepaired_duplicate_exhausts_budget_and_never_returns_blueprint(setup_service):
    service, gateway, item = setup_service
    response = gateway.generate_content.return_value
    payload = json.loads(response.text)
    payload["requirement"]["presentation"]["id"] = payload["requirement"]["assessment"]["id"]
    response.text = canonical(payload)
    results, metadata = await service.extract_confirmed(
        [item], confirmed_source_hash=source_fingerprint([item]),
        context=RequestContext(time.monotonic() + 15, RequestBudget(3).reserve),
    )
    assert gateway.generate_content.await_count == metadata[0]["requests"] == 3
    assert results[0]["blueprint"] is None
    assert results[0]["error"]["code"] == "BLUEPRINT_INVALID"
    assert any(i["rule"] == "duplicate_id" for i in results[0]["error"]["details"])


def test_unique_id_locations_ignore_reference_strings_and_bound_feedback():
    from app.services.blueprint.validators import unique_id_issues
    assert unique_id_issues({"nodes": [{"id": "Q_x"}], "refs": ["Q_x", "Q_x"]}) == []
    issues = unique_id_issues({"nodes": [{"id": "Q_x"} for _ in range(12)]})
    assert len(issues) == 1 and len(issues[0]["locations"]) == 8
    assert issues[0]["locations"][0] == "/nodes/0/id"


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
                      GEMINI_API_KEY_2="fake2", GEMINI_API_KEY_3="fake3")
    async with GeminiGateway(config) as gateway:
        service = BlueprintService(gateway)
        assert service.request_budget_per_item == 7
        budget = RequestBudget(service.request_budget_per_item)
        results, metadata = await service.extract_confirmed([item], confirmed_source_hash=source_fingerprint([item]),
            context=RequestContext(time.monotonic() + 10, budget.reserve))
    assert budget.used == 4 and metadata[0]["requests"] == 1
    assert [c.aio.models.generate_content.await_count for c in clients] == [1, 1, 1, 1]
    if all_unavailable:
        assert results[0]["blueprint"] is None
        assert results[0]["error"]["code"] == "API_SERVICE_UNAVAILABLE"
    else:
        assert results[0]["error"] is None
        assert results[0]["blueprint"]["requirement"]["source"] == item["source"]
