"""Migration 042: press "Đã duyệt" again to take an approval back.

Opt in with RUN_POSTGRES_MIGRATION_TESTS=1:
    RUN_POSTGRES_MIGRATION_TESTS=1 python -m pytest backend/tests/migrations/test_review_unapprove_pg.py -v
"""

from __future__ import annotations

from uuid import uuid4

try:
    from tests.migrations import test_ext01_review_reasons_pg as base
except ImportError:  # pragma: no cover - direct pytest path
    import test_ext01_review_reasons_pg as base  # type: ignore[no-redef]

SID, QID = base.SID, base.QID


class ReviewUnapprovePgTests(base.Ext01ReviewReasonsPgTests):
    """Reuses the review fixture; only the tests below run here."""

    def setUp(self) -> None:
        super().setUp()
        self._apply_migrations(max_prefix="042")
        self._seed_session()

    def accept(self, action=None):
        return self.call_json(
            f"SELECT public.review_accept_question('{SID}', '{QID}', '{action or uuid4()}');"
        )

    def unapprove(self, action=None, *, actor=base.OWNER, role="authenticated", check=True):
        sql = f"SELECT public.review_unapprove_question('{SID}', '{QID}', '{action or uuid4()}');"
        if check:
            return self.call_json(sql, actor=actor, role=role)
        return self.call_raw(sql, actor=actor, role=role, check=False)

    def status(self) -> tuple[str, str]:
        q = self.value(f"SELECT status FROM public.version_questions WHERE id='{QID}';")
        s = self.value(f"SELECT status FROM public.exam_sessions WHERE id='{SID}';")
        return q.splitlines()[-1], s.splitlines()[-1]

    def test_unapprove_returns_question_to_review_and_session_to_generated(self):
        accepted = self.accept()
        self.assertEqual(accepted["question_status"], "approved")
        self.assertEqual(self.status(), ("approved", "reviewed"))

        receipt = self.unapprove()

        self.assertEqual(receipt["question_status"], "pending_review")
        self.assertEqual(receipt["question_id"], QID)
        self.assertEqual(receipt["session_status"], "generated")
        self.assertIs(receipt["replayed"], False)
        self.assertEqual(self.status(), ("pending_review", "generated"))
        self.assertEqual(self.value(
            f"SELECT count(*) FROM public.review_logs WHERE version_question_id='{QID}' AND action_type='UNAPPROVE';"
        ).splitlines()[-1], "1")

        # Approving again works as before.
        self.assertEqual(self.accept()["question_status"], "approved")
        self.assertEqual(self.status(), ("approved", "reviewed"))

    def test_same_action_key_replays_and_other_action_kind_conflicts(self):
        self.accept()
        key = uuid4()
        first = self.unapprove(key)
        again = self.unapprove(key)
        self.assertIs(again["replayed"], True)
        self.assertEqual(again["question_status"], first["question_status"])

        conflict = self.call_raw(
            f"SELECT public.review_accept_question('{SID}', '{QID}', '{key}');", check=False
        )
        self.assertNotEqual(conflict.returncode, 0)
        self.assertIn("REVIEW_IDEMPOTENCY_CONFLICT", conflict.stderr)

    def test_unapproving_a_pending_question_changes_nothing(self):
        before = self.status()
        receipt = self.unapprove()
        self.assertEqual(receipt["question_status"], "pending_review")
        self.assertEqual(self.status(), before)
        self.assertEqual(self.value(
            "SELECT count(*) FROM public.review_logs WHERE action_type='UNAPPROVE';"
        ).splitlines()[-1], "0")

    def test_locked_after_shuffle_and_after_approval(self):
        self.accept()
        version = self.value(
            f"SELECT id FROM public.exam_versions WHERE session_id='{SID}' LIMIT 1;"
        ).splitlines()[-1]
        self.sql(f"UPDATE public.exam_versions SET is_finalized=true WHERE id='{version}';")
        shuffled = self.unapprove(check=False)
        self.assertNotEqual(shuffled.returncode, 0)
        self.assertIn("REVIEW_POST_SHUFFLE_LOCKED", shuffled.stderr)

        self.sql(f"""
            UPDATE public.exam_versions SET is_finalized=false WHERE id='{version}';
            UPDATE public.exam_sessions SET status='approved', approved_at=now() WHERE id='{SID}';
        """)
        locked = self.unapprove(check=False)
        self.assertNotEqual(locked.returncode, 0)
        self.assertIn("REVIEW_LOCKED", locked.stderr)
        self.assertEqual(self.status()[0], "approved")

    def test_only_the_owner_can_unapprove(self):
        self.accept()
        other = self.unapprove(actor=str(uuid4()), check=False)
        self.assertNotEqual(other.returncode, 0)
        self.assertIn("REVIEW_NOT_FOUND", other.stderr)

        service = self.unapprove(role="service_role", check=False)
        self.assertNotEqual(service.returncode, 0)
        self.assertIn("permission denied", service.stderr)
        self.assertEqual(self.status()[0], "approved")


# Keep the inherited fixture tests in their own module.
for _name in [n for n in dir(base.Ext01ReviewReasonsPgTests) if n.startswith("test_")]:
    setattr(ReviewUnapprovePgTests, _name, None)
del _name
