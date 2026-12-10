"""Durable focus and lease tests using the disposable TASK-207 PostgreSQL fixture."""

import asyncio
import json
import os
import shutil
import statistics
import time
from copy import deepcopy
from dataclasses import replace
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID, uuid4
from zipfile import ZipFile

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from postgrest.exceptions import APIError
from pydantic import SecretStr

from app.api.dependencies import get_current_user, get_user_db
from app.api.routes.generation_jobs import create_generation_job_router
from app.core.config import settings
from app.core.rate_limit import create_limiter, register_rate_limiter
from app.models.generation import QuestionResult, ValidationReport
from app.models.schemas import CurrentUser, SourceQuestion
from app.services.ai.gateway import GatewayError, GeminiGateway
from app.services.blueprint.adapters import source_to_item
from app.services.blueprint.common import canonical
from app.services.exporter.manifest_bundle import build_private_bundle
from app.services.exporter.snapshot_adapter import load_approved_export_snapshot
from app.services.exporter.source_renderer import render_markdown
from app.services.finalize.shuffle_input import prepare_shuffle
from app.services.generation.ai_batch_adapter import AIBatchAdapter
from app.services.generation.ai_mapping import prepare_question_result
from app.services.generation.events import GenerationEventBroker
from app.services.generation.job_contracts import GenerationJobError
from app.services.generation.job_repository import GenerationJobRepository, _rpc_error
from app.services.generation.jobs import GenerationJobRunner
from app.services.generation.service import GenerationService
from app.services.observability.runtime_registry import RuntimeRegistry
from app.services.validator.base import CheckResult
from app.services.validator.pipeline import ValidationTimeoutError
from tests.generation.test_ai_batch_integration import ai_case as ai_case
from tests.migrations.test_export_snapshot_pg import SqlReadClient
from tests.migrations.test_generation_mode_pg import apply_chain, migrate, save
from tests.migrations.test_generation_w2 import asyncpg, persist, result_for
from tests.migrations.test_generation_w2 import db as db
from tests.migrations.test_review_rpcs import candidate as review_candidate
from tests.migrations.test_w4_config_guards import publish

pytestmark = [pytest.mark.asyncio, pytest.mark.parametrize("db", ["w4"], indirect=True)]


class PgJobRepository(GenerationJobRepository):
    def __init__(self, db):
        self.db = db
        self.lock = asyncio.Lock()

    async def _rpc(self, name, params, *, worker=True):
        args = []
        for value in params.values():
            args.append(json.dumps(value) if isinstance(value, (list, dict)) else value)
        if name == "reserve_lazy_generation_call":
            args[-1] = params["p_versions"]
        named = ", ".join(f"{key} => ${index}" for index, key in enumerate(params, 1))
        conn = self.db.worker if worker else self.db.owner
        async with self.lock:
            try:
                result = await conn.fetchval(f"SELECT public.{name}({named})", *args)
            except asyncpg.PostgresError as exc:
                error = APIError({"code": exc.sqlstate, "message": exc.message, "details": exc.detail})
                raise _rpc_error(error) from error
        if isinstance(result, UUID):
            return str(result)
        return json.loads(result) if isinstance(result, str) else result

async def test_focus_revision_and_fenced_worker_claim(db):
    await migrate(db)
    await apply_chain(db, ("033",))
    await save(db, await publish(db), versions=4)
    actor = await db.owner.fetchval("SELECT auth.uid()")
    initial = json.loads(await db.worker.fetchval("SELECT start_lazy_generation($1,$2)", db.sid, actor))
    assert (initial["source_position"], initial["revision"], initial["lease_active"]) == (1, 0, False)
    initial_token = await db.admin.fetchval(
        "SELECT active_job_id FROM exam_sessions WHERE id=$1::uuid", db.sid
    )

    token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    assert token is not None and token != initial_token
    assert await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid) is None
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await db.owner.fetchval("SELECT start_lazy_generation($1,$2)", db.sid, actor)
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await db.owner.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    with pytest.raises(asyncpg.PostgresError, match="Fencing token mismatch"):
        await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, uuid4())

    first = json.loads(
        await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, token)
    )
    assert first == {"source_question_id": db.rows[0]["id"], "version_indices": [1, 2, 3, 4]}

    other_tab = await asyncpg.connect(dsn=db.dsn)
    try:
        await other_tab.execute("SET ROLE authenticated")
        await other_tab.execute(
            "SELECT set_config('request.jwt.claim.sub', $1, false)",
            await db.owner.fetchval("SELECT auth.uid()::text"),
        )
        sql = "SELECT set_generation_focus($1,$2,2,0)"
        results = await asyncio.gather(
            db.owner.fetchval(sql, db.sid, initial["snapshot_id"]),
            other_tab.fetchval(sql, db.sid, initial["snapshot_id"]),
        )
        receipts = [json.loads(result) for result in results]
        assert sorted(item["conflict"] for item in receipts) == [False, True]
        assert all(item["revision"] == 1 and item["source_position"] == 2 for item in receipts)
        await other_tab.execute("SELECT set_config('request.jwt.claim.sub', $1, false)", str(uuid4()))
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await other_tab.fetchval("SELECT get_generation_focus($1)", db.sid)
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await other_tab.fetchval(sql, db.sid, initial["snapshot_id"])
    finally:
        await other_tab.close()

    reserve = "SELECT reserve_lazy_generation_call($1,$2,$3,$4)"
    assert await db.worker.fetchval(reserve, db.sid, token, db.rows[0]["id"], [1, 2, 3, 4]) is None
    assert await db.admin.fetchval(
        "SELECT gemini_call_count FROM exam_sessions WHERE id=$1::uuid", db.sid
    ) == 0
    second = json.loads(
        await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, token)
    )
    assert second == {"source_question_id": db.rows[1]["id"], "version_indices": [1, 2, 3, 4]}
    reservation = json.loads(
        await db.worker.fetchval(reserve, db.sid, token, db.rows[1]["id"], [1, 2, 3, 4])
    )
    assert reservation["new_total_calls"] == 1
    assert await db.admin.fetchval("SELECT count(DISTINCT attempt_id) FROM generation_lazy_attempts") == 1
    assert await db.admin.fetchval("SELECT count(*) FROM generation_lazy_attempts") == 4

    store = PgJobRepository(db)
    job = json.loads(await db.worker.fetchval("SELECT load_lazy_generation($1,$2)", db.sid, token))
    plan = await store.load_lazy_plan(UUID(db.sid), token)
    raw = QuestionResult.model_validate(result_for(db, job, index=1))
    await store.save_result(plan, prepare_question_result(raw, plan))

    # Model process death after one committed result of a four-version request.
    await db.admin.execute("UPDATE generation_focus SET lease_until = now() - interval '1 second'")
    new_token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    assert new_token != token
    with pytest.raises(asyncpg.PostgresError, match="Fencing token"):
        await db.worker.fetchval(reserve, db.sid, token, db.rows[1]["id"], [1, 2, 3, 4])
    with pytest.raises(GenerationJobError) as fenced:
        await store.save_result(plan, prepare_question_result(raw, plan))
    assert fenced.value.code == "ERR_CONFIG_CONFLICT"
    assert await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, new_token) is None
    assert await db.admin.fetchval(
        "SELECT status::text FROM exam_sessions WHERE id=$1::uuid", db.sid
    ) == "generating"
    parked_token = await db.admin.fetchval(
        "SELECT active_job_id FROM exam_sessions WHERE id=$1::uuid", db.sid
    )
    await db.admin.execute(
        "UPDATE exam_sessions SET generation_last_activity_at = now() - interval '30 minutes'"
    )
    page = json.loads(await db.worker.fetchval("SELECT list_stale_generation_jobs()"))
    assert page["items"] == []
    recovery = json.loads(await db.worker.fetchval(
        "SELECT fail_stale_generation_job_if_current($1,$2,720)", db.sid, parked_token
    ))
    assert not recovery["recovered"]
    recovery = json.loads(await db.worker.fetchval(
        "SELECT fail_stale_generation_job($1,720)", db.sid
    ))
    assert not recovery["stale_job_recovered"]
    retry = "SELECT set_generation_focus($1,$2,2,1,true)"
    armed = json.loads(await db.owner.fetchval(retry, db.sid, initial["snapshot_id"]))
    assert armed["revision"] == 2 and not armed["conflict"]
    repeated = json.loads(await db.owner.fetchval(retry, db.sid, initial["snapshot_id"]))
    assert repeated["revision"] == 2 and repeated["conflict"]
    retry_token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    targets = json.loads(await db.worker.fetchval(
        "SELECT next_lazy_generation_source($1,$2)", db.sid, retry_token
    ))
    assert targets == {"source_question_id": db.rows[1]["id"], "version_indices": [2, 3, 4]}


async def test_review_revert_keeps_initial_result_and_finishes_only_after_all_slots(db):
    await migrate(db)
    await apply_chain(db, ("033", "034"))
    await save(db, await publish(db), versions=1)
    actor = await db.owner.fetchval("SELECT auth.uid()")
    await db.worker.fetchval("SELECT start_lazy_generation($1,$2)", db.sid, actor)
    token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    next_source = "SELECT next_lazy_generation_source($1,$2)"
    await db.worker.fetchval(next_source, db.sid, token)
    job = json.loads(await db.worker.fetchval("SELECT load_lazy_generation($1,$2)", db.sid, token))
    job["job_id"] = token

    async def current(source):
        return await db.admin.fetchval(
            "SELECT id FROM version_questions WHERE source_question_id=$1 AND is_current",
            source["id"],
        )

    await persist(db, job, result_for(db, job, index=0))
    first = await current(db.rows[0])
    snap = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    assert snap["session_status"] == "generating" and not snap["read_only"]
    assert snap["progress"]["missing_slots"] == 1
    assert not snap["progress"]["ready"]
    await db.owner.fetchval("SELECT review_accept_question($1,$2,$3)", db.sid, first, uuid4())
    operation = uuid4()
    reserve = json.loads(await db.owner.fetchval(
        "SELECT review_reserve_regeneration($1,$2,$3,$4)", db.sid, first, operation, '["INCORRECT_SOLUTION"]'
    ))
    assert reserve["session_status"] == "generating"
    regenerated = json.loads(await db.worker.fetchval(
        "SELECT review_complete_regeneration($1,$2)", operation, json.dumps(review_candidate())
    ))
    assert regenerated["session_status"] == "generating"
    await db.owner.fetchval(
        "SELECT review_revert_question($1,$2,$3)", db.sid, regenerated["question_id"], uuid4()
    )
    replacement = await current(db.rows[0])
    assert replacement != first
    await db.owner.fetchval("SELECT review_accept_question($1,$2,$3)", db.sid, replacement, uuid4())
    loaded = json.loads(await db.worker.fetchval("SELECT load_lazy_generation($1,$2)", db.sid, token))
    assert loaded["session_status"] == "generating"
    assert [row["source_question_id"] for row in loaded["completed"]] == [db.rows[0]["id"]]

    dispatch = json.loads(await db.worker.fetchval(next_source, db.sid, token))
    assert dispatch["source_question_id"] == db.rows[1]["id"]
    await persist(db, job, result_for(db, job, index=1))
    await db.owner.fetchval(
        "SELECT review_accept_question($1,$2,$3)", db.sid, await current(db.rows[1]), uuid4()
    )
    # If the process dies after its final persist, an idempotent same-focus wake
    # will finish the snapshot without claiming another provider dispatch.
    await db.admin.execute("UPDATE generation_focus SET lease_until = now() - interval '1 second'")
    token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
    assert await db.worker.fetchval(next_source, db.sid, token) is None
    snap = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    assert snap["session_status"] == "reviewed" and snap["progress"]["ready"]
    focus = json.loads(await db.owner.fetchval(
        "SELECT set_generation_focus($1,$2,2,0)", db.sid, loaded["snapshot_id"]
    ))
    assert focus["generation_complete"] and not focus["conflict"]


async def seed_twenty_sources(db):
    original = db.rows[0]

    def blueprint_id(source_id):
        source = SourceQuestion(
            id=source_id,
            question_text=original["raw_content"],
            options=original["options"],
            correct_answer=original["correct_key"],
            solution=original["solution_md"],
        )
        return source_to_item(source)["source"]["question_id"]

    template = json.dumps(db.blueprints[0])
    for question_no in range(3, 21):
        source_id = str(uuid4())
        await db.admin.execute(
            """
            INSERT INTO source_questions(id, session_id, question_no, raw_content, options, correct_key, solution_md)
            VALUES($1,$2,$3,$4,$5,$6,$7)
            """, source_id, db.sid, question_no, original["raw_content"], json.dumps(original["options"]),
            original["correct_key"], original["solution_md"],
        )
        db.rows.append({**original, "id": source_id, "question_no": question_no})
        db.blueprints.append(json.loads(template.replace(blueprint_id(original["id"]), blueprint_id(source_id))))

@pytest.mark.parametrize("versions", [1, 4])
async def test_twenty_source_window_never_sends_beyond_focus_plus_three(db, versions):
    await migrate(db)
    await apply_chain(db, ("033", "034"))
    await seed_twenty_sources(db)
    await save(db, await publish(db), versions=versions)
    uid = await db.owner.fetchval("SELECT auth.uid()")
    focus = json.loads(await db.worker.fetchval("SELECT start_lazy_generation($1,$2)", db.sid, uid))
    assert focus["window_end"] == 4

    async def drain(expected):
        token = await db.worker.fetchval("SELECT acquire_lazy_generation($1)", db.sid)
        for number in expected:
            dispatch = json.loads(
                await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, token)
            )
            assert dispatch["source_question_id"] == db.rows[number - 1]["id"]
            assert dispatch["version_indices"] == list(range(1, versions + 1))
            await db.worker.fetchval(
                "SELECT reserve_lazy_generation_call($1,$2,$3,$4)", db.sid, token,
                dispatch["source_question_id"], dispatch["version_indices"],
            )
        assert await db.worker.fetchval("SELECT next_lazy_generation_source($1,$2)", db.sid, token) is None

    await drain(range(1, 5))
    for position, revision, expected in ((2, 0, [5]), (5, 1, [6, 7, 8]), (19, 2, [19, 20])):
        receipt = json.loads(await db.owner.fetchval(
            "SELECT set_generation_focus($1,$2,$3,$4)", db.sid, focus["snapshot_id"], position, revision,
        ))
        assert receipt["window_end"] == min(20, position + 3)
        await drain(expected)

    assert await db.admin.fetchval("SELECT gemini_call_count FROM exam_sessions WHERE id=$1", db.sid) == 10


@pytest.mark.parametrize("retry_first", [False, True], ids=["first-pass", "retry-first-source"])
async def test_http_generate_starts_review_while_the_runner_is_sending_next_source(
    db, ai_case, monkeypatch, retry_first,
):
    await migrate(db)
    await apply_chain(db, ("032", "033", "034"))
    await save(db, await publish(db), versions=1)
    uid = str(await db.owner.fetchval("SELECT auth.uid()"))

    # HTTP/SQL overlap has deterministic validation; the shared ai_case fixture
    # retains its real validator for dedicated integration coverage.
    reports = [ValidationReport() for _ in range(2)]
    if retry_first:
        reports.insert(0, ValidationReport(checks=[
            CheckResult(check_name="syntax", passed=False, status="failed"),
        ]))
        ai_case.responses.insert(0, deepcopy(ai_case.responses[0]))
    validate = AsyncMock(side_effect=reports)
    monkeypatch.setattr(ai_case.service.validator, "validate", validate)
    second_started = asyncio.Event()
    unblock_second = asyncio.Event()
    previous_send = ai_case.sdk_send.side_effect
    store = PgJobRepository(db)
    original_next = store.next_lazy_targets
    active_source = None
    dispatches = []

    async def next_targets(*args):
        nonlocal active_source
        dispatch = await original_next(*args)
        active_source = dispatch[0] if dispatch else None
        if dispatch:
            dispatches.append(str(active_source))
        return dispatch

    monkeypatch.setattr(store, "next_lazy_targets", next_targets)

    async def transport(**kwargs):
        if str(active_source) == db.rows[1]["id"]:
            # A second SDK call may retry source one. Pause the actual second
            # source only, after proving source one committed in PostgreSQL.
            assert await db.admin.fetchval(
                "SELECT count(*) FROM generation_target_results "
                "WHERE source_question_id=$1::uuid AND is_success", db.rows[0]["id"],
            ) == 1
            second_started.set()
            await unblock_second.wait()
        return await previous_send(**kwargs)

    ai_case.sdk_send.side_effect = transport
    registry = RuntimeRegistry()
    registry.start()
    events = GenerationEventBroker()
    runner = GenerationJobRunner(None, events, registry, batch=ai_case.adapter)
    wake = AsyncMock(wraps=runner.run_lazy)
    monkeypatch.setattr(runner, "run_lazy", wake)
    app = FastAPI()
    limiter = create_limiter()
    register_rate_limiter(app, limiter_instance=limiter)
    monkeypatch.setattr("app.api.routes.generation_jobs.assert_ownership", lambda *args, **kwargs: None)
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=uid, email="lazy-fixture@example.test", access_token="fixture"
    )
    app.dependency_overrides[get_user_db] = lambda: store
    app.include_router(create_generation_job_router(
        lambda _: store, runner=runner, limiter_instance=limiter, enable_lazy=True,
    ))

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture") as client:
        posting = asyncio.create_task(client.post(f"/{db.sid}/generate"))
        try:
            await asyncio.wait_for(second_started.wait(), timeout=15)
            review = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
            assert review["session_status"] == "generating"
            assert review["progress"]["current_slots"] == 1
            assert not review["progress"]["ready"]
            focus = review["generation_focus"]
            moving = await client.put(f"/{db.sid}/generation-focus", json={
                "snapshot_id": focus["snapshot_id"], "source_position": 2, "expected_revision": focus["revision"],
            })
            assert moving.status_code == 200 and moving.json()["lease_active"]
            assert moving.json()["source_position"] == 2
            assert wake.await_count == 1
            candidate = review["versions"][0]["slots"][0]["candidate"]["candidate_id"]
            await db.owner.fetchval("SELECT review_accept_question($1,$2,$3)", db.sid, candidate, uuid4())
            assert review["versions"][0]["slots"][1]["generation_state"] == "generating"
            with pytest.raises(asyncpg.PostgresError, match="ERR_SHUFFLE_NOT_READY"):
                await db.worker.fetchval(
                    "SELECT finalize_persist_shuffle($1,$2)", db.sid, json.dumps({"actor_id": uid})
                )
            with pytest.raises(asyncpg.PostgresError, match="ERR_INVALID_SESSION_STATE"):
                await db.owner.fetchval("SELECT ext04_preview_context($1)", db.sid)
            with pytest.raises(asyncpg.PostgresError, match="ERR_FINALIZE_PREVIEW_STALE"):
                await db.worker.fetchval("SELECT ext04_approve_session($1,$2,$3)", db.sid, uid, "sha256:" + "0" * 64)
            with pytest.raises(asyncpg.PostgresError, match="ERR_INVALID_SESSION_STATE"):
                await db.worker.fetchval("SELECT private_export_ledger_command($1,$2,$3,'read')", db.sid, uid, "{}")
        finally:
            unblock_second.set()
            response = await posting
    assert response.status_code == 202 and response.json()["lazy"] is True
    final = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    assert final["session_status"] == "generated" and final["progress"]["approved_slots"] == 1
    assert final["generation_focus"]["source_position"] == 2
    assert "generation_state" not in final["versions"][0]["slots"][0]
    expected_calls = 3 if retry_first else 2
    assert len(ai_case.calls) == validate.await_count == expected_calls
    assert dispatches == [row["id"] for row in db.rows]
    assert await db.admin.fetchval(
        "SELECT gemini_call_count FROM exam_sessions WHERE id=$1", UUID(db.sid),
    ) == expected_calls

    candidate = final["versions"][0]["slots"][1]["candidate"]["candidate_id"]
    await db.owner.fetchval("SELECT review_accept_question($1,$2,$3)", db.sid, candidate, uuid4())

    async def projected_rows(table, columns):
        rows = await db.owner.fetch(f"SELECT to_jsonb(t) FROM (SELECT {columns} FROM {table}) t")
        return [json.loads(row[0]) for row in rows]

    (config,) = await projected_rows("generation_configs", "id,session_id,n_versions,ordering_preferences")
    versions = await projected_rows("exam_versions", "id,session_id,version_code")
    sources = await projected_rows("source_questions", "id,session_id,question_no")
    questions = await projected_rows(
        "version_questions",
        "id,version_id,source_question_id,content,canonical_question_no,"
        "canonical_options,canonical_correct_key,canonical_solution_md,status,is_current",
    )
    shuffled = prepare_shuffle(db.sid, config, versions, sources, questions)
    await db.worker.fetchval("SELECT finalize_persist_shuffle($1,$2)", db.sid, json.dumps({
        "actor_id": uid,
        "snapshot": {"config": config, "versions": versions, "sources": sources, "questions": questions},
        "versions": [version.model_dump(mode="json") for version in shuffled],
    }))
    preview = json.loads(await db.owner.fetchval("SELECT ext04_preview_context($1)", db.sid))
    receipt = json.loads(await db.worker.fetchval(
        "SELECT ext04_approve_session($1,$2,$3)", db.sid, uid, preview["preview_revision"]
    ))
    assert receipt["status"] == "approved"

    loop = asyncio.get_running_loop()

    def read_export_rows(script):
        query = script[script.index("SELECT"):]
        return asyncio.run_coroutine_threadsafe(db.owner.fetchval(query), loop).result(timeout=10)

    export_db = SqlReadClient(SimpleNamespace(value=read_export_rows), actor=uid)
    export = await asyncio.to_thread(lambda: asyncio.run(load_approved_export_snapshot(export_db, db.sid, uid)))
    (export_version,) = export.versions
    markdown = render_markdown(export, export_version)
    assert len(export_version.questions) == 2
    for question in export_version.questions:
        assert question.content in markdown
        assert question.solution_md in markdown
        assert f"Đáp án {question.correct_key}" in markdown
    if shutil.which("typst"):
        bundle = build_private_bundle(export)
        with ZipFile(BytesIO(bundle.data)) as archive:
            pdfs = [name for name in archive.namelist() if name.endswith(".pdf")]
            assert len(pdfs) == 1 and archive.read(pdfs[0]).startswith(b"%PDF-")


@pytest.mark.parametrize("error_type,expected_code", [
    (TimeoutError, "JOB_DEADLINE"),
    (ValidationTimeoutError, "VALIDATION_TIMEOUT"),
])
async def test_validator_timeout_needs_explicit_retry_without_fabricating_a_candidate(
    db, ai_case, monkeypatch, error_type, expected_code,
):
    await migrate(db)
    await apply_chain(db, ("032", "033", "034"))
    await save(db, await publish(db), versions=1)
    uid = await db.owner.fetchval("SELECT auth.uid()")
    focus = json.loads(await db.worker.fetchval("SELECT start_lazy_generation($1,$2)", db.sid, uid))
    validate = AsyncMock(side_effect=[error_type("Synthetic validation timeout"), ValidationReport(), ValidationReport()])
    monkeypatch.setattr(ai_case.service.validator, "validate", validate)
    # Two initial calls plus one explicit retry. The SDK transport stays offline.
    ai_case.responses.append(deepcopy(ai_case.responses[0]))
    registry = RuntimeRegistry()
    registry.start()
    runner = GenerationJobRunner(None, GenerationEventBroker(), registry, batch=ai_case.adapter)
    store = PgJobRepository(db)
    sid = UUID(db.sid)

    await runner.run_lazy(sid, store)
    snapshot = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    assert snapshot["session_status"] == "generating"
    assert snapshot["progress"]["current_slots"] == 1
    assert snapshot["progress"]["approved_slots"] == 0 and not snapshot["progress"]["ready"]
    slots = snapshot["versions"][0]["slots"]
    assert slots[0]["generation_state"] == "failed" and slots[0].get("candidate") is None
    assert slots[1]["candidate"] is not None
    result = await db.admin.fetchrow(
        "SELECT is_success,error_code,attempts FROM generation_target_results "
        "WHERE source_question_id=$1::uuid", db.rows[0]["id"],
    )
    assert dict(result) == {"is_success": False, "error_code": expected_code, "attempts": 1}
    assert await db.admin.fetchval(
        "SELECT count(*) FROM version_questions WHERE source_question_id=$1::uuid", db.rows[0]["id"],
    ) == 0
    assert await db.admin.fetchval("SELECT count(*) FROM version_questions") == 1
    assert await db.admin.fetchval("SELECT lease_until FROM generation_focus") is None
    assert await db.admin.fetchval(
        "SELECT blocked FROM generation_lazy_attempts WHERE source_question_id=$1::uuid", db.rows[0]["id"],
    ) is True
    assert len(ai_case.calls) == validate.await_count == 2
    assert await db.admin.fetchval("SELECT gemini_call_count FROM exam_sessions WHERE id=$1", sid) == 2

    # Merely waking the worker must not spend quota or retry an uncertain slot.
    await runner.run_lazy(sid, store)
    assert len(ai_case.calls) == validate.await_count == 2
    assert await db.admin.fetchval("SELECT gemini_call_count FROM exam_sessions WHERE id=$1", sid) == 2
    retry = json.loads(await db.owner.fetchval(
        "SELECT set_generation_focus($1,$2,1,$3,true)", db.sid, focus["snapshot_id"], focus["revision"],
    ))
    assert not retry["conflict"] and retry["revision"] == focus["revision"] + 1
    assert await db.admin.fetchval("SELECT count(*) FROM version_questions") == 1
    await runner.run_lazy(sid, store)
    final = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    assert final["session_status"] == "generated"
    assert final["progress"]["current_slots"] == 2 and final["progress"]["approved_slots"] == 0
    assert await db.admin.fetchval("SELECT count(*) FROM version_questions") == 2
    assert await db.admin.fetchval("SELECT count(*) FROM generation_target_results WHERE is_success") == 2
    assert await db.admin.fetchval("SELECT lease_until FROM generation_focus") is None
    assert await db.admin.fetchval("SELECT active_job_id FROM exam_sessions WHERE id=$1", sid) is None
    assert len(ai_case.calls) == validate.await_count == 3
    assert await db.admin.fetchval("SELECT gemini_call_count FROM exam_sessions WHERE id=$1", sid) == 3


async def run_generation_benchmark(db, adapter, lazy, stop_at):
    await migrate(db)
    await apply_chain(db, ("033", "034"))
    await seed_twenty_sources(db)
    await save(db, await publish(db), versions=1)
    session_id = UUID(db.sid)
    store = PgJobRepository(db)
    uid = str(await db.owner.fetchval("SELECT auth.uid()"))
    registry = RuntimeRegistry()
    registry.start()
    runner = GenerationJobRunner(None, GenerationEventBroker(), registry, batch=adapter)
    workers = []

    async def wait_for_candidate(position):
        async with asyncio.timeout(240):
            while True:
                try:
                    snapshot = json.loads(await db.owner.fetchval(
                        "SELECT get_review_current_snapshot($1)", session_id,
                    ))
                except asyncpg.PostgresError as exc:
                    if "REVIEW_NOT_READY" not in str(exc):
                        raise
                else:
                    slot = snapshot["versions"][0]["slots"][position - 1]
                    candidate = slot["candidate"]
                    if candidate:
                        return candidate
                    if slot.get("generation_state") == "failed":
                        raise AssertionError(f"Benchmark source {position} needs an explicit retry.")
                state = await db.owner.fetchval("SELECT status::text FROM exam_sessions WHERE id=$1", session_id)
                if state in ("failed", "partial_generated"):
                    codes = await db.admin.fetch(
                        "SELECT DISTINCT error_code FROM generation_target_results WHERE NOT is_success"
                    )
                    raise AssertionError(f"Benchmark session {state}: {[row[0] for row in codes]}")
                await asyncio.sleep(0.025)

    started = time.perf_counter()
    if lazy:
        assert await store.start_lazy(session_id, uid)
        focus = json.loads(await db.owner.fetchval("SELECT get_generation_focus($1)", session_id))
        workers.append(asyncio.create_task(runner.run_lazy(session_id, store)))
    else:
        plan = await runner.claim(store, session_id)
        workers.append(asyncio.create_task(runner.run(plan, store)))
    switch_wait = []
    try:
        for position in range(1, stop_at + 1):
            switching = time.perf_counter()
            if lazy and position > 1:
                focus = await store.set_focus(
                    session_id, UUID(focus["snapshot_id"]), position, focus["revision"], retry=False,
                )
                assert not focus["conflict"]
                if not focus.get("generation_complete") and not focus["lease_active"]:
                    workers.append(asyncio.create_task(runner.run_lazy(session_id, store)))
            candidate = await wait_for_candidate(position)
            if position == 1:
                ttfr_ms = (time.perf_counter() - started) * 1000
            else:
                switch_wait.append((time.perf_counter() - switching) * 1000)
            await db.owner.fetchval(
                "SELECT review_accept_question($1,$2,$3)", session_id, candidate["candidate_id"], uuid4(),
            )
            await asyncio.sleep(0.06)  # Same navigation cadence in both runs.
        await asyncio.gather(*workers)
    finally:
        await runner.shutdown()

    quota = await db.admin.fetchval("SELECT gemini_call_count FROM exam_sessions WHERE id=$1", session_id)
    failures = await db.admin.fetchval(
        "SELECT count(*) FROM generation_target_results WHERE session_id=$1 AND (NOT is_success OR error_code IS NOT NULL)",
        session_id,
    )
    return {
        "mode": "lookahead" if lazy else "full-batch",
        "stop_at": stop_at,
        "ttfr_ms": round(ttfr_ms),
        "mean_navigation_wait_ms": round(statistics.mean(switch_wait), 1),
        "elapsed_ms": round((time.perf_counter() - started) * 1000),
        "ai_calls": quota,
        "failed_or_fallback_slots": failures,
    }


@pytest.mark.skipif(os.getenv("RUN_LAZY_MOCK_BENCHMARK") != "1", reason="opt-in mock benchmark")
@pytest.mark.parametrize("lazy", [False, True], ids=["full-batch", "lookahead"])
@pytest.mark.parametrize("stop_at", [5, 20], ids=["stop-at-five", "finish"])
async def test_mock_generation_benchmark(db, ai_case, lazy, stop_at):
    requests = []

    async def transport(**kwargs):
        requests.append(kwargs["contents"])
        await asyncio.sleep(0.05)
        return SimpleNamespace(
            text=canonical(ai_case.data["candidates"][0]),
            candidates=[SimpleNamespace(finish_reason="STOP")],
            model_version="offline-transport",
            usage_metadata=None,
        )

    ai_case.sdk_send.side_effect = transport
    ai_case.service.validator.validate = AsyncMock(return_value=ValidationReport(checks=[]))
    metrics = await run_generation_benchmark(db, ai_case.adapter, lazy, stop_at)
    assert metrics["ai_calls"] == len(requests) == (8 if lazy and stop_at == 5 else 20)
    assert metrics["failed_or_fallback_slots"] == 0
    duplicates = len(requests) - len(set(requests))
    assert duplicates == 0
    print(json.dumps({**metrics, "duplicates": duplicates}))


@pytest.mark.skipif(os.getenv("RUN_LAZY_REAL_BENCHMARK") != "1", reason="opt-in real Gemini benchmark")
@pytest.mark.parametrize(("lazy", "stop_at"), [(False, 20), (True, 5), (True, 20)])
async def test_real_generation_benchmark(db, lazy, stop_at, monkeypatch):
    # Shared synthetic fixture only. Keep credentials and prompt contents out of logs.
    keys = settings.get_gemini_api_keys()
    index = int(os.getenv("LAZY_BENCHMARK_KEY_INDEX", "1")) - 1
    assert 0 <= index < len(keys), "Select a configured Gemini credential by its one-based index."
    config = settings.model_copy(update={
        "GEMINI_API_KEY": SecretStr(keys[index]),
        **{f"GEMINI_API_KEY_{i}": SecretStr("") for i in range(1, 4)},
    })
    gateway = GeminiGateway(config)
    send = gateway.generate_content
    requests = []
    max_calls = 24 if stop_at == 20 else 12

    async def tracked(*, contents, config, context):
        if len(requests) >= max_calls:
            raise GatewayError("BENCHMARK_BUDGET")

        async def reserve():
            await context.reserve_request()
            requests.append(hash(contents))

        return await send(contents=contents, config=config, context=replace(context, reserve_request=reserve))

    monkeypatch.setattr(gateway, "generate_content", tracked)
    try:
        metrics = await run_generation_benchmark(db, AIBatchAdapter(GenerationService(gateway)), lazy, stop_at)
    finally:
        await gateway.aclose()
    assert metrics["ai_calls"] == len(requests) <= max_calls
    print(json.dumps({**metrics, "repeated_prompts_including_retries": len(requests) - len(set(requests))}))
