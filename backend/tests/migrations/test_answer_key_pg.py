"""GET /answer-key on PostgreSQL15 with real RLS, the real Approve path and cutover.

Opt in RUN_POSTGRES_MIGRATION_TESTS=1. Reads go through SqlReadClient (one
authenticated connection per SELECT); provenance uses the service role, as in Export.
"""

import test_ext04_finalize_pg as ext04
from test_export_snapshot_pg import OTHER, OWNER, SqlReadClient

from app.models.schemas import ReviewDomainException
from app.services.exporter.answer_key import build_answer_key
from app.services.exporter.private_models import ExportFailure
from app.services.exporter.snapshot_adapter import load_export_source

SOURCE_KEYS = {1: "B", 2: "C", 3: "D"}


class AnswerKeyPostgresTests(ext04.TestExt04Finalize):
    def seed(self):
        super().seed()
        for no, key in SOURCE_KEYS.items():
            self.patch_source(f"correct_key='{key}'", no)

    def patch_source(self, assignment, question_no):
        """Fixture only: confirmed sources are frozen (ARTIFACT_SOURCE_LOCKED)."""
        self.sql(
            "ALTER TABLE source_questions DISABLE TRIGGER USER; "
            f"UPDATE source_questions SET {assignment} "
            f"WHERE session_id='{self.sid}' AND question_no={question_no}; "
            "ALTER TABLE source_questions ENABLE TRIGGER USER;"
        )

    def key(self, target, version_id=None, actor=OWNER):
        user_db = SqlReadClient(self, actor)
        provenance = SqlReadClient(self, role="service_role")

        def loader(sid, uid):
            return load_export_source(user_db, sid, uid, provenance_db=provenance)

        return build_answer_key(loader, user_db, self.sid, actor, target, version_id)

    def approved_ext_round(self):
        self.activate_cutover()
        receipt = self.commit_revision(self.preview().preview_revision)
        return {str(v.version_id): v.public_version_code for v in receipt.versions}

    def expected_display(self, version_id):
        (version,) = [v for v in self.expected["versions"] if v["id"] == version_id]
        return tuple((q["question_no"], q["correct_key"]) for q in version["questions"])

    def test_ext_round_serves_each_version_and_the_original(self):
        codes = self.approved_ext_round()
        self.assertEqual(len(codes), 2)
        for vid, code in codes.items():
            with self.subTest(code=code):
                key = self.key("version", vid)
                self.assertEqual((key.version_id, key.public_version_code), (vid, code))
                self.assertEqual(key.questions, self.expected_display(vid))
        original = self.key("original")
        self.assertEqual(original.questions, tuple(SOURCE_KEYS.items()))
        self.assertIsNone(original.public_version_code)

    def test_mvp_round_after_cutover_maps_exam_versions(self):
        self.approve()
        self.activate_cutover()
        for version in self.expected["versions"]:
            with self.subTest(code=version["version_code"]):
                key = self.key("version", version["id"])
                self.assertEqual(key.public_version_code, version["version_code"])
                self.assertEqual(key.questions, self.expected_display(version["id"]))
        self.assertEqual(self.key("original").questions, tuple(SOURCE_KEYS.items()))

    def test_foreign_owner_unapproved_and_unknown_version_fail_closed(self):
        self.activate_cutover()
        with self.assertRaises(ReviewDomainException):
            self.key("original")  # not approved yet
        self.approved_ext_round()
        with self.assertRaises(ReviewDomainException) as foreign:
            self.key("original", actor=OTHER)
        self.assertEqual(foreign.exception.status_code, 404)
        with self.assertRaises(ExportFailure) as unknown:
            self.key("version", "00000000-0000-0000-0000-00000000dead")
        self.assertEqual(unknown.exception.code, "ERR_EXPORT_VERSION_NOT_FOUND")

    def test_missing_source_key_is_unavailable(self):
        self.approved_ext_round()
        self.patch_source("has_missing_answer=true", 2)
        with self.assertRaises(ExportFailure) as err:
            self.key("original")
        self.assertEqual(err.exception.code, "ERR_EXPORT_ANSWER_KEY_UNAVAILABLE")


# Reuse the EXT-04 fixture only; its own cases run in test_ext04_finalize_pg.
for _name in dir(ext04.TestExt04Finalize):
    if _name.startswith("test_"):
        setattr(AnswerKeyPostgresTests, _name, None)
