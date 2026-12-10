import asyncio
import logging
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from app.services.ai.gateway import RequestBudget, RequestContext
from app.services.blueprint.common import ToolError
from app.services.blueprint.producer import ConfirmedArtifactProducer, SourceConfirmation


@pytest.fixture
def production():
    sid, qid, revision, confirmation = (uuid4() for _ in range(4))
    receipt = SourceConfirmation.model_validate({
        'session_id': str(sid), 'actor_id': str(uuid4()), 'confirmation_id': str(confirmation),
        'confirmed_at': '2026-12-09T00:00:00Z', 'status': 'blueprinted',
        'total_questions': 1, 'total_blueprints': 0, 'replayed': False,
        'sources': [{'source_question_id': str(qid), 'source_revision_id': str(revision),
                     'source_fingerprint': 'a' * 64,
                     'confirmed_input': {'id': str(qid), 'question_text': 'Tính 1 + 1?',
                                         'options': ['1', '2', '3', '4'],
                                         'correct_answer': 'B', 'solution': ''}}],
    })
    repository = SimpleNamespace(claim=AsyncMock(return_value=SimpleNamespace(status='claimed')),
                                 fail=AsyncMock(), publish=AsyncMock())
    service = SimpleNamespace(extract_confirmed=AsyncMock())
    return receipt, repository, service, RequestContext(time.monotonic() + 30, RequestBudget(3).reserve)


@pytest.mark.asyncio
@pytest.mark.parametrize('code', ['BLUEPRINT_INVALID', 'API_TIMEOUT', 'API_RATE_LIMIT', 'ITEM_INTERNAL',
                                  'REQUEST_BUDGET_EXHAUSTED', 'API_SERVICE_UNAVAILABLE'])
async def test_extractor_failure_is_preserved_and_logs_only_safe_fields(production, caplog, code):
    receipt, repository, service, context = production
    service.extract_confirmed.return_value = ([{'blueprint': None, 'error': {
        'code': code, 'message': 'secret-message',
        'details': [{'rule': 'required', 'message': 'secret-source'},
                    {'rule': 'secret-rule'}, {'raw': 'secret-response'}],
    }}], [{'requests': 3, 'elapsed_seconds': 1.25, 'raw': 'secret-token'}])
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError) as caught:
        await ConfirmedArtifactProducer(repository, service).produce(receipt, context)
    assert caught.value.code == code
    assert repository.fail.await_args.args[-1] == code
    record = next(r for r in caplog.records if r.msg.startswith('Canonical Blueprint item failed:'))
    assert record.error_code == code
    assert record.session_id == str(receipt.session_id)
    assert record.source_question_id == str(receipt.sources[0].source_question_id)
    assert record.producer_job_id == str(repository.fail.await_args.args[2])
    assert record.request_count == 3
    assert record.elapsed_seconds == 1.25
    assert record.validation_rules == ['required']
    assert 'secret' not in str(record.__dict__)
    assert str(receipt.session_id) in record.getMessage()
    assert code in record.getMessage()
    assert 'request_count' in record.getMessage()
    repository.publish.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize('result', [None, [], [None], [{}], [{'error': 'bad'}],
                                   [{'error': {'code': 'unsafe secret'}}],
                                   [{'error': {'code': 'A' * 81}}]])
async def test_malformed_results_have_safe_fallback(production, result):
    receipt, repository, service, context = production
    service.extract_confirmed.return_value = (result, [])
    with pytest.raises(ToolError) as caught:
        await ConfirmedArtifactProducer(repository, service).produce(receipt, context)
    assert caught.value.code == 'BLUEPRINT_PRODUCTION_FAILED'
    assert repository.fail.await_args.args[-1] == 'BLUEPRINT_PRODUCTION_FAILED'


@pytest.mark.asyncio
async def test_persistence_failure_has_safe_diagnostic_and_preserves_original(production, caplog):
    receipt, repository, service, context = production
    service.extract_confirmed.side_effect = ToolError('SOURCE_CHANGED', 'secret source')
    repository.fail.side_effect = RuntimeError('secret credentials')
    with caplog.at_level(logging.WARNING), pytest.raises(ToolError) as caught:
        await ConfirmedArtifactProducer(repository, service).produce(receipt, context)
    assert caught.value.code == 'SOURCE_CHANGED'
    record = next(r for r in caplog.records if 'persistence unavailable' in r.msg)
    assert record.persistence_exception_type == 'RuntimeError'
    assert 'secret' not in str(record.__dict__)


@pytest.mark.asyncio
async def test_cancellation_remains_cancellation(production):
    receipt, repository, service, context = production
    service.extract_confirmed.side_effect = asyncio.CancelledError()
    with pytest.raises(asyncio.CancelledError):
        await ConfirmedArtifactProducer(repository, service).produce(receipt, context)
    assert repository.fail.await_args.args[-1] == 'PRODUCER_CANCELLED'


@pytest.mark.asyncio
async def test_outer_timeout_has_specific_code(production):
    receipt, repository, service, context = production
    service.extract_confirmed.side_effect = TimeoutError()
    with pytest.raises(TimeoutError):
        await ConfirmedArtifactProducer(repository, service).produce(receipt, context)
    assert repository.fail.await_args.args[-1] == 'ITEM_TIMEOUT'

@pytest.mark.asyncio
async def test_exhausted_request_timeout_is_not_validation_failure():
    from pathlib import Path

    from app.services.blueprint.common import load_json
    from app.services.blueprint.extractor import Extractor
    from app.services.blueprint.service import BlueprintService

    service = BlueprintService(SimpleNamespace(model='offline'))
    service.config.max_requests_per_item = 1
    example = load_json(Path(__file__).resolve().parents[1] / 'fixtures/blueprint_math.json')
    item = {'source': example['requirement']['source'],
            'context': {'subject': 'mathematics', 'language': 'vi'}}
    client = SimpleNamespace(generate=AsyncMock(side_effect=TimeoutError('secret endpoint')))
    extractor = Extractor(service.config, service.schema, service.api_schema,
                          service.contracts, service.prompts, client)
    results, metadata = await extractor.run([item])
    assert results[0]['error']['code'] == 'API_TIMEOUT'
    assert metadata[0]['requests'] == 1
    assert results[0]['blueprint'] is None


@pytest.mark.asyncio
async def test_partial_retry_preserves_ready_blueprint_and_edited_source(production):
    import json
    from copy import deepcopy
    from pathlib import Path

    from app.models.schemas import SourceQuestion
    from app.services.blueprint.adapters import source_to_item
    from app.services.blueprint.artifacts import prepare_source_artifacts
    from app.services.blueprint.common import load_json
    from app.services.blueprint.producer import BlueprintPublication

    receipt, repository, service, context = production
    fixture = load_json(Path(__file__).parents[1] / 'fixtures/ai_pipeline.json')
    source = fixture['source']
    rows = [dict(id=str(uuid4()), session_id=str(receipt.session_id), question_no=n + 1,
                 raw_content=source['question_text'], options=source['options'],
                 correct_key=source['correct_answer'], solution_md=source.get('solution', ''))
            for n in range(2)]
    rows[1]['raw_content'] += ' (edited source)'
    artifacts = prepare_source_artifacts(str(receipt.session_id), rows)
    receipt = SourceConfirmation.model_validate({**receipt.model_dump(mode='json'),
        'sources': artifacts, 'total_questions': 2, 'total_blueprints': 1})
    ready, failed = receipt.sources
    stored_ready_revision = uuid4()
    storage = {ready.source_question_id: stored_ready_revision}
    pending = {failed.source_question_id}
    statuses = {ready.source_question_id: 'ready', failed.source_question_id: 'pending'}
    original = receipt.model_dump()

    async def load(session):
        return SimpleNamespace(ready=not pending, confirmation=receipt.model_copy(deep=True),
            pending_source_question_ids=list(pending), production=deepcopy(statuses))

    async def fail(session, revision, job, code):
        assert revision == failed.source_revision_id and code == 'API_SERVICE_UNAVAILABLE'
        statuses[failed.source_question_id] = 'failed'

    async def publish(session, publication):
        assert publication['source_revision_id'] == str(failed.source_revision_id)
        pending.remove(failed.source_question_id)
        statuses[failed.source_question_id] = 'ready'
        storage[failed.source_question_id] = publication['blueprint_revision_id']
        return BlueprintPublication(session_id=session, source_question_id=failed.source_question_id,
            source_revision_id=failed.source_revision_id,
            blueprint_revision_id=publication['blueprint_revision_id'], replayed=False)

    repository.load = AsyncMock(side_effect=load)
    repository.fail.side_effect = fail
    repository.publish.side_effect = publish
    # Provider recovery itself is tested with the real gateway/service separately.
    # Here exercise producer resume/selection/persistence with an explicit service fixture.
    blueprint = deepcopy(fixture['blueprint'])
    new_source = source_to_item(SourceQuestion.model_validate(failed.confirmed_input))['source']
    old_id = blueprint['requirement']['source']['question_id']
    blueprint = json.loads(json.dumps(blueprint).replace(old_id, new_source['question_id']))
    blueprint['requirement']['source'] = new_source
    service.extract_confirmed.side_effect = [
        ([{'blueprint': None, 'error': {'code': 'API_SERVICE_UNAVAILABLE'}}], []),
        ([{'blueprint': blueprint, 'error': None}], []),
    ]
    producer = ConfirmedArtifactProducer(repository, service)
    with pytest.raises(ToolError) as caught:
        await producer.resume(str(receipt.session_id), context)
    assert caught.value.code == 'API_SERVICE_UNAVAILABLE'
    assert (await repository.load(str(receipt.session_id))).production[failed.source_question_id] == 'failed'
    assert len(await producer.resume(str(receipt.session_id), context)) == 1
    reloaded = ConfirmedArtifactProducer(repository, service)
    assert await reloaded.resume(str(receipt.session_id), context) == []
    assert set(statuses.values()) == {'ready'} and not pending
    assert storage[ready.source_question_id] == stored_ready_revision
    assert receipt.model_dump() == original
    assert service.extract_confirmed.await_count == 2
    for call in service.extract_confirmed.await_args_list:
        assert call.args[0][0]['source']['content'][0]['text'] == rows[1]['raw_content']
    assert all(call.args[1].source_question_id == failed.source_question_id for call in repository.claim.await_args_list)
    repository.publish.assert_awaited_once()
