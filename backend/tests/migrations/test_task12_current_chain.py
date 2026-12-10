"""TASK-12 guards on the integrated chain through 040, isolated PostgreSQL only.

The real SQL runs with role/actor settings; this is not JWT/PostgREST evidence.
"""

import asyncio
import json
from uuid import UUID, uuid4

import pytest

from tests.migrations.test_generation_mode_pg import migrate
from tests.migrations.test_generation_w2 import ROOT, asyncpg, role
from tests.migrations.test_generation_w2 import db as db  # noqa: F401

pytestmark = [pytest.mark.asyncio, pytest.mark.parametrize("db", ["w4"], indirect=True)]


async def current_chain(db):
    await migrate(db)
    paths = sorted(p for p in (ROOT / "backend/migrations").glob("*.sql")
                   if "032" <= p.name.split("_", 1)[0] <= "040")
    assert any(p.name.startswith("039_") for p in paths)
    assert any(p.name.startswith("040_") for p in paths)
    for path in paths:
        await db.admin.execute(path.read_text(encoding="utf-8-sig"))


async def test_current_chain_source_and_export_authority_fail_closed(db):
    await current_chain(db)
    sid = UUID(db.sid)
    before = await db.admin.fetchval("SELECT to_jsonb(s)::text FROM exam_sessions s WHERE id=$1", sid)
    for principal in ("anon", "authenticated"):
        assert not await db.admin.fetchval(
            "SELECT has_any_column_privilege($1, 'public.source_questions', 'INSERT,UPDATE')", principal,
        )
        assert not await db.admin.fetchval(
            "SELECT has_table_privilege($1, 'public.source_questions', 'DELETE')", principal,
        )
        assert not await db.admin.fetchval(
            "SELECT has_any_column_privilege($1, 'public.private_export_ledger', 'INSERT,UPDATE')", principal,
        )
        assert not await db.admin.fetchval(
            "SELECT has_table_privilege($1, 'public.private_export_ledger', 'DELETE')", principal,
        )
        assert not await db.admin.fetchval(
            "SELECT has_function_privilege($1, 'public.private_export_ledger_command(uuid,uuid,jsonb,text,uuid,jsonb,text)', 'EXECUTE')",
            principal,
        )
    for operation in ("claim", "checkpoint", "complete", "fail", "restart"):
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await db.owner.fetchval(
                "SELECT private_export_ledger_command($1::uuid,NULL,NULL,$2,NULL,NULL,NULL)", db.sid, operation,
            )
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await db.owner.execute("UPDATE source_questions SET raw_content='MUST NOT APPLY' WHERE session_id=$1", sid)
    preview = json.loads(await db.owner.fetchval("SELECT get_session_source_preview($1::uuid)", db.sid))
    assert {q["id"] for q in preview["source_questions"]} == {q["id"] for q in db.rows}
    other = str(uuid4())
    await role(db.owner, "authenticated", other)
    with pytest.raises(asyncpg.NoDataFoundError, match="ARTIFACT_NOT_FOUND"):
        await db.owner.fetchval("SELECT get_session_source_preview($1::uuid)", db.sid)
    assert await db.owner.fetchval("SELECT count(*) FROM source_questions WHERE session_id=$1", sid) == 0
    assert await db.admin.fetchval("SELECT to_jsonb(s)::text FROM exam_sessions s WHERE id=$1", sid) == before
    assert await db.admin.fetchval("SELECT count(*) FROM private_export_ledger") == 0


async def test_current_chain_concurrent_source_edit_fences_stale_writer_and_rolls_back(db):
    await current_chain(db)
    actor = await db.worker.fetchval("SELECT auth.uid()")
    revision = await db.admin.fetchval("SELECT source_content_revision FROM exam_sessions WHERE id=$1::uuid", db.sid)
    qid = db.rows[0]["id"]
    payload = {"raw_content": "First edit", "options": dict(zip("ABCD", db.rows[0]["options"])),
               "correct_key": db.rows[0]["correct_key"]}
    query = "SELECT update_source_question($1::uuid,$2::uuid,$4::uuid,$3::uuid,$5::jsonb,false)"
    first, second = await asyncpg.connect(db.dsn), await asyncpg.connect(db.dsn)
    waiting = None
    tx = first.transaction()
    try:
        await role(first)
        await role(second)
        await tx.start()
        result = json.loads(await first.fetchval(query, db.sid, actor, revision, qid, json.dumps(payload)))
        waiting = asyncio.create_task(second.fetchval(
            query, db.sid, actor, revision, qid, json.dumps({**payload, "raw_content": "Stale edit"}),
        ))
        async with asyncio.timeout(5):
            while not await db.admin.fetchval(
                "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid=$1 AND NOT granted)", second.get_server_pid(),
            ):
                await asyncio.sleep(0.01)
        await tx.commit()
        with pytest.raises(asyncpg.PostgresError, match="ERR_SOURCE_REVISION_CONFLICT") as stale:
            await waiting
        assert stale.value.sqlstate == "55000"
        after = await db.admin.fetchval("SELECT to_jsonb(q)::text FROM source_questions q WHERE id=$1::uuid", qid)
        assert json.loads(after)["raw_content"] == "First edit"
        assert str(await db.admin.fetchval("SELECT source_content_revision FROM exam_sessions WHERE id=$1::uuid", db.sid)) == result["source_revision"]
        parent_after = await db.admin.fetchval(
            "SELECT to_jsonb(s)::text FROM exam_sessions s WHERE id=$1::uuid", db.sid,
        )
        with pytest.raises(asyncpg.InvalidParameterValueError):
            await second.fetchval(query, db.sid, actor, result["source_revision"], qid,
                                  json.dumps({**payload, "raw_content": ""}))
        assert await db.admin.fetchval("SELECT to_jsonb(q)::text FROM source_questions q WHERE id=$1::uuid", qid) == after
        assert await db.admin.fetchval(
            "SELECT to_jsonb(s)::text FROM exam_sessions s WHERE id=$1::uuid", db.sid,
        ) == parent_after
    finally:
        if waiting is not None and not waiting.done():
            waiting.cancel()
            await asyncio.gather(waiting, return_exceptions=True)
        if first.is_in_transaction():
            await tx.rollback()
        await first.close()
        await second.close()
