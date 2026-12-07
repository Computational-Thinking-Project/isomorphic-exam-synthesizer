"""Union rollout, frozen legacy replay and SQL/Python parity on disposable PostgreSQL."""

import json
from uuid import uuid4

import pytest

from app.models.generation_config import SavedGenerationConfig
from app.services.generation.mode_mapper import question_policy
from tests.migrations.test_generation_mode_pg import (
    apply_chain,
    assert_python_reader_matches_sql,
    interrupt,
    migrate,
    save,
)
from tests.migrations.test_generation_w2 import ROOT, persist, result_for, rpc
from tests.migrations.test_generation_w2 import db as db  # noqa: F401
from tests.migrations.test_per_question_generation import set_dimensions
from tests.migrations.test_w4_config_guards import publish

pytestmark = [pytest.mark.asyncio, pytest.mark.parametrize("db", ["w4"], indirect=True)]
SQL = ROOT / "backend/migrations/038_union_variation_policy.sql"


async def upgrade(db):
    await apply_chain(db, ("032", "033", "034", "035", "036", "037"))
    await db.admin.execute(SQL.read_text(encoding="utf-8"))


@pytest.mark.parametrize("mode", ["ai_generation", "shuffle_only"])
async def test_union_freeze_persist_review_regenerate_and_retry(db, mode):
    await migrate(db)
    await upgrade(db)
    set_dimensions(db, [("wording",), ("names", "representation", "option_order")])
    snapshot = await publish(db)
    config = (await save(db, snapshot, versions=1, mode=mode))["config"]
    SavedGenerationConfig.model_validate(config)
    assert config["mapping_version"] == "1.3"
    job = await rpc(db.owner, "claim_generation_job", db.sid, False)
    assert job["context"]["mapping_version"] == "1.3"
    policies = job["context"]["question_policies"]
    for source, blueprint in zip(db.rows, db.blueprints):
        expected = question_policy(blueprint, "1.3") if mode == "ai_generation" else {
            "canonical_dimensions": [], "result_kind": "ORIGINAL_CLONE",
        }
        assert policies[source["id"]] == expected
    await assert_python_reader_matches_sql(db)
    # A second migration application must not reinterpret or rewrite the frozen job.
    await db.admin.execute(SQL.read_text(encoding="utf-8"))
    assert (await assert_python_reader_matches_sql(db))["snapshot_payload"] == job["context"]
    if mode == "ai_generation":
        for index in range(2):
            await persist(db, job, result_for(db, job, index=index))
        await rpc(db.worker, "finish_generation_job", db.sid, "generated", job["job_id"])
        snapshot = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
        candidate = snapshot["versions"][0]["slots"][0]["candidate"]
        assert candidate["origin"] == "ai_generated"
        receipt = json.loads(await db.owner.fetchval(
            "SELECT review_reserve_regeneration($1,$2,$3,'[]'::jsonb)",
            db.sid, candidate["candidate_id"], str(uuid4()),
        ))
        assert receipt["variation_dimensions"] == ["values", "context", "wording"]
    else:
        await interrupt(db)
        retried = await rpc(db.owner, "claim_generation_job", db.sid, True)
        assert retried["context"]["question_policies"] == policies


async def test_existing_wording_clone_retry_remains_1_2_after_upgrade(db):
    await migrate(db)
    set_dimensions(db, [("wording",), ("values",)])
    await save(db, await publish(db), versions=1)
    job = await rpc(db.owner, "claim_generation_job", db.sid, False)
    assert job["context"]["question_policies"][db.rows[0]["id"]]["result_kind"] == "ORIGINAL_CLONE"
    await interrupt(db)
    await upgrade(db)
    retried = await rpc(db.owner, "claim_generation_job", db.sid, True)
    assert retried["context"] == job["context"]
    await assert_python_reader_matches_sql(db)


async def test_union_helper_rejects_malformed_and_preserves_constraints(db):
    await migrate(db)
    await upgrade(db)
    for blueprint in db.blueprints:
        for version in ("1.0", "1.1", "1.2", "1.3"):
            result = json.loads(await db.admin.fetchval(
                "SELECT _generation_profile_policy($1,'ai_generation',$2::jsonb)",
                version, json.dumps(blueprint),
            ))
            assert result == question_policy(blueprint, version)
    with pytest.raises(Exception, match="ERR_SOURCE_NOT_READY"):
        await db.admin.fetchval("SELECT _generation_profile_policy('1.3','ai_generation','{}'::jsonb)")
    assert not await db.admin.fetchval(
        "SELECT has_function_privilege('authenticated','public._generation_profile_policy(text,text,jsonb)','EXECUTE')"
    )


async def test_legacy_1_0_regeneration_still_works_after_upgrade(db):
    await migrate(db)
    await save(db, await publish(db), versions=1)
    job = await rpc(db.owner, "claim_generation_job", db.sid, False)
    for index in range(2):
        await persist(db, job, result_for(db, job, index=index))
    await rpc(db.worker, "finish_generation_job", db.sid, "generated", job["job_id"])
    await db.admin.execute("""
        UPDATE generation_job_snapshots SET mapping_version='1.0',generation_mode=NULL,
          snapshot_payload=(snapshot_payload-'generation_mode'-'question_policies')
            || '{"mapping_version":"1.0"}'::jsonb WHERE session_id=$1::uuid
    """, db.sid)
    await upgrade(db)
    snapshot = json.loads(await db.owner.fetchval("SELECT get_review_current_snapshot($1)", db.sid))
    candidate = snapshot["versions"][0]["slots"][0]["candidate"]
    receipt = json.loads(await db.owner.fetchval(
        "SELECT review_reserve_regeneration($1,$2,$3,'[]'::jsonb)",
        db.sid, candidate["candidate_id"], str(uuid4()),
    ))
    assert receipt["variation_mapping_version"] == "1.0"
    assert receipt["variation_dimensions"] == job["context"]["canonical_dimensions"]
