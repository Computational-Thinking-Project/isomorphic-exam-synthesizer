"""EXT-02 forward migrations 029c/029d on real PostgreSQL: F01/F02 and the target-DB upgrade path.

The target DB applied 028 -> 028b -> 028c -> 029 -> 029b -> 029c (Q05 on #114): 028/028b/028c from
#112 at 5c3cf44, 029/029b from dev at 34604c5, and 029c from #112 at a11b9de.
Uses the opt-in disposable W2 fixture (RUN_TASK207_REAL_DB_TESTS). No cloud keys or live AI.
"""

import json
import subprocess

import pytest

from tests.migrations.test_generation_mode_pg import CHAIN, EXT02_LAST, apply_chain
from tests.migrations.test_generation_mode_pg import migrate as migrate_chain
from tests.migrations.test_generation_w2 import ROOT, asyncpg, rpc
from tests.migrations.test_generation_w2 import db as db  # noqa: F401
from tests.migrations.test_per_question_generation import migrate as migrate_026
from tests.migrations.test_shuffle_only_confirm_pg import generated_shuffle_only

pytestmark = [pytest.mark.asyncio, pytest.mark.parametrize("db", ["w4"], indirect=True)]
# File -> commit the target DB applied it from, in rollout order.
APPLIED = {
    "028_generation_mode.sql": "5c3cf44",
    "028b_ext02_shuffle_only_confirm.sql": "5c3cf44",
    "028c_ext02_reuse_source.sql": "5c3cf44",
    "029_ext01_review_reasons.sql": "34604c5",
    "029b_ext01_review_mode_policy.sql": "34604c5",
    "029c_ext02_confirm_reuse_followup.sql": "a11b9de",
}
APPLIED_FILES = tuple(APPLIED)
FUNCTIONS = (
    "public.confirm_shuffle_only_copies(uuid)",
    "public.reuse_session_source(uuid,text,uuid,text,text,uuid)",
    "public.review_accept_question(uuid,uuid,uuid)",
    "public.save_generation_config(uuid,int,jsonb,jsonb,jsonb,text)",
    "public._generation_claim_010(uuid,boolean)",
    "public._ext02_bank_capacity(uuid,int)",
)


def applied_sql(name: str) -> str:
    try:
        return subprocess.run(
            ["git", "-C", str(ROOT), "show", f"{APPLIED[name]}:backend/migrations/{name}"],
            stdin=subprocess.DEVNULL,
            check=True, capture_output=True, encoding="utf-8",
        ).stdout
    except (OSError, subprocess.CalledProcessError):
        pytest.skip(f"commit {APPLIED[name]} is not available in this checkout")


async def full_state(db):
    """Session row, every candidate with timestamps, and the audit log."""
    return json.loads(await db.admin.fetchval(
        "SELECT jsonb_build_object("
        "'session',(SELECT jsonb_build_object('status',status,'updated_at',updated_at)"
        "  FROM exam_sessions WHERE id=$1::uuid),"
        "'questions',(SELECT jsonb_agg(jsonb_build_object('id',q.id,'status',q.status,"
        "  'current',q.is_current,'updated_at',q.updated_at) ORDER BY q.id)"
        "  FROM version_questions q JOIN exam_versions v ON v.id=q.version_id WHERE v.session_id=$1::uuid),"
        "'logs',(SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.id),'[]') FROM review_logs l"
        "  WHERE l.session_id=$1::uuid))",
        db.sid,
    ))


@pytest.mark.parametrize("sources", [
    "snapshot_payload - 'confirmed_sources'",
    "jsonb_set(snapshot_payload,'{confirmed_sources}','null')",
    "jsonb_set(snapshot_payload,'{confirmed_sources}','{}')",
    "jsonb_set(snapshot_payload,'{confirmed_sources}','\"x\"')",
    "jsonb_set(snapshot_payload,'{confirmed_sources}','[]')",
    "jsonb_set(snapshot_payload,'{confirmed_sources}',(SELECT jsonb_agg(j.snapshot_payload->'confirmed_sources'->0)"
    " FROM generation_job_snapshots j, generate_series(1,21) WHERE j.session_id=$1::uuid))",
], ids=["absent", "null", "object", "string", "empty", "oversized"])
async def test_f01_missing_or_invalid_frozen_source_is_rejected_without_changes(db, sources):
    await migrate_chain(db)
    await generated_shuffle_only(db)
    await db.admin.execute("SET session_replication_role = replica")  # frozen snapshots are immutable
    await db.admin.execute(
        f"UPDATE generation_job_snapshots SET snapshot_payload={sources} WHERE session_id=$1::uuid", db.sid
    )
    await db.admin.execute("SET session_replication_role = origin")
    before = await full_state(db)
    for conn in (db.owner, db.worker):
        with pytest.raises(asyncpg.PostgresError, match="ERR_SHUFFLE_ONLY_NOT_READY"):
            await rpc(conn, "confirm_shuffle_only_copies", db.sid)
    after = await full_state(db)
    assert after == before and after["session"]["status"] == "generated"


async def test_f02_owner_and_worker_replays_change_nothing(db):
    await migrate_chain(db)
    await generated_shuffle_only(db)
    first = await rpc(db.owner, "confirm_shuffle_only_copies", db.sid)
    assert first["replayed"] is False and first["session_status"] == "reviewed"
    confirmed = await full_state(db)
    assert len(confirmed["logs"]) == first["confirmed_slots"]
    for conn in (db.owner, db.worker, db.owner):
        replay = await rpc(conn, "confirm_shuffle_only_copies", db.sid)
        assert replay["replayed"] is True and replay["progress"]["ready"] is True
        assert {key: replay[key] for key in ("session_status", "confirmed_slots", "progress")} == {
            key: first[key] for key in ("session_status", "confirmed_slots", "progress")
        }
        assert await full_state(db) == confirmed


async def definitions(db):
    """Body, owner settings and ACL of every function the EXT-02 chain defines or wraps."""
    return {
        name: dict(await db.admin.fetchrow(
            "SELECT pg_get_functiondef(p.oid) AS body, p.proacl::text AS acl, p.prosecdef AS definer"
            " FROM pg_proc p WHERE p.oid=$1::regprocedure", name,
        ))
        for name in FUNCTIONS
    }


async def test_upgrade_from_the_applied_chain_matches_the_current_chain(db):
    """Target DB path: 027, the applied 028..029c from their commits, then 029d (run twice)."""
    await migrate_026(db, latest=True)
    await apply_chain(db, ("027",))
    for name in APPLIED_FILES:
        await db.admin.execute(applied_sql(name))
    await apply_chain(db, ("029d", "029d"))
    upgraded = await definitions(db)
    assert "frozen source missing" in upgraded["public.confirm_shuffle_only_copies(uuid)"]["body"]
    reuse = upgraded["public.reuse_session_source(uuid,text,uuid,text,text,uuid)"]["body"]
    assert "stage2_config" in reuse and "r.is_legacy" in reuse
    # Re-running every current file in rollout order must not change any definition.
    # 027 is not re-runnable; EXT-04 030/031 are one-time cutover steps outside this check.
    await apply_chain(db, CHAIN[1:CHAIN.index(EXT02_LAST) + 1])
    assert await definitions(db) == upgraded
