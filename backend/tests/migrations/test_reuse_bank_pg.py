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


async def test_full_item_still_creates_the_reuse_draft(db):
    """Q05 decision 2: a full item never blocks the draft, so the teacher can choose create_new."""
    item_id, version_id = await banked_round(db)
    await use_codes(db, item_id, db.sid, free=0)
    result = await bank_reuse(db, item_id, "version", version_id, "full")
    assert result["replayed"] is False and result["source"]["bank_item_id"] == item_id
    await db.admin.execute(
        "UPDATE exam_bank_drafts SET save_action='create_new' WHERE session_id=$1::uuid", result["session_id"]
    )
    assert await db.admin.fetchval(
        "SELECT save_action FROM exam_bank_drafts WHERE session_id=$1::uuid", result["session_id"]
    ) == "create_new"


async def mvp_round(db, rows=None):
    """An approved MVP round with no job snapshot, as the Bank backfill finds it."""
    session = str(uuid4())
    rows = rows if rows is not None else [
        (1, "MVP question one", '{"A":"1","B":"2","C":"3","D":"4"}', "B", "Because 2."),
        (2, "MVP question two", '["x","y","z","w"]', "A", "Không có lời giải cho câu hỏi này."),
    ]
    await db.admin.execute("SET session_replication_role = replica")
    await db.admin.execute(
        "INSERT INTO exam_sessions(id,user_id,title,status,approved_at)"
        " VALUES($1::uuid,$2::uuid,'MVP','approved',now())", session, OWNER,
    )
    for row in rows:
        await db.admin.execute(
            "INSERT INTO source_questions(session_id,question_no,raw_content,options,correct_key,solution_md)"
            " VALUES($1::uuid,$2,$3,$4::jsonb,$5,$6)", session, *row,
        )
    await db.admin.execute("SET session_replication_role = origin")
    return session


async def test_original_of_an_mvp_round_without_snapshot_copies_its_source(db):
    """Q05 decision 1 and F05: only a backfilled (legacy) MVP round may lack a job snapshot."""
    await migrate(db)
    session = await mvp_round(db)
    count = await session_count(db)
    with pytest.raises(asyncpg.PostgresError, match="ERR_SOURCE_NOT_READY"):  # no Bank, no legacy evidence
        await rpc(db.owner, "reuse_session_source", session, "original", None, "shuffle_only", "mvp-0")
    assert await session_count(db) == count
    await load_ext04(db)  # the backfill links the MVP round as is_legacy
    by_session = await rpc(db.owner, "reuse_session_source", session, "original", None, "shuffle_only", "mvp-1")
    assert by_session["next_step"] == "confirm_source" and by_session["source"]["new_source_order"] == [1, 2]
    copied = await db.admin.fetch(
        "SELECT raw_content, options::text AS options, correct_key, solution_md FROM source_questions"
        " WHERE session_id=$1::uuid ORDER BY question_no", by_session["session_id"],
    )
    assert [(r["raw_content"], json.loads(r["options"]), r["correct_key"], r["solution_md"]) for r in copied] == [
        ("MVP question one", {"A": "1", "B": "2", "C": "3", "D": "4"}, "B", "Because 2."),
        ("MVP question two", ["x", "y", "z", "w"], "A", None),
    ]
    item_id = await db.admin.fetchval(
        "SELECT bank_item_id::text FROM exam_bank_rounds WHERE session_id=$1::uuid AND is_legacy", session
    )
    by_item = await bank_reuse(db, item_id, "original", None, "mvp-2")
    assert by_item["source"]["source_session_id"] == session and by_item["next_step"] == "confirm_source"


async def test_f05_ext_round_without_snapshot_is_rejected_before_any_write(db):
    """F05: an EXT (non-legacy) Bank round missing its job snapshot never uses source_questions."""
    await migrate(db)
    await load_ext04(db)
    session = await mvp_round(db)  # created after the backfill, so it has no legacy link
    item_id = str(uuid4())
    await db.admin.execute("SET session_replication_role = replica")
    await db.admin.execute(
        "INSERT INTO exam_bank_items(id,owner_id,first_session_id,display_name)"
        " VALUES($1::uuid,$2::uuid,$3::uuid,'EXT round')", item_id, OWNER, session,
    )
    await db.admin.execute(
        "INSERT INTO exam_bank_rounds(session_id,bank_item_id,owner_id,is_legacy)"
        " VALUES($1::uuid,$2::uuid,$3::uuid,false)", session, item_id, OWNER,
    )
    await db.admin.execute("SET session_replication_role = origin")
    before = [await session_count(db)] + [
        await db.admin.fetchval(f"SELECT count(*) FROM {table}")
        for table in ("exam_bank_drafts", "ext02_reuse_receipts", "source_questions")
    ]
    for key, call in (
        ("ext-by-item", bank_reuse(db, item_id, "original", None, "ext-by-item")),
        ("ext-by-session", rpc(db.owner, "reuse_session_source", session, "original", None, "shuffle_only", "ext-s")),
    ):
        with pytest.raises(asyncpg.PostgresError, match="ERR_SOURCE_NOT_READY"):
            await call
    after = [await session_count(db)] + [
        await db.admin.fetchval(f"SELECT count(*) FROM {table}")
        for table in ("exam_bank_drafts", "ext02_reuse_receipts", "source_questions")
    ]
    assert after == before


@pytest.mark.parametrize("broken", ["blank", "gap", "warning", "missing_answer", "empty_options", "none"])
async def test_incomplete_mvp_source_is_not_ready(db, broken):
    await migrate(db)
    good = (1, "Q", '["a","b"]', "A", None)
    rows = {
        "blank": [(1, "  ", '["a","b"]', "A", None)],
        "gap": [good, (3, "Q3", '["a","b"]', "A", None)],
        "empty_options": [(1, "Q", "[]", "A", None)],
        "none": [],
    }.get(broken, [good])
    session = await mvp_round(db, rows)
    await load_ext04(db)  # legacy link present, so the integrity check itself is exercised
    if broken in ("warning", "missing_answer"):
        column = "has_security_warning" if broken == "warning" else "has_missing_answer"
        await db.admin.execute("SET session_replication_role = replica")  # approved rows are locked
        await db.admin.execute(f"UPDATE source_questions SET {column}=true WHERE session_id=$1::uuid", session)
        await db.admin.execute("SET session_replication_role = origin")
    count = await session_count(db)
    with pytest.raises(asyncpg.PostgresError, match="ERR_SOURCE_NOT_READY"):
        await rpc(db.owner, "reuse_session_source", session, "original", None, "shuffle_only", f"bad-{broken}")
    assert await session_count(db) == count


async def test_next_step_follows_the_new_drafts_evidence(db):
    """Q05 decision 3: confirm_source while unconfirmed, stage2_config once the source is ready."""
    await migrate(db)
    version_id = await approved_session(db)
    first = await rpc(db.owner, "reuse_session_source", db.sid, "version", version_id, "shuffle_only", "step-1")
    assert first["next_step"] == "confirm_source"
    # Model a source that is already ready (e.g. a future confirmed copy) by stubbing the reader.
    await db.admin.execute("""
        ALTER FUNCTION public.get_generation_source_snapshot(uuid) RENAME TO _real_source_snapshot;
        CREATE FUNCTION public.get_generation_source_snapshot(p uuid) RETURNS jsonb
          LANGUAGE sql AS $$ SELECT '{"ready": true}'::jsonb $$;
    """)
    second = await rpc(db.owner, "reuse_session_source", db.sid, "version", version_id, "shuffle_only", "step-2")
    assert second["next_step"] == "stage2_config"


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
