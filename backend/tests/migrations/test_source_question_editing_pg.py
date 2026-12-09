"""SQE: real parent locks, source identity, solution preservation and ACL cutover."""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from test_review_rpcs import OWNER, SID, SOURCE, literal
from test_stage3_schema import ROOT, PostgresCase

EDIT = {'raw_content': 'Edited $x=2$', 'options': dict(zip('ABCD', '1234')), 'correct_key': 'B'}


class SourceQuestionEditingTests(PostgresCase):
    def setUp(self):
        super().setUp()
        for name in ('002_replace_source_questions_rpc.sql', '006_stage3_review_and_shuffle.sql',
                     '007_finalize_approve_session_rpc.sql', '008_finalize_persist_shuffle_rpc.sql',
                     '009_finalize_security_boundary.sql', '011_source_confirmation_revision.sql',
                     '013_source_freeze_guard.sql', '032_pdf_ingest_receipts.sql'):
            self.sql((ROOT / 'backend/migrations' / name).read_text(encoding='utf-8'))
        # Include independent column grants: table REVOKE alone is insufficient.
        self.sql('GRANT SELECT,INSERT,UPDATE,DELETE ON source_questions TO authenticated;'
                 'GRANT UPDATE(raw_content),INSERT(raw_content) ON source_questions TO authenticated;')
        self.sql((ROOT / 'backend/migrations/039_update_source_question_rpc.sql').read_text(encoding='utf-8'))
        self.revision = self.token()

    def token(self):
        return self.value(f"SELECT source_content_revision FROM exam_sessions WHERE id='{SID}';")

    def sql_call(self, name, args, *, role='service_role'):
        return (f"SET ROLE {role}; SET request.jwt.claim.role={literal(role)};"
                f"SET request.jwt.claim.sub={literal(OWNER)}; SELECT public.{name}({','.join(args)});")

    def edit_sql(self, payload=None, *, revision=None, warning=False, actor=OWNER, question=SOURCE):
        return self.sql_call('update_source_question', [literal(SID), literal(actor), literal(question),
            literal(revision or self.revision), literal(json.dumps(payload or EDIT)), str(warning).lower()])

    def fence_sql(self, revision=None):
        return self.sql_call('fence_source_write', [literal(SID), literal(OWNER), literal(revision or self.revision)])

    def replace_sql(self, revision=None):
        questions = [{'question_no': 9, **EDIT, 'solution_md': 'Original solution'}]
        return self.sql_call('replace_source_questions', [literal(SID), literal(OWNER),
            literal(revision or self.revision), literal(json.dumps(questions))])

    def confirm_sql(self):
        payload = self.value("SELECT jsonb_agg(jsonb_build_object('source_question_id',q.id,"
            "'source_revision_id',gen_random_uuid(),'source_fingerprint',repeat('a',64),"
            "'confirmed_input',public._artifact_source_input(q))) FROM source_questions q;")
        return self.sql_call('confirm_source_artifacts', [literal(SID), literal(OWNER), literal(uuid4()),
            literal(self.revision) + '::uuid', literal(payload)])

    def result(self, sql):
        return json.loads(self.sql(sql).stdout.strip().splitlines()[-1])

    def test_exact_solution_and_identity_preservation(self):
        for solution in (None, '', '  Historical\r\nMarkdown  ', r'$\frac{1}{2}$'):
            with self.subTest(solution=solution):
                self.sql(f"UPDATE source_questions SET solution_md={'NULL' if solution is None else literal(solution)};")
                before = self.value('SELECT to_jsonb(q) FROM source_questions q;')
                self.revision = self.token()
                result = self.result(self.edit_sql({**EDIT, 'raw_content': 'Edit ' + str(uuid4())}))
                old, new = json.loads(before), result['question']
                for field in ('id', 'session_id', 'question_no', 'created_at', 'solution_md'):
                    self.assertEqual(new[field], old[field])
                self.assertNotEqual(result['source_revision'], self.revision)
                self.assertEqual(self.value('SELECT count(*) FROM source_questions;'), '1')

    def test_noop_array_preserves_representation_timestamps_and_stale_noop_rejected(self):
        same = {'raw_content': 'Source', 'options': dict(zip('ABCD', '1234')), 'correct_key': 'A'}
        before = self.value('SELECT to_jsonb(q) FROM source_questions q;')
        result = self.result(self.edit_sql(same))
        self.assertEqual(result['source_revision'], self.revision)
        self.assertEqual(json.loads(before), result['question'])
        self.assertIsInstance(result['question']['options'], list)
        self.result(self.fence_sql())
        self.assert_sql_fails(self.edit_sql(same), 'ERR_SOURCE_REVISION_CONFLICT')

    def test_warning_or_missing_answer_and_other_row(self):
        self.sql(f"INSERT INTO source_questions(session_id,question_no,raw_content,options,correct_key) "
                 f"VALUES('{SID}',11,'Other','{{}}','A');"
                 "UPDATE source_questions SET has_missing_answer=true,has_security_warning=true "
                 f"WHERE id='{SOURCE}';")
        other = self.value(f"SELECT to_jsonb(q) FROM source_questions q WHERE id<>'{SOURCE}';")
        self.revision = self.token()
        row = self.result(self.edit_sql())['question']
        self.assertTrue(row['has_security_warning'])
        self.assertFalse(row['has_missing_answer'])
        self.assertEqual(other, self.value(f"SELECT to_jsonb(q) FROM source_questions q WHERE id<>'{SOURCE}';"))

    def test_warning_only_update_keeps_legacy_option_representation(self):
        same = {'raw_content': 'Source', 'options': dict(zip('ABCD', '1234')), 'correct_key': 'A'}
        before = json.loads(self.value('SELECT to_jsonb(q) FROM source_questions q;'))
        result = self.result(self.edit_sql(same, warning=True))
        self.assertTrue(result['question']['has_security_warning'])
        self.assertEqual(result['question']['options'], before['options'])
        self.assertNotEqual(result['source_revision'], self.revision)
        for key in ('solution_md', 'raw_content', 'correct_key', 'id', 'question_no'):
            self.assertEqual(result['question'][key], before[key])

    def test_invalid_payload_owner_pairing_and_rollback(self):
        before = self.value('SELECT to_jsonb(q) FROM source_questions q;')
        for forbidden in ('solution_md', 'question_no', 'has_security_warning', 'id'):
            self.assert_sql_fails(self.edit_sql({**EDIT, forbidden: None}), 'SOURCE_EDIT_INVALID')
        for bad in ({**EDIT, 'raw_content': ''}, {**EDIT, 'options': {'A': '1'}},
                    {**EDIT, 'correct_key': 'E'}, {**EDIT, 'options': {**EDIT['options'], 'A': 4}}):
            self.assert_sql_fails(self.edit_sql(bad), 'SOURCE_EDIT_INVALID')
        self.assert_sql_fails(self.edit_sql(actor=str(uuid4())), 'ARTIFACT_NOT_FOUND')
        self.assert_sql_fails(self.edit_sql(question=str(uuid4())), 'ARTIFACT_NOT_FOUND')
        self.assertEqual(self.token(), self.revision)
        self.assertEqual(before, self.value('SELECT to_jsonb(q) FROM source_questions q;'))

    def test_fence_never_arrived_repeated_and_frozen(self):
        before = self.value('SELECT to_jsonb(q) FROM source_questions q;')
        first = self.result(self.fence_sql())
        self.assertEqual(first['outcome'], 'fenced')
        self.assertEqual(self.result(self.fence_sql())['outcome'], 'revision_advanced')
        self.assertEqual(self.token(), first['source_revision'])
        self.assertEqual(before, self.value('SELECT to_jsonb(q) FROM source_questions q;'))
        self.assert_sql_fails(self.edit_sql(), 'ERR_SOURCE_REVISION_CONFLICT')
        self.sql("UPDATE exam_sessions SET status='blueprinted';")
        self.assertEqual(self.result(self.fence_sql())['outcome'], 'source_locked')
        self.assert_sql_fails(self.edit_sql(revision=self.token()), 'ARTIFACT_SOURCE_LOCKED')

    def test_acl_and_nested_pdf_helper(self):
        for role in ('anon', 'authenticated'):
            for privilege in ('INSERT', 'UPDATE', 'DELETE'):
                self.assertEqual(self.value(f"SELECT has_table_privilege('{role}','source_questions','{privilege}');"), 'f')
            self.assertEqual(self.value(f"SELECT has_any_column_privilege('{role}','source_questions','INSERT,UPDATE');"), 'f')
            self.assert_sql_fails(self.edit_sql().replace('SET ROLE service_role', f'SET ROLE {role}'),
                                  'permission denied for function update_source_question')
        self.assertEqual(self.value("SELECT has_table_privilege('authenticated','source_questions','SELECT');"), 't')
        self.assert_sql_fails(self.sql_call('replace_source_questions', [literal(SID), "'[]'::jsonb"]),
                              'permission denied for function replace_source_questions')
        questions = [{'question_no': 1, **EDIT}]
        pdf = self.sql_call('apply_pdf_ingest', [literal(SID), literal(OWNER), literal(uuid4()),
            literal(self.revision), literal('a'*64), literal(json.dumps(questions))])
        self.assertEqual(self.result(pdf)['outcome'], 'committed')

    def test_replacement_authoritative_snapshot_and_solution(self):
        result = self.result(self.replace_sql())
        self.assertEqual(result['source_revision'], self.token())
        self.assertNotEqual(result['questions'][0]['id'], SOURCE)
        self.assertEqual(result['questions'][0]['solution_md'], 'Original solution')
        self.assert_sql_fails(self.replace_sql(), 'ERR_SOURCE_REVISION_CONFLICT')

    def race(self, first, second):
        # Observe the lock-holder in pg_sleep before launching its waiter.
        holder = "SET application_name='sqe_holder'; BEGIN;" + first + 'SELECT pg_sleep(0.5); COMMIT;'
        with ThreadPoolExecutor(max_workers=2) as pool:
            task = pool.submit(self.sql, holder, check=False)
            for _ in range(100):
                if self.value("SELECT count(*) FROM pg_stat_activity WHERE application_name='sqe_holder' AND wait_event='PgSleep';") == '1':
                    break
                time.sleep(0.01)
            else:
                self.fail('Lock holder was not observed')
            waiter = pool.submit(self.sql, second, check=False)
            return task.result(), waiter.result()

    def test_fence_and_late_writes_both_orders(self):
        for writer in ('edit', 'replace'):
            for fence_first in (True, False):
                with self.subTest(writer=writer, fence_first=fence_first):
                    self.revision = self.token()
                    write = self.edit_sql({**EDIT, 'raw_content': str(uuid4())}) if writer == 'edit' else self.replace_sql()
                    first, second = self.race(*( (self.fence_sql(), write) if fence_first else (write, self.fence_sql()) ))
                    self.assertEqual(first.returncode, 0, first.stderr)
                    if fence_first:
                        self.assertIn('ERR_SOURCE_REVISION_CONFLICT', second.stderr)
                    else:
                        self.assertEqual(second.returncode, 0, second.stderr)
                        self.assertIn('revision_advanced', second.stdout)

    def test_edit_replacement_pdf_confirm_both_lock_orders(self):
        for other in ('edit', 'replace', 'pdf', 'confirm'):
            for edit_first in (True, False):
                with self.subTest(other=other, edit_first=edit_first):
                    # Independent DB per combination because confirmation freezes it.
                    self.setUp()
                    edit = self.edit_sql()
                    alternatives = {'edit': self.edit_sql({**EDIT, 'raw_content': 'Other edit'}),
                        'replace': self.replace_sql(), 'confirm': self.confirm_sql(),
                        'pdf': self.sql_call('apply_pdf_ingest', [literal(SID),literal(OWNER),literal(uuid4()),
                            literal(self.revision),literal('b'*64),literal(json.dumps([{'question_no':9,**EDIT}]))])}
                    first, second = self.race(*( (edit,alternatives[other]) if edit_first else (alternatives[other],edit) ))
                    self.assertEqual(first.returncode, 0, first.stderr)
                    if other == 'pdf' and edit_first:
                        self.assertIn('source_changed', second.stdout)
                    else:
                        self.assertNotEqual(second.returncode, 0)
                        self.assertTrue(any(code in second.stderr for code in
                            ('ERR_SOURCE_REVISION_CONFLICT','ARTIFACT_SOURCE_LOCKED','ARTIFACT_STALE')), second.stderr)
