"""Management name allocation on real PostgreSQL, including concurrent writers."""
import json
from concurrent.futures import ThreadPoolExecutor

import test_ext04_exam_bank_pg as bank_fixture
import test_ext04_finalize_pg as finalize_fixture
from test_export_snapshot_pg import OTHER, OWNER, auth
from test_ext04_delete_session_pg import SCHEMA_SQL


class TestExamNameAllocation(bank_fixture.TestExt04ExamBank):
    # Reuse provider installation and seed, without inheriting unrelated test cases.
    def setUp(self):
        super().setUp()
        self.migrate_bank()
        self.sql(SCHEMA_SQL.with_name("040_exam_display_name_allocation.sql").read_text(encoding="utf-8"))

    def create(self, name="Đề giữa kỳ", actor=OWNER, source="NULL"):
        title = "NULL" if name is None else "'" + name.replace("'", "''") + "'"
        result = json.loads(self.value(auth(actor) +
            f"SELECT public.ext04_create_draft({title}, 'Toán', 12, {source});"))
        return result["id"]

    def name(self, sid):
        return self.value(f"SELECT new_display_name FROM public.exam_bank_drafts WHERE session_id='{sid}'")

    def test_allocation_and_owner_scope(self):
        ids = [self.create() for _ in range(3)]
        self.assertEqual([self.name(s) for s in ids], ["Đề giữa kỳ", "Đề giữa kỳ (2)", "Đề giữa kỳ (3)"])
        self.assertEqual(self.name(self.create(actor=OTHER)), "Đề giữa kỳ")
        self.assertEqual(self.value(f"SELECT title FROM public.exam_sessions WHERE id='{ids[2]}'"), "Đề giữa kỳ")
        self.assertEqual(self.name(self.create("Same name")), "Same name (2)")
        self.assertEqual(self.name(self.create("ĐỀ GIỮA KỲ")), "ĐỀ GIỮA KỲ (4)")
        self.sql(f"DELETE FROM public.exam_sessions WHERE id='{ids[1]}'")
        self.assertEqual(self.name(ids[2]), "Đề giữa kỳ (3)")
        self.assertEqual(self.name(self.create()), "Đề giữa kỳ (2)")

    def test_rename_clone_reset_and_length(self):
        a, b = self.create(), self.create()
        def patch(sid, payload):
            return json.loads(self.value(auth() +
                f"SELECT public.ext04_patch_draft('{sid}', '{json.dumps(payload)}');"))
        self.assertEqual(patch(b, {"new_display_name": "Đề giữa kỳ (2)"})["new_display_name"], "Đề giữa kỳ (2)")
        self.assertEqual(patch(b, {"new_display_name": "Đề giữa kỳ"})["new_display_name"], "Đề giữa kỳ (2)")
        self.assertEqual(patch(b, {"new_display_name": None})["new_display_name"], "Đề giữa kỳ (2)")
        self.assertEqual(patch(b, {"new_tags": ["test"]})["new_display_name"], "Đề giữa kỳ (2)")
        self.assertEqual(self.name(self.create(name=None, source=f"'{a}'")), "Đề giữa kỳ (Bản sao)")
        self.assertEqual(self.name(self.create("Đề giữa kỳ (2)")), "Đề giữa kỳ (3)")
        long = "Á" * 255
        self.create(long)
        allocated = self.name(self.create(long))
        self.assertEqual(len(allocated), 255)
        self.assertTrue(allocated.endswith(" (2)"))

    def test_concurrent_create(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            ids = list(pool.map(lambda _: self.create("Concurrent"), range(2)))
        self.assertEqual({self.name(s) for s in ids}, {"Concurrent", "Concurrent (2)"})

    def test_unicode_and_mixed_create_rename(self):
        import unicodedata
        base = "Caf\u00e9"
        self.create(base)
        self.assertEqual(self.name(self.create(unicodedata.normalize("NFD", base))), base + " (2)")
        target = self.create("Before")
        def rename():
            self.sql(auth() + f"SELECT ext04_patch_draft('{target}', '{{\"new_display_name\":\"Race\"}}');")
            return target
        with ThreadPoolExecutor(max_workers=2) as pool:
            renamed = pool.submit(rename)
            created = pool.submit(self.create, "Race")
            ids = [renamed.result(), created.result()]
        self.assertEqual({self.name(s) for s in ids}, {"Race", "Race (2)"})

    def test_migration_preserves_rows_and_helper_is_private(self):
        before = self.value("SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM public.exam_bank_items b")
        self.sql(SCHEMA_SQL.with_name("040_exam_display_name_allocation.sql").read_text(encoding="utf-8"))
        self.assertEqual(before, self.value("SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM public.exam_bank_items b"))
        self.assertEqual(self.value("SELECT has_function_privilege('authenticated', 'public._ext04_allocate_display_name(uuid,text,uuid,uuid)', 'EXECUTE')"), "f")

    def test_bank_rename_and_reuse_replay(self):
        bank = self.value(f"SELECT bank_item_id FROM exam_bank_rounds WHERE session_id='{self.approved}'")
        self.create("Taken")
        result = json.loads(self.value(auth() +
            f"SELECT public.ext04_bank_patch('{bank}', '{{\"display_name\":\"Taken\"}}');"))
        self.assertEqual(result["display_name"], "Taken (2)")
        def reuse():
            return json.loads(self.value(auth() +
                f"SELECT public.reuse_session_source(NULL,'original',NULL,'shuffle_only','retry','{bank}');"))
        first, replay = reuse(), reuse()
        self.assertEqual(first["session_id"], replay["session_id"])
        self.assertTrue(replay["replayed"])
        self.assertEqual(self.name(first["session_id"]), "Same name (2)")
        self.assertEqual(self.value(f"SELECT source_bank_item_id FROM exam_bank_drafts WHERE session_id='{first['session_id']}'"), bank)
        self.assertEqual(self.value("SELECT count(*) FROM ext02_reuse_receipts"), "1")


class TestAllocatedFinalize(finalize_fixture.TestExt04Finalize):
    def setUp(self):
        super().setUp()
        self.sql(SCHEMA_SQL.with_name("040_exam_display_name_allocation.sql").read_text(encoding="utf-8"))

    def test_approval_preserves_allocated_name_and_print_title(self):
        self.activate_cutover()
        title = self.value(f"SELECT title FROM exam_sessions WHERE id='{self.sid}'")
        # Seed an independent draft with the requested management name.
        self.call("ext04_create_draft", p_title="Published", p_subject="Math", p_grade=12)
        state = self.call("ext04_patch_draft", p_session_id=self.sid,
                          p_patch={"new_display_name": "Published"})
        self.assertEqual(state["new_display_name"], "Published (2)")
        preview = self.preview()
        receipt = self.commit_revision(preview.preview_revision)
        self.assertEqual(self.value(f"SELECT display_name FROM exam_bank_items WHERE id='{receipt.bank_item_id}'"), "Published (2)")
        self.assertEqual(self.snapshot()["snapshot_payload"]["title"], title)


def load_tests(loader, tests, pattern):
    import unittest
    suite = unittest.TestSuite(TestExamNameAllocation(name) for name in TestExamNameAllocation.__dict__ if name.startswith("test_"))
    suite.addTests(loader.loadTestsFromTestCase(TestAllocatedFinalize))
    return suite
