"""Real PostgreSQL tests for the PDF write and recovery boundary."""

import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from test_review_rpcs import OWNER, SID, literal
from test_stage3_schema import ROOT, PostgresCase

QUESTIONS = [{
    "question_no": 1, "raw_content": "New question", "options": dict(zip("ABCD", "1234")),
    "correct_key": "D",
}]
DIGEST = "a" * 64


class PdfIngestReceiptTests(PostgresCase):
    def setUp(self):
        super().setUp()
        for name in (
            "002_replace_source_questions_rpc.sql",
            "006_stage3_review_and_shuffle.sql",
            "011_source_confirmation_revision.sql",
            "013_source_freeze_guard.sql",
            "032_pdf_ingest_receipts.sql",
        ):
            self.sql((ROOT / "backend/migrations" / name).read_text(encoding="utf-8"))
        self.revision = self.value("SELECT source_content_revision FROM exam_sessions;")

    def call(self, key, digest=None, questions=None, *, revision=None, actor=OWNER, role="service_role", check=True):
        args = [literal(SID), literal(actor), literal(key), literal(revision or self.revision),
                literal(digest) if digest else "NULL",
                literal(json.dumps(questions)) if questions is not None else "NULL"]
        result = self.sql(
            f"SET ROLE {role}; SET request.jwt.claim.role={literal(role)};"
            f"SELECT public.apply_pdf_ingest({','.join(args)});",
            check=check,
        )
        return json.loads(result.stdout) if check else result

    def test_replay_snapshot_and_superseded_revision(self):
        key = uuid4()
        self.assertEqual(self.call(key, DIGEST), {"outcome": "open"})
        self.assertEqual(self.value("SELECT count(*) FROM pdf_ingest_receipts;"), "0")
        first = self.call(key, DIGEST, QUESTIONS)
        self.assertTrue(first["created"])
        self.assertEqual(self.call(key, DIGEST, QUESTIONS), {**first, "created": False})
        self.assertEqual(self.call(key, "b" * 64)["outcome"], "key_conflict")
        self.sql("UPDATE source_questions SET raw_content='Different source';")
        self.assertEqual(self.call(key, DIGEST)["outcome"], "superseded")
        self.assertEqual(self.call(key), {
            "outcome": "committed", "total_questions": 1, "source_revision": first["source_revision"],
        })

    def test_reconcile_then_late_request_preserves_original_revision(self):
        key = uuid4()
        closed = self.call(key)
        self.assertEqual(closed, {"outcome": "closed_without_write"})
        self.assertEqual(self.call(key, DIGEST, QUESTIONS), closed)
        self.assertEqual(self.call(key), closed)
        self.assertEqual(self.value("SELECT source_content_revision FROM exam_sessions;"), self.revision)

    def test_real_concurrent_commit_and_reconcile_agree(self):
        key = uuid4()
        barrier = Barrier(2)

        def commit():
            barrier.wait(timeout=5)
            return self.call(key, DIGEST, QUESTIONS)

        def reconcile():
            barrier.wait(timeout=5)
            return self.call(key)

        with ThreadPoolExecutor(max_workers=2) as pool:
            writer = pool.submit(commit)
            closer = pool.submit(reconcile)
            written, resolved = writer.result(), closer.result()
        self.assertEqual(written["outcome"], resolved["outcome"])
        if written["outcome"] == "committed":
            self.assertEqual(written["source_revision"], resolved["source_revision"])
        else:
            self.assertEqual(written["outcome"], "closed_without_write")
            self.assertEqual(self.value("SELECT source_content_revision FROM exam_sessions;"), self.revision)
        self.assertEqual(self.value("SELECT count(*) FROM pdf_ingest_receipts;"), "1")

    def test_stale_write_and_failed_replace_keep_source_intact(self):
        key = uuid4()
        bad = [{**QUESTIONS[0], "raw_content": None}]
        failed = self.call(key, DIGEST, bad, check=False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertEqual(self.value("SELECT count(*) FROM pdf_ingest_receipts;"), "0")
        self.assertEqual(self.value("SELECT source_content_revision FROM exam_sessions;"), self.revision)
        self.sql("UPDATE source_questions SET raw_content='Newer source';")
        self.assertEqual(self.call(key, DIGEST, QUESTIONS)["outcome"], "source_changed")
        self.assertEqual(self.value("SELECT raw_content FROM source_questions;"), "Newer source")

    def test_confirm_requires_the_revision_written_by_pdf_ingest(self):
        ingest = self.call(uuid4(), DIGEST, QUESTIONS)
        payload = self.value("""
          SELECT jsonb_agg(jsonb_build_object(
            'source_question_id', q.id,
            'source_revision_id', gen_random_uuid(),
            'source_fingerprint', repeat('a', 64),
            'confirmed_input', public._artifact_source_input(q)
          )) FROM public.source_questions q;
        """)
        confirm_key = uuid4()

        def confirm(revision):
            return (
                "SET ROLE service_role; SET request.jwt.claim.role='service_role';"
                f"SELECT public.confirm_source_artifacts('{SID}', '{OWNER}', "
                f"'{confirm_key}', '{revision}'::uuid, {literal(payload)}::jsonb);"
            )

        self.assert_sql_fails(confirm(self.revision), "ARTIFACT_STALE")
        confirmed = json.loads(self.value(confirm(ingest["source_revision"])))
        self.assertEqual(confirmed["status"], "blueprinted")
        self.assertEqual(confirmed["canonical_status"], "pending")
        self.assertEqual(confirmed["total_questions"], 1)
        self.assertEqual(
            self.call(uuid4(), DIGEST, QUESTIONS, revision=ingest["source_revision"])["outcome"],
            "source_changed",
        )

    def test_acl_and_frozen_session(self):
        key = uuid4()
        self.assertIn("permission denied", self.call(key, role="authenticated", check=False).stderr)
        self.assertIn("PDF_INGEST_NOT_FOUND", self.call(key, actor=uuid4(), check=False).stderr)
        self.assertEqual(self.value(
            "SELECT has_table_privilege('service_role','pdf_ingest_receipts','SELECT');"
        ), "f")
        self.sql("UPDATE exam_sessions SET status='blueprinted';")
        self.assertEqual(self.call(key, DIGEST, QUESTIONS)["outcome"], "source_changed")


if __name__ == "__main__":
    unittest.main()
