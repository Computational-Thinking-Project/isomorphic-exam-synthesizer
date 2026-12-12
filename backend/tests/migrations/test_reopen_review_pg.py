"""Migration 041: go back from the preview step to review before approval."""

import json

from test_export_snapshot_pg import (
    OTHER,
    OWNER,
    ROOT,
    ExportSnapshotPostgresFixture,
    auth,
)

MIGRATION = ROOT / "backend/migrations/041_reopen_review_after_shuffle.sql"


class TestReopenReviewAfterShuffle(ExportSnapshotPostgresFixture):
    def install_migrations(self):
        super().install_migrations()
        self.sql(MIGRATION.read_text(encoding="utf-8"))

    def reopen(self, actor=OWNER, role="service_role", check=True):
        return self.sql(
            auth(actor, role) + f"SELECT finalize_reopen_review('{self.sid}','{actor}');",
            check=check,
        )

    def receipt(self, actor=OWNER):
        result = self.reopen(actor)
        return json.loads(result.stdout.strip().splitlines()[-1])

    def shuffled(self) -> bool:
        return self.value(f"""
            SELECT EXISTS (SELECT 1 FROM exam_versions v WHERE v.session_id='{self.sid}'
              AND (v.is_finalized OR EXISTS (SELECT 1 FROM answer_keys k WHERE k.version_id=v.id)));
        """).strip().splitlines()[-1] == "t"

    def test_reopen_undoes_shuffle_and_restores_canonical_display(self):
        self.assertTrue(self.shuffled())
        # Simulate an option shuffle so display fields differ from canonical ones.
        self.sql(f"""
            UPDATE version_questions q SET question_no=q.question_no+100,
              options='["x","y","z","w"]', correct_key='D', solution_md='shuffled'
            FROM exam_versions v WHERE q.version_id=v.id AND v.session_id='{self.sid}';
        """)

        receipt = self.receipt()

        self.assertEqual(receipt["session_id"], self.sid)
        self.assertIs(receipt["reopened"], True)
        self.assertFalse(self.shuffled())
        self.assertEqual(self.value(f"""
            SELECT count(*) FROM version_questions q JOIN exam_versions v ON v.id=q.version_id
            WHERE v.session_id='{self.sid}' AND q.is_current AND (
              q.question_no IS DISTINCT FROM q.canonical_question_no
              OR q.options IS DISTINCT FROM q.canonical_options
              OR q.correct_key IS DISTINCT FROM q.canonical_correct_key
              OR q.solution_md IS DISTINCT FROM q.canonical_solution_md);
        """).strip().splitlines()[-1], "0")
        self.assertEqual(self.value(f"""
            SELECT count(*) FROM exam_versions WHERE session_id='{self.sid}'
              AND (shuffle_seed IS NOT NULL OR permutations IS NOT NULL);
        """).strip().splitlines()[-1], "0")
        self.assertEqual(
            self.value(f"SELECT status FROM exam_sessions WHERE id='{self.sid}';").strip().splitlines()[-1],
            "reviewed",
        )

        # Entering the preview again shuffles from the same canonical content.
        self.shuffle()
        self.assertTrue(self.shuffled())

    def test_repeat_call_is_a_no_op(self):
        self.assertIs(self.receipt()["reopened"], True)
        self.assertIs(self.receipt()["reopened"], False)
        self.assertFalse(self.shuffled())

    def test_approved_session_stays_locked(self):
        self.approve()
        result = self.reopen(check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ERR_SESSION_LOCKED", result.stderr)
        self.assertTrue(self.shuffled())

    def test_only_the_owner_through_the_service_role(self):
        other = self.reopen(OTHER, check=False)
        self.assertNotEqual(other.returncode, 0)
        self.assertIn("ERR_UNAUTHORIZED", other.stderr)

        direct = self.reopen(OWNER, role="authenticated", check=False)
        self.assertNotEqual(direct.returncode, 0)
        self.assertIn("permission denied", direct.stderr)
        self.assertTrue(self.shuffled())
