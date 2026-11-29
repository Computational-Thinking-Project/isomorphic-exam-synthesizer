"""EXT-02 with and without EXT-04: Bank reuse and the early capacity check on real PostgreSQL.

Uses the opt-in disposable W2 fixture (RUN_TASK207_REAL_DB_TESTS). The EXT-04 schema is its
rehearsal fixture: the file in this checkout once #114 is merged, else the pinned commit of
PR #114 read with ``git show``. Cases that need it are skipped when neither is available.
"""

import json
import os
import subprocess
from uuid import uuid4

import pytest

from tests.migrations.test_generation_mode_pg import interrupt, quota, save
from tests.migrations.test_generation_w2 import OWNER, ROOT, asyncpg, role, rpc
from tests.migrations.test_generation_w2 import db as db  # noqa: F401
from tests.migrations.test_reuse_source_pg import approved_session, session_count
from tests.migrations.test_shuffle_only_confirm_pg import migrate
from tests.migrations.test_w4_config_guards import publish

pytestmark = [pytest.mark.asyncio, pytest.mark.parametrize("db", ["w4"], indirect=True)]
EXT04_PATH = "backend/tests/migrations/fixtures/ext04_exam_bank.sql"
EXT04_COMMIT = "d70e6ff"  # PR #114 head used for this rehearsal


def ext04_sql() -> str:
    override = os.environ.get("EXT04_BANK_SQL")
    path = ROOT / (override or EXT04_PATH)
    if path.is_file():
        return path.read_text(encoding="utf-8")
    try:
        return subprocess.run(
            ["git", "-C", str(ROOT), "show", f"{EXT04_COMMIT}:{EXT04_PATH}"],
            check=True, capture_output=True, encoding="utf-8",
        ).stdout
    except (OSError, subprocess.CalledProcessError):
        pytest.skip("EXT-04 rehearsal SQL is not available in this checkout")


async def load_ext04(db):
    await db.admin.execute(ext04_sql())


async def bank_reuse(db, item_id, source_type, version_id, key, *, mode="shuffle_only", session=None):
    return await rpc(db.owner, "reuse_session_source", session, source_type, version_id, mode, key, item_id)


async def banked_round(db):
    """An approved round, then EXT-04 loaded so its backfill puts the round in the Bank."""
    await migrate(db)
    version_id = await approved_session(db)
    await load_ext04(db)
    item_id = await db.admin.fetchval(
        "SELECT bank_item_id::text FROM exam_bank_rounds WHERE session_id=$1::uuid", db.sid
    )
    return item_id, version_id


async def use_codes(db, item_id, session_id, *, free):
    """Mark version codes as used until only ``free`` of 101..999 remain (FK checks off)."""
    await db.admin.execute("SET session_replication_role = replica")
    await db.admin.execute(
        "INSERT INTO exam_bank_version_codes(version_id,session_id,bank_item_id,public_version_code)"
        " SELECT gen_random_uuid(),$1::uuid,$2::uuid,g::text FROM generate_series(101,999) g"
        " WHERE NOT EXISTS(SELECT 1 FROM exam_bank_version_codes c"
        "   WHERE c.bank_item_id=$2::uuid AND c.public_version_code=g::text)"
        " ORDER BY g DESC OFFSET $3",
        session_id, item_id, free,
    )
    await db.admin.execute("SET session_replication_role = origin")


async def append_target(db):
    """Give the unconfigured session a Bank append target from an earlier round."""
    await load_ext04(db)
    earlier, item_id = str(uuid4()), str(uuid4())
    await db.admin.execute("SET session_replication_role = replica")
    await db.admin.execute(
        "INSERT INTO exam_sessions(id,user_id,title,status,approved_at)"
        " VALUES($1::uuid,$2::uuid,'Earlier','approved',now())", earlier, OWNER,
    )
    await db.admin.execute(
        "INSERT INTO exam_bank_items(id,owner_id,first_session_id,display_name)"
        " VALUES($1::uuid,$2::uuid,$3::uuid,'Bank A')", item_id, OWNER, earlier,
    )
    await db.admin.execute(
        "INSERT INTO exam_bank_rounds(session_id,bank_item_id,owner_id) VALUES($1::uuid,$2::uuid,$3::uuid)",
        earlier, item_id, OWNER,
    )
    await db.admin.execute(
        "INSERT INTO exam_bank_drafts(session_id,owner_id,metadata,source_type,source_bank_item_id,"
        "source_session_id) SELECT $1::uuid,$2::uuid,b.metadata,'original',b.id,$3::uuid"
        " FROM exam_bank_items b WHERE b.id=$4::uuid", db.sid, OWNER, earlier, item_id,
    )
    await db.admin.execute("SET session_replication_role = origin")
    return item_id, earlier


async def status(db):
    return await db.admin.fetchval("SELECT status FROM exam_sessions WHERE id=$1::uuid", db.sid)


# Without EXT-04: the helper is absent, so config and claim are unchanged (the other EXT-02
# suites run the full chain this way); a request naming a Bank item fails closed.
async def test_without_ext04_bank_request_fails_closed_and_session_reuse_works(db):
    await migrate(db)
    version_id = await approved_session(db)
    assert await db.admin.fetchval("SELECT to_regclass('public.exam_bank_items')") is None
    assert await db.admin.fetchval("SELECT to_regprocedure('public._bank_capacity_check(uuid,integer)')") is None
    count = await session_count(db)
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_UNAVAILABLE"):
        await bank_reuse(db, str(uuid4()), "version", version_id, "no-bank")
    assert await session_count(db) == count
    result = await rpc(db.owner, "reuse_session_source", db.sid, "version", version_id, "shuffle_only", "plain")
    assert "bank_item_id" not in result["source"]


@pytest.mark.parametrize("source_type", ["version", "original"])
async def test_bank_item_reuse_links_the_draft_to_the_item(db, source_type):
    item_id, version_id = await banked_round(db)
    requested = version_id if source_type == "version" else None
    result = await bank_reuse(db, item_id, source_type, requested, "bank-1")
    assert result["source"]["bank_item_id"] == item_id
    assert result["source"]["source_session_id"] == db.sid
    draft = await db.admin.fetchrow(
        "SELECT d.owner_id::text, source_type, source_bank_item_id::text, source_session_id::text,"
        " source_version_id::text, save_action, d.metadata::text = b.metadata::text AS same_metadata"
        " FROM exam_bank_drafts d JOIN exam_bank_items b ON b.id=d.source_bank_item_id"
        " WHERE d.session_id=$1::uuid", result["session_id"],
    )
    assert tuple(draft) == (OWNER, source_type, item_id, db.sid, requested, None, True)
    replay = await bank_reuse(db, item_id, source_type, requested, "bank-1")
    assert replay == {**result, "replayed": True}
    with pytest.raises(asyncpg.PostgresError, match="ERR_IDEMPOTENCY_CONFLICT"):
        await bank_reuse(db, item_id, source_type, requested, "bank-1", mode="ai_generation")


async def test_session_addressed_reuse_also_links_a_banked_round(db):
    item_id, version_id = await banked_round(db)
    result = await rpc(db.owner, "reuse_session_source", db.sid, "version", version_id, "shuffle_only", "by-session")
    assert result["source"]["bank_item_id"] == item_id


async def test_foreign_owner_unknown_item_and_foreign_version_are_rejected(db):
    item_id, version_id = await banked_round(db)
    count = await session_count(db)
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_ITEM_NOT_FOUND"):
        await bank_reuse(db, str(uuid4()), "original", None, "unknown-item")
    with pytest.raises(asyncpg.PostgresError, match="Version not found"):
        await bank_reuse(db, item_id, "version", str(uuid4()), "unknown-version")
    with pytest.raises(asyncpg.PostgresError, match="Session not found"):
        await bank_reuse(db, item_id, "version", version_id, "other-session", session=str(uuid4()))
    await role(db.owner, "authenticated", str(uuid4()))
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_ITEM_NOT_FOUND"):
        await bank_reuse(db, item_id, "version", version_id, "foreign")
    assert await session_count(db) == count


async def test_reuse_needs_one_free_code_and_rolls_back_when_full(db):
    item_id, version_id = await banked_round(db)
    await use_codes(db, item_id, db.sid, free=1)
    assert (await bank_reuse(db, item_id, "version", version_id, "last-code"))["replayed"] is False
    await use_codes(db, item_id, db.sid, free=0)
    count = await session_count(db)
    drafts = await db.admin.fetchval("SELECT count(*) FROM exam_bank_drafts")
    receipts = await db.admin.fetchval("SELECT count(*) FROM ext02_reuse_receipts")
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_CAPACITY_EXCEEDED"):
        await bank_reuse(db, item_id, "version", version_id, "full")
    assert await session_count(db) == count
    assert await db.admin.fetchval("SELECT count(*) FROM exam_bank_drafts") == drafts
    assert await db.admin.fetchval("SELECT count(*) FROM ext02_reuse_receipts") == receipts


async def test_save_config_rejects_more_versions_than_the_item_can_take(db):
    await migrate(db)
    snapshot = await publish(db)
    item_id, earlier = await append_target(db)
    await use_codes(db, item_id, earlier, free=2)
    before = await status(db)
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_CAPACITY_EXCEEDED") as error:
        await save(db, snapshot, versions=3)
    assert error.value.sqlstate == "55006"
    assert await status(db) == before
    assert await db.admin.fetchval("SELECT count(*) FROM generation_configs WHERE session_id=$1::uuid", db.sid) == 0
    assert (await save(db, snapshot, versions=2))["status"] == "configured"
    # create_new leaves the full item alone, so any version count is accepted again.
    await db.admin.execute("UPDATE exam_bank_drafts SET save_action='create_new' WHERE session_id=$1::uuid", db.sid)
    assert (await save(db, snapshot, versions=4))["status"] == "configured"


async def test_claim_and_retry_recheck_capacity_before_job_and_quota(db):
    await migrate(db)
    snapshot = await publish(db)
    item_id, earlier = await append_target(db)
    await save(db, snapshot, versions=2, mode="shuffle_only")
    await use_codes(db, item_id, earlier, free=1)  # codes taken after the config was saved
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_CAPACITY_EXCEEDED"):
        await rpc(db.owner, "claim_generation_job", db.sid, False)
    assert await status(db) == "configured" and await quota(db) == 0
    assert await db.admin.fetchval("SELECT count(*) FROM generation_job_snapshots") == 0
    await db.admin.execute("UPDATE exam_bank_drafts SET save_action='create_new' WHERE session_id=$1::uuid", db.sid)
    job = await rpc(db.owner, "claim_generation_job", db.sid, False)
    assert job["status"] == "generating"
    await interrupt(db)
    frozen = json.dumps(await db.admin.fetchval("SELECT to_jsonb(j) FROM generation_job_snapshots j"))
    await db.admin.execute("UPDATE exam_bank_drafts SET save_action=NULL WHERE session_id=$1::uuid", db.sid)
    with pytest.raises(asyncpg.PostgresError, match="ERR_BANK_CAPACITY_EXCEEDED"):
        await rpc(db.owner, "claim_generation_job", db.sid, True)
    assert await status(db) == "partial_generated"
    assert json.dumps(await db.admin.fetchval("SELECT to_jsonb(j) FROM generation_job_snapshots j")) == frozen
