"""EXT-04 Q05 migrations on PostgreSQL with the real Preview and Approve services."""

import asyncio
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError
from supabase import Client
from test_export_snapshot_pg import (
    OTHER,
    OWNER,
    ExportSnapshotPostgresFixture,
    SqlReadClient,
    auth,
    identifier,
    literal,
)
from test_ext04_delete_session_pg import (
    CUTOVER_SQL,
    SCHEMA_SQL,
    provider_migration_sql,
)

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.core.config import settings
from app.main import app
from app.models.exam_bank import FinalizeReceipt
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.finalize.repository import FinalizeRepository
from app.services.finalize.service import FinalizeService


class RehearsalClient(SqlReadClient):
    def rpc(self, name, args):
        assert re.fullmatch(r"[a-z_][a-z_0-9]*", name)

        def sql_value(value):
            if value is None:
                return "NULL"
            return literal(json.dumps(value) if isinstance(value, dict) else value)

        values = ", ".join(
            f"{identifier(key)} => {sql_value(value)}" for key, value in args.items()
        )

        def execute():
            result = self.case.sql(
                auth(self.actor, self.role) + f"SELECT public.{name}({values});",
                check=False,
            )
            if result.returncode:
                message = result.stderr.partition("ERROR:")[2].splitlines()[0].strip()
                raise APIError({"message": message, "code": None, "hint": None, "details": None})
            return SimpleNamespace(data=json.loads(result.stdout.strip().splitlines()[-1]))

        return SimpleNamespace(execute=execute)


class TestExt04Finalize(ExportSnapshotPostgresFixture):
    def install_migrations(self):
        self.sql(provider_migration_sql())

    def seed(self):
        if self._testMethodName == "test_preview_rejects_missing_solution_without_evidence":
            self.expected["versions"][0]["questions"][0]["solution_md"] = (
                "Không có lời giải cho câu hỏi này."
            )
        super().seed()

    def setUp(self):
        super().setUp()
        self.sql(SCHEMA_SQL.read_text(encoding="utf-8"))
        self.owner = RehearsalClient(self)
        self.worker = RehearsalClient(self, role="service_role")
        self.service = FinalizeService(
            cast(Client, self.owner), writer_repo=FinalizeRepository(cast(Client, self.worker))
        )

    def activate_cutover(self):
        self.sql(CUTOVER_SQL.read_text(encoding="utf-8"))

    def preview(self):
        return asyncio.run(self.service.get_bank_preview(self.sid, OWNER))

    def commit_revision(self, revision):
        return asyncio.run(self.service.approve_bank_session(self.sid, OWNER, revision))

    def call(self, name, **args):
        return self.owner.rpc(name, args).execute().data

    def snapshot(self):
        return json.loads(
            self.value(
                auth()
                + f"""
            SELECT to_jsonb(s) FROM approved_exam_snapshots s WHERE s.session_id='{self.sid}';
        """
            )
        )

    def test_approve_creates_snapshot_matches_preview_and_replays_after_rename(self):
        self.activate_cutover()
        self.call(
            "ext04_patch_draft",
            p_session_id=self.sid,
            p_patch={
                "metadata": {"school": "  Example  "},
                "new_display_name": "Published exam",
                "new_tags": ["tag"],
            },
        )
        preview = self.preview()
        self.assertEqual(preview.bank_display_name, "Published exam")
        owner = CurrentUser(id=OWNER, email="owner@example.invalid", name="Owner", access_token="fixture-token")
        with (
            patch.object(settings, "EXT04_REHEARSAL_ENABLED", True),
            patch.dict(app.dependency_overrides, {
                get_current_user: lambda: owner,
                get_user_db: lambda: self.owner,
                get_service_db: lambda: self.worker,
            }),
        ):
            client = TestClient(app)
            path = f"/api/sessions/{self.sid}/finalize"
            response = client.post(f"{path}/approve", json={"preview_revision": preview.preview_revision})
            self.assertEqual(response.status_code, 200, response.text)
            reloaded = client.get(f"{path}/receipt")
            self.assertEqual(reloaded.status_code, 200, reloaded.text)
            self.assertEqual(reloaded.json(), response.json())
        first = FinalizeReceipt.model_validate(response.json())
        snapshot = self.snapshot()
        self.assertEqual(str(first.bank_item_id), snapshot["bank_item_id"])
        self.assertEqual(snapshot["snapshot_payload"]["metadata"]["school"], "Example")
        for projected, stored in zip(
            preview.versions, snapshot["snapshot_payload"]["versions"], strict=True
        ):
            self.assertEqual(projected.id, stored["version_id"])
            for before, after in zip(projected.questions, stored["questions"], strict=True):
                self.assertEqual(
                    (before.id, before.correct_key, before.solution_md),
                    (after["version_question_id"], after["correct_key"], after["solution_md"]),
                )
        self.call(
            "ext04_bank_patch",
            p_bank_item_id=first.bank_item_id,
            p_patch={"display_name": "Renamed"},
        )
        self.sql(f"UPDATE exam_sessions SET status='exported' WHERE id='{self.sid}';")
        self.assertEqual(self.commit_revision(preview.preview_revision), first)
        self.assertEqual(self.service.repo.fetch_bank_receipt(self.sid), first)
        self.assertEqual(self.snapshot(), snapshot)
        self.assertEqual(
            self.value(auth(OTHER) + "SELECT count(*) FROM approved_exam_snapshots;"), "0"
        )
        output = os.getenv("EXT04_REHEARSAL_ARTIFACT")
        if output:
            session = self.service.repo.get_session_meta
            artifact = {
                "snapshot": snapshot,
                "receipt": first.model_dump(mode="json"),
                "session": asyncio.run(session(self.sid)),
                "links": json.loads(
                    self.value(
                        auth()
                        + f"""
                    SELECT jsonb_agg(to_jsonb(r)) FROM exam_bank_rounds r WHERE r.session_id='{self.sid}';
                """
                    )
                ),
            }
            Path(output).write_text(
                json.dumps(artifact, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
            )

    def test_metadata_change_invalidates_preview_and_failed_write_rolls_back(self):
        self.activate_cutover()
        revision = self.preview().preview_revision
        self.call("ext04_patch_draft", p_session_id=self.sid, p_patch={"title": "Checked again"})
        with self.assertRaisesRegex(ReviewDomainException, "Tải lại bản xem trước"):
            self.commit_revision(revision)
        current = self.preview().preview_revision
        self.sql("ALTER TABLE finalize_approval_receipts ADD CHECK (false);")
        with self.assertRaises(ReviewDomainException):
            self.commit_revision(current)
        self.assertEqual(
            self.value(f"SELECT status FROM exam_sessions WHERE id='{self.sid}';"), "reviewed"
        )
        for table in (
            "exam_bank_items",
            "exam_bank_rounds",
            "exam_bank_version_codes",
            "approved_exam_snapshots",
        ):
            self.assertEqual(self.value(f"SELECT count(*) FROM {table};"), "0")
        self.assertEqual(
            self.value("SELECT count(*) FROM review_logs WHERE action_type='APPROVE_ALL';"), "0"
        )

    def test_same_revision_concurrent_approval_returns_one_receipt_and_blocks_direct_caller(self):
        self.activate_cutover()
        revision = self.preview().preview_revision
        args = dict(p_session_id=self.sid, p_actor_id=OWNER, p_preview_revision=revision)
        with self.assertRaises(APIError):
            self.call("ext04_approve_session", **args)
        for role in ("anon", "authenticated", "service_role"):
            with self.subTest(role=role):
                self.assert_sql_fails(
                    auth(role=role) + f"SELECT public.finalize_approve_session('{self.sid}', '{OWNER}', NULL);",
                    "permission denied for function finalize_approve_session",
                )

        def commit(_):
            return self.worker.rpc("ext04_approve_session", args).execute().data

        with ThreadPoolExecutor(max_workers=2) as pool:
            first, second = pool.map(commit, range(2))
        self.assertEqual(first, second)
        self.assertEqual(self.value("SELECT count(*) FROM finalize_approval_receipts;"), "1")
        self.assertEqual(
            self.value("SELECT count(*) FROM review_logs WHERE action_type='APPROVE_ALL';"), "1"
        )

    def test_approval_committed_during_preview_replays_the_same_revision(self):
        self.activate_cutover()
        revision = self.preview().preview_revision
        load_projection = self.service.get_preview_snapshot

        async def load_while_other_request_commits(session_id, user_id):
            projection = await load_projection(session_id, user_id)
            self.worker.rpc("ext04_approve_session", {
                "p_session_id": session_id, "p_actor_id": user_id, "p_preview_revision": revision,
            }).execute()
            return projection

        with patch.object(self.service, "get_preview_snapshot", side_effect=load_while_other_request_commits):
            replayed = self.commit_revision(revision)
        self.assertEqual(replayed, self.service.repo.fetch_bank_receipt(self.sid))
        self.assertEqual(self.value("SELECT count(*) FROM finalize_approval_receipts;"), "1")
        self.assertEqual(self.value("SELECT count(*) FROM approved_exam_snapshots;"), "1")
        self.assertEqual(self.value("SELECT count(*) FROM exam_bank_version_codes;"), "2")
        with self.assertRaisesRegex(ReviewDomainException, "Tải lại bản xem trước"):
            self.commit_revision("sha256:" + "0" * 64)

    def test_last_codes_are_not_partially_allocated_across_rounds(self):
        self.activate_cutover()
        first_round, other = str(uuid4()), str(uuid4())
        self.sql(f"""
            INSERT INTO exam_sessions (id,user_id,title,status,approved_at) VALUES
                ('{first_round}','{OWNER}','Legacy','approved',now());
            SELECT public._backfill_legacy_exam_bank();
            CREATE TEMP TABLE occupied AS
                WITH rounds AS MATERIALIZED (
                    SELECT bucket, gen_random_uuid() AS session_id FROM generate_series(0,224) bucket
                )
                SELECT code, session_id FROM generate_series(101,997) code
                JOIN rounds ON rounds.bucket=(code-101)/4;
            INSERT INTO exam_sessions (id,user_id,title,status,approved_at)
                SELECT DISTINCT session_id,'{OWNER}'::uuid,'Earlier','approved'::session_status,now() FROM occupied;
            INSERT INTO exam_bank_rounds (session_id,bank_item_id,owner_id)
                SELECT DISTINCT o.session_id,r.bank_item_id,r.owner_id FROM occupied o
                CROSS JOIN exam_bank_rounds r WHERE r.session_id='{first_round}';
            INSERT INTO exam_versions (session_id,version_code)
                SELECT session_id,((code-101)%4+101)::text FROM occupied;
            INSERT INTO exam_bank_version_codes (version_id,session_id,bank_item_id,public_version_code)
                SELECT v.id,o.session_id,r.bank_item_id,o.code::text FROM occupied o
                JOIN exam_versions v ON v.session_id=o.session_id AND v.version_code=((o.code-101)%4+101)::text
                JOIN exam_bank_rounds r ON r.session_id=o.session_id;

            INSERT INTO exam_sessions (id,user_id,title) VALUES ('{other}','{OWNER}','Other draft');
            INSERT INTO generation_configs (session_id,n_versions) VALUES ('{other}',1);
            WITH src AS (
                INSERT INTO source_questions (session_id,question_no,raw_content,options,correct_key)
                VALUES ('{other}',1,'Source','["A1","B1","C1","D1"]','A') RETURNING id
            ), v AS (
                INSERT INTO exam_versions (session_id,version_code,is_finalized)
                VALUES ('{other}','101',true) RETURNING id
            ), q AS (
                INSERT INTO version_questions (version_id,source_question_id,question_no,content,
                    options,correct_key,solution_md,canonical_question_no,canonical_options,
                    canonical_correct_key,canonical_solution_md,status)
                SELECT v.id,src.id,1,'Source','["A1","B1","C1","D1"]','A','Explanation',
                    1,'["A1","B1","C1","D1"]','A','Explanation','approved' FROM src,v
            ), bp AS (
                INSERT INTO question_blueprints (source_question_id,confirmed_at) SELECT id,now() FROM src
            )
            INSERT INTO answer_keys (version_id,question_no,correct_option,display_no,display_correct_key,canonical_question_no)
                SELECT id,1,'A',1,'A',1 FROM v;
            UPDATE exam_sessions SET status='reviewed' WHERE id='{other}';
            INSERT INTO exam_bank_drafts (session_id,owner_id,source_type,source_bank_item_id,source_session_id,save_action)
                SELECT s.id,s.user_id,'original',r.bank_item_id,r.session_id,'append_existing'
                FROM exam_sessions s CROSS JOIN exam_bank_rounds r
                WHERE s.id IN ('{self.sid}','{other}') AND r.session_id='{first_round}';
        """)
        revisions = {
            sid: self.call("ext04_preview_context", p_session_id=sid)["preview_revision"]
            for sid in (self.sid, other)
        }

        def commit(sid):
            try:
                return (
                    self.worker.rpc(
                        "ext04_approve_session",
                        dict(p_session_id=sid, p_actor_id=OWNER, p_preview_revision=revisions[sid]),
                    )
                    .execute()
                    .data
                )
            except APIError as exc:
                return exc.message

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(commit, revisions))
        self.assertEqual(sum(isinstance(value, dict) for value in results), 1)
        self.assertTrue(
            any(
                value in ("ERR_BANK_CAPACITY_EXCEEDED", "ERR_FINALIZE_PREVIEW_STALE")
                for value in results
                if isinstance(value, str)
            )
        )
        self.assertEqual(self.value("SELECT count(*) FROM finalize_approval_receipts;"), "1")
        self.assertEqual(self.value("SELECT count(*) FROM approved_exam_snapshots;"), "1")
        winner = next(value for value in results if isinstance(value, dict))
        matrix = asyncio.run(self.service.get_bank_matrix(winner["session_id"], OWNER))
        official_codes = [version["public_version_code"] for version in winner["versions"]]
        self.assertEqual(matrix.version_codes, official_codes)
        self.assertTrue(all(set(row.answers) == set(official_codes) for row in matrix.matrix))

    def test_cutover_backfills_exported_mvp_as_approved_receipt_with_original_codes(self):
        # This MVP round was approved after the schema phase, before cutover.
        self.assertEqual(self.value("""
            SELECT has_function_privilege('authenticated',
                'public.finalize_approve_session(uuid,uuid,timestamptz)', 'EXECUTE')
              AND has_table_privilege('authenticated', 'public.exam_sessions', 'DELETE')
              AND NOT has_function_privilege('service_role',
                'public.ext04_approve_session(uuid,uuid,text)', 'EXECUTE')
              AND NOT has_function_privilege('authenticated', 'public.delete_draft_session(uuid)', 'EXECUTE');
        """), "t")
        self.sql(f"""
            UPDATE exam_versions SET version_code=CASE version_code WHEN '101' THEN 'A01' ELSE '099' END
            WHERE session_id='{self.sid}';
        """)
        self.approve()
        self.sql(f"UPDATE exam_sessions SET status='exported' WHERE id='{self.sid}';")
        self.activate_cutover()
        receipt = self.service.repo.fetch_bank_receipt(self.sid)
        self.assertIsNone(receipt.preview_revision)
        self.assertEqual(receipt.status, "approved")
        self.assertEqual([v.public_version_code for v in receipt.versions], ["099", "A01"])
        self.assertEqual(self.value(f"SELECT status FROM exam_sessions WHERE id='{self.sid}';"), "exported")
        self.assertEqual(self.value("SELECT count(*) FROM approved_exam_snapshots;"), "0")

    def test_cutover_backfill_failure_restores_legacy_privileges(self):
        self.approve()
        self.sql(f"ALTER TABLE exam_bank_items ADD CHECK (first_session_id <> '{self.sid}');")
        self.assert_sql_fails(CUTOVER_SQL.read_text(encoding="utf-8"), "violates check constraint")
        self.assertEqual(self.value("""
            SELECT has_function_privilege('authenticated',
                'public.finalize_approve_session(uuid,uuid,timestamptz)', 'EXECUTE')
              AND has_table_privilege('authenticated', 'public.exam_sessions', 'DELETE')
              AND NOT has_function_privilege('service_role',
                'public.ext04_approve_session(uuid,uuid,text)', 'EXECUTE')
              AND NOT has_function_privilege('authenticated', 'public.delete_draft_session(uuid)', 'EXECUTE');
        """), "t")
        self.assertEqual(self.value("SELECT count(*) FROM exam_bank_rounds;"), "0")

    def test_preview_rejects_missing_solution_without_evidence(self):
        with self.assertRaises(ReviewDomainException) as exc:
            self.preview()
        self.assertEqual(exc.exception.status_code, 409)
        self.assertEqual(self.value("SELECT count(*) FROM approved_exam_snapshots;"), "0")

    def test_draft_defaults_clone_and_owner_scoped_bank_filters(self):
        self.activate_cutover()
        self.call("patch_my_exam_settings", p_patch={"school": "School A"})
        source = self.call("ext04_create_draft", p_title="Draft", p_subject="Toán", p_grade=12)
        self.call("patch_my_exam_settings", p_patch={"school": "School B"})
        clone = self.call(
            "ext04_create_draft",
            p_title=None,
            p_subject=None,
            p_grade=None,
            p_source_id=source["id"],
        )
        self.assertEqual(clone["title"], "Draft (Bản sao)")
        self.assertEqual((clone["subject"], clone["grade"]), ("Toán", 12))
        metadata = self.call("ext04_draft_state", p_session_id=clone["id"])["metadata"]
        self.assertEqual(metadata["school"], "School A")
        self.assertIsNone(metadata["grade"])
        self.assertEqual(self.call("ext04_bank_list", p_filters={})["total"], 0)
        receipt = self.commit_revision(self.preview().preview_revision)
        self.call(
            "ext04_bank_patch",
            p_bank_item_id=receipt.bank_item_id,
            p_patch={"tags": ["a", "b", "\tb ", "\n"]},
        )
        data = self.call(
            "ext04_bank_list", p_filters={"tags": ["a", "b"], "q": "gold", "page_size": 1}
        )
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["items"][0]["version_count"], 2)
        self.assertEqual(data["items"][0]["tags"], ["a", "b"])
        detail = self.call("ext04_bank_detail", p_bank_item_id=receipt.bank_item_id)
        self.assertEqual(detail["original"]["session_id"], self.sid)
        self.assertEqual(len(detail["versions"]), 2)
        self.assertEqual(
            RehearsalClient(self, OTHER)
            .rpc("ext04_bank_list", {"p_filters": {}})
            .execute()
            .data["total"],
            0,
        )

    def test_dashboard_draft_rename_preserves_print_title_metadata_and_append_source(self):
        self.activate_cutover()
        self.call(
            "ext04_patch_draft",
            p_session_id=self.sid,
            p_patch={"metadata": {"school": "School A"}, "new_display_name": "Source Bank"},
        )
        self.commit_revision(self.preview().preview_revision)
        self.call("patch_my_exam_settings", p_patch={"school": "School A"})
        draft = self.call(
            "ext04_create_draft", p_title="Title for print", p_subject="Toán", p_grade=12,
        )
        draft_id = draft["id"]
        self.sql(f"""
            UPDATE exam_bank_drafts AS d
            SET source_type='original', source_bank_item_id=r.bank_item_id,
                source_session_id=r.session_id, save_action='append_existing'
            FROM exam_bank_rounds AS r
            JOIN exam_bank_items AS b ON b.id=r.bank_item_id
            WHERE d.session_id='{draft_id}' AND r.session_id='{self.sid}'
                AND d.metadata=b.metadata;
        """)
        before = self.call("ext04_draft_state", p_session_id=draft_id)
        self.assertEqual(before["save_action"], "append_existing")

        actor = CurrentUser(id=OWNER, email="owner@example.invalid", name="Owner", access_token="fixture-token")
        db = self.owner
        with (
            TestClient(app) as client,
            patch.object(settings, "EXT04_REHEARSAL_ENABLED", True),
            patch.dict(app.dependency_overrides, {
                get_current_user: lambda: actor,
                get_user_db: lambda: db,
            }),
        ):
            path = f"/api/sessions/{draft_id}/metadata"
            renamed = client.patch(path, json={"new_display_name": "  Tên nháp  "})
            self.assertEqual(renamed.status_code, 200, renamed.text)
            self.assertEqual(renamed.json(), {**before, "new_display_name": "Tên nháp"})
            projection = "SELECT new_display_name FROM exam_bank_drafts WHERE session_id="
            self.assertEqual(self.value(auth() + projection + f"'{draft_id}';"), "Tên nháp")
            self.assertEqual(self.value(auth(OTHER) + projection + f"'{draft_id}';"), "")

            actor = actor.model_copy(update={"id": OTHER})
            db = RehearsalClient(self, OTHER)
            forbidden = client.patch(path, json={"new_display_name": "Other owner"})
            self.assertEqual(forbidden.status_code, 404, forbidden.text)
            actor = actor.model_copy(update={"id": OWNER})
            db = self.owner

            cleared = client.patch(path, json={"new_display_name": None})
            self.assertEqual(cleared.status_code, 200, cleared.text)
            self.assertEqual(cleared.json(), before)
            locked = client.patch(
                f"/api/sessions/{self.sid}/metadata", json={"new_display_name": "Locked"},
            )
            self.assertEqual(locked.status_code, 423, locked.text)

        self.assertEqual(self.value(f"SELECT title FROM exam_sessions WHERE id='{draft_id}';"), "Title for print")
        self.assertEqual(self.value("SELECT display_name FROM exam_bank_items;"), "Source Bank")
