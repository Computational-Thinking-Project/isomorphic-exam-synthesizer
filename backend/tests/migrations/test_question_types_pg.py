"""Migration 043 on the full chain: answer shapes and Python/SQL source parity."""

import json
from uuid import uuid4

from test_stage3_schema import BOOTSTRAP, ROOT, PostgresCase

from app.models.question_type import is_valid_answer
from app.models.schemas import SourceQuestion
from app.services.blueprint.adapters import source_to_item

MIGRATION = ROOT / "backend/migrations/043_question_types.sql"
LIMIT = ROOT / "backend/migrations/044_exam_structure_limit.sql"
PATCHED = 11


def quoted(value):
    return "'" + json.dumps(value, ensure_ascii=False).replace("'", "''") + "'::jsonb"


class QuestionTypesPostgres(PostgresCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.db = "qtypes_" + uuid4().hex
        cls.run_docker("exec", cls.container, "createdb", "-U", "postgres", cls.db)
        cls.sql(BOOTSTRAP + (ROOT / "backend/scripts/schema.sql").read_text(encoding="utf-8"))
        cls.sql("GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;"
                "GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;")
        cls.sql("\n".join(path.read_text(encoding="utf-8-sig")
                          for path in sorted((ROOT / "backend/migrations").glob("*.sql"))))

    def setUp(self):
        pass  # Every test only reads (or replays the migration on) the class database.

    def test_replay_keeps_every_function(self):
        query = ("SELECT md5(string_agg(pg_get_functiondef(oid),'' ORDER BY oid::regprocedure::text)) "
                 "FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f';")
        before = self.value(query)
        self.sql(MIGRATION.read_text(encoding="utf-8") + LIMIT.read_text(encoding="utf-8"))
        assert self.value(query) == before
        assert self.value("SELECT count(*) FROM pg_proc WHERE prosrc LIKE '%question types (043)%';") == str(PATCHED)
        assert self.value("SELECT count(*) FROM pg_proc WHERE proname IN ('_qtypes_patch','_limit_patch');") == "0"

    def test_every_question_limit_is_38(self):
        assert self.value(
            "SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace "
            "AND prosrc ~ 'BETWEEN 1 AND 20\\M|1-20 questions';") == "0"
        assert self.value(
            "SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace "
            "AND prosrc ~ 'BETWEEN 1 AND 38\\M';") == "9"
        assert self.value(
            "SELECT count(*) FROM pg_constraint WHERE pg_get_constraintdef(oid) ~ '<= 38';") == "2"

    def test_answer_rules_match_python(self):
        four, labelled = ["1", "2", "3", "4"], {"A": "1", "B": "2", "C": "3", "D": "4"}
        keys = ["A", "D", "E", "TTFT", "FFFF", "TTF", "ttff", "-1,5", "0,50", "1234", "-12,5", "007",
                "-0", "-0,0", "1/3", ",5", "5,", ""]
        cases = [(options, key) for options in ([], {}, four, labelled, four[:3]) for key in keys]
        # psql runs in a container; one query keeps the comparison fast.
        actual = json.loads(self.value(
            "SELECT jsonb_agg(public._question_answer_valid(c->0, c->>1) ORDER BY n) "
            f"FROM jsonb_array_elements({quoted(cases)}) WITH ORDINALITY AS t(c,n);"))
        assert actual == [is_valid_answer(options, key) for options, key in cases]

    def test_confirmed_input_matches_python(self):
        """confirm_source_artifacts compares this value with what the backend sends."""
        for stored, expected, key in (({"A": "1", "B": "2", "C": "3", "D": "4"}, ["1", "2", "3", "4"], "B"),
                                      ({"A": "p", "B": "q", "C": "r", "D": "s"}, ["p", "q", "r", "s"], "TFFT"),
                                      ({}, [], "-1,5"), ([], [], "20")):
            with self.subTest(key=key):
                row = {"id": str(uuid4()), "raw_content": "Tính $x$.", "options": stored, "correct_key": key}
                actual = json.loads(self.value(
                    "SELECT public._artifact_source_input(jsonb_populate_record("
                    f"NULL::public.source_questions, {quoted(row)}));"))
                assert actual == {"id": row["id"], "question_text": "Tính $x$.", "options": expected,
                                  "correct_answer": key, "solution": ""}

    def test_source_items_match_python(self):
        for options, key in ((["1", "2", "3", "4"], "B"), (["p", "q", "r", "s"], "TFFT"),
                             (["p", "q", "r", "s"], "FFFF"), ([], "-1,5")):
            with self.subTest(key=key):
                value = {"id": str(uuid4()), "question_text": "Cho hàm số $y=x^2$.", "options": options,
                         "correct_answer": key, "solution": "Ta có $y'=2x$."}
                actual = json.loads(self.value(f"SELECT public._generation_source_item({quoted(value)});"))
                assert actual == source_to_item(SourceQuestion(**value))
