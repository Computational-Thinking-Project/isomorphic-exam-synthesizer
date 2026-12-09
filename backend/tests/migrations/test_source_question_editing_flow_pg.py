"""SQE HTTP -> real SQL -> persisted confirmation and canonical input.

Only JWT verification and the LLM boundary are injected. All source, clone,
reuse, artifact, ownership and cleanup operations execute the actual SQL/ACL.
Opt in with RUN_POSTGRES_MIGRATION_TESTS=1; the database has no network access.
"""

import importlib.util
import io
import json
import re
import subprocess
from contextlib import asynccontextmanager, contextmanager
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import test_ext04_delete_session_pg as ext04_fixture
import test_review_rpcs as review_rpc_fixtures
from docx import Document
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError
from sql_client_fixture import SqlClient
from test_ext04_delete_session_pg import install_provider_schema
from test_review_rpcs import OWNER, literal
from test_stage3_schema import ROOT, PostgresCase

from app.api.dependencies import get_current_user, get_service_db, get_user_db
from app.api.routes import source_artifacts
from app.core.config import settings
from app.main import app
from app.models.schemas import CurrentUser
from app.services.parser.pdf_parser import inspect_pdf


class CapturingBlueprints:
    def __init__(self):
        self.items = []

    async def extract_confirmed(self, items, **kwargs):
        self.items.extend(deepcopy(items))
        # Stop at the offline model boundary. Claim/failure still use real SQL.
        return [{"error": "OFFLINE_CAPTURE"}], {}


@asynccontextmanager
async def offline_lifespan(_app):
    # Exclude unrelated global recovery/AI runtime startup from this SQL flow.
    yield


def identifier(value):
    assert re.fullmatch(r"[a-z_][a-z_0-9]*", value), value
    return value


def pinned_git_output(*args):
    # Explicit stdin also supports Python3.14 on Windows in a noninteractive host.
    result = subprocess.run(["git", *args], cwd=ROOT, stdin=subprocess.DEVNULL,
                            capture_output=True, text=True, encoding="utf-8-sig", check=True, timeout=20)
    return result.stdout.replace("\ufeff", "")


def sql_value(value):
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str) and ("\r" in value or "\n" in value):
        # subprocess text-mode stdin expands LF on Windows. JSON escaping keeps
        # historical CR/LF bytes intact instead of seeding an extra carriage return.
        return "(" + literal(json.dumps(value)) + "::jsonb #>> '{}')"
    return literal(json.dumps(value) if isinstance(value, (dict, list)) else value)


class FlowSqlClient(SqlClient):
    """Transport adapter preserving roles, booleans and actual SQLSTATE errors."""

    def __init__(self, case, worker=False, actor=OWNER):
        super().__init__(case, worker)
        self.actor = actor

    def execute(self, sql):
        result = self.case.sql(
            "\\set VERBOSITY verbose\n"
            + review_rpc_fixtures.ReviewRpcTests.auth("service_role" if self.worker else "authenticated", self.actor)
            + sql,
            check=False,
        )
        if result.returncode:
            error = re.search(r"ERROR:\s+([A-Z0-9]{5}):\s*([^\n]+)", result.stderr)
            if error is None:
                raise AssertionError("SQL adapter could not classify the PostgreSQL failure")
            raise APIError({"code": error[1], "message": error[2], "details": None, "hint": None})
        output = result.stdout.strip()
        return SimpleNamespace(data=json.loads(output.splitlines()[-1]) if output else None)

    def rpc(self, name, params):
        self.calls.append((name, deepcopy(params)))
        args = ",".join(f"{identifier(key)}=>{sql_value(value)}" for key, value in params.items())
        return SimpleNamespace(execute=lambda: self.execute(f"SELECT public.{identifier(name)}({args});"))

    def table(self, name):
        client = self
        table_name = identifier(name)

        class Query:
            def __init__(self):
                self.filters, self.columns, self.payload = [], "*", None

            def select(self, columns="*", **kwargs):
                self.columns = "*" if columns == "*" else ",".join(identifier(key) for key in columns.split(","))
                return self

            def eq(self, key, value):
                self.filters.append(f"{identifier(key)}={sql_value(value)}")
                return self

            def in_(self, key, values):
                self.filters.append(f"{identifier(key)} IN ({','.join(sql_value(value) for value in values)})")
                return self

            def order(self, *args, **kwargs):
                return self

            def limit(self, *args):
                return self

            def insert(self, payload):
                self.payload = payload
                return self

            def execute(self):
                client.calls.append((table_name, deepcopy(self.payload)))
                if self.payload is not None:
                    keys = ",".join(identifier(key) for key in self.payload)
                    values = ",".join(sql_value(value) for value in self.payload.values())
                    return client.execute(f"WITH inserted AS (INSERT INTO public.{table_name}({keys}) "
                        f"VALUES({values}) RETURNING *) SELECT jsonb_agg(to_jsonb(t)) FROM inserted t;")
                where = " AND ".join(self.filters) or "true"
                return client.execute("SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) FROM "
                    f"(SELECT {self.columns} FROM public.{table_name} WHERE {where}) t;")

        return Query()


class SourceQuestionEditingFlowTests(PostgresCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.template_db = "sqe_flow_template_" + uuid4().hex
        cls.run_docker("exec", cls.container, "createdb", "-U", "postgres", cls.template_db)
        # Same immutable provider history as the existing EXT-04 fixture; current
        # local migrations 030..039 finish the cutover, with SQE applied last.
        with patch.object(ext04_fixture, "git_output", new=pinned_git_output):
            install_provider_schema(cls.sql, db=cls.template_db)
        later = sorted(path for path in (ROOT / "backend/migrations").glob("*.sql")
                       if "030" <= path.name.split("_", 1)[0] <= "039")
        cls.sql("\n".join(path.read_text(encoding="utf-8") for path in later), db=cls.template_db)

    def setUp(self):
        type(self).db = "sqe_flow_" + uuid4().hex
        self.run_docker("exec", self.container, "createdb", "-U", "postgres", "-T", self.template_db, self.db)
        self.sql(f"INSERT INTO auth.users(id,email) VALUES('{OWNER}','fixture@example.invalid');"
                 f"INSERT INTO public.users(id,email) VALUES('{OWNER}','fixture@example.invalid') ON CONFLICT DO NOTHING;")
        self.owner, self.worker = FlowSqlClient(self), FlowSqlClient(self, True)

    @contextmanager
    def api(self, *, ext04=True, blueprints=None, pdf_gateway=None):
        previous = app.dependency_overrides.copy()
        app.dependency_overrides.update({
            get_current_user: lambda: CurrentUser(id=OWNER, email="fixture@example.invalid", access_token="fixture"),
            get_user_db: lambda: self.owner, get_service_db: lambda: self.worker,
        })
        try:
            if hasattr(app.state, "limiter"):
                app.state.limiter._storage.reset()
            gateway = pdf_gateway or SimpleNamespace(generate_content=AsyncMock(
                side_effect=AssertionError("Unexpected model request")))
            with patch.object(settings, "EXT04_REHEARSAL_ENABLED", ext04), \
                 patch.object(source_artifacts, "blueprint_service", return_value=blueprints), \
                 patch.object(app.router, "lifespan_context", new=offline_lifespan), \
                 patch.object(app.state, "ai_services", SimpleNamespace(gateway=gateway), create=True), \
                 TestClient(app) as client:
                yield client
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)

    def source(self, solution=None, *, number=1, warning=False):
        session, question = str(uuid4()), str(uuid4())
        self.sql(f"INSERT INTO exam_sessions(id,user_id,title) VALUES('{session}','{OWNER}','SQE fixture');"
            "INSERT INTO source_questions(id,session_id,question_no,raw_content,options,correct_key,solution_md,has_security_warning) "
            f"VALUES('{question}','{session}',{number},'Source $1+1$','[\"1\",\"2\",\"3\",\"4\"]','A',"
            f"{sql_value(solution)},{sql_value(warning)});"
            f"INSERT INTO question_blueprints(source_question_id,confirmed_at) VALUES('{question}',now());")
        return session, question

    def rows(self, session):
        return json.loads(self.value("SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY question_no),'[]') "
            f"FROM source_questions q WHERE session_id='{session}';"))

    def token(self, session):
        return self.value(f"SELECT source_content_revision FROM exam_sessions WHERE id='{session}';")

    def edit(self, client, session, question, revision):
        return client.patch(f"/api/sessions/{session}/source-questions/{question}", json={
            "source_revision": revision, "raw_content": "\ufeffEdited e\u0301\r\n  $2+2$.",
            "options": {"A": "1", "B": "4", "C": "3", "D": "2"}, "correct_key": "B",
        })

    def test_edit_reload_confirm_captures_exact_persisted_input_and_freezes_source(self):
        for solution in (None, "", "Historical\r\ne\u0301", r"Historical $\frac{1}$"):
            with self.subTest(solution=solution):
                session, question = self.source(solution, warning=True)
                before = self.rows(session)[0]
                blueprints = CapturingBlueprints()
                captured = blueprints.items
                with self.api(blueprints=blueprints) as client:
                    with patch("starlette.background.BackgroundTasks.add_task") as schedule:
                        saved = self.edit(client, session, question, self.token(session))
                        self.assertEqual(saved.status_code, 200, saved.text)
                        schedule.assert_not_called()
                    self.assertEqual(captured, [])
                    persisted = self.rows(session)[0]
                    for key in ("id", "session_id", "question_no", "solution_md", "created_at"):
                        self.assertEqual(persisted[key], before[key])
                    self.assertTrue(persisted["has_security_warning"])
                    self.assertEqual(persisted["raw_content"], "Edited é\n  $2+2$.")
                    self.assertEqual(self.value(f"SELECT confirmed_at IS NULL FROM question_blueprints WHERE source_question_id='{question}';"), "t")
                    reloaded = client.get(f"/api/sessions/{session}")
                    self.assertEqual(reloaded.status_code, 200, reloaded.text)
                    self.assertEqual(reloaded.json()["source_questions"], [persisted])
                    self.assertEqual(reloaded.json()["source_revision"], saved.json()["source_revision"])
                    confirmed = client.post(f"/api/sessions/{session}/confirm-source",
                        headers={"Idempotency-Key": str(uuid4())}, json={"source_revision": saved.json()["source_revision"]})
                    self.assertEqual(confirmed.status_code, 200, confirmed.text)
                    self.assertEqual(len(captured), 1)
                    canonical = captured[0]["source"]
                    self.assertEqual(canonical["content"][0]["text"], persisted["raw_content"])
                    self.assertEqual([option["content"][0]["text"] for option in canonical["options"]],
                                     [persisted["options"][key] for key in "ABCD"])
                    self.assertTrue(canonical["supplied_answer"]["option_ids"][0].endswith(".B"))
                    self.assertEqual(canonical["supplied_solution"],
                        [{"id": canonical["question_id"] + ".solution", "type": "text", "text": solution}]
                        if solution and solution.strip() else None)
                    confirmed_input = json.loads(self.value("SELECT confirmed_input FROM source_artifact_revisions "
                        f"WHERE source_question_id='{question}' ORDER BY source_revision_id LIMIT 1;"))
                    self.assertEqual(confirmed_input["solution"], "" if solution is None else solution)
                    self.assertEqual(confirmed_input["question_text"], persisted["raw_content"])
                    locked = self.edit(client, session, question, saved.json()["source_revision"])
                    self.assertEqual(locked.status_code, 409, locked.text)
                    fence = client.post(f"/api/sessions/{session}/source-writes/reconcile",
                        json={"source_revision": saved.json()["source_revision"]})
                    self.assertEqual(fence.status_code, 200, fence.text)
                    self.assertEqual(fence.json()["outcome"], "source_locked")
                    self.assertEqual(self.rows(session), [persisted])

    def test_supported_ingestion_origins_edit_reload_and_confirm_persisted_input(self):
        # Import fixture helpers by module object, without importing test classes
        # into this module's collection namespace.
        spec = importlib.util.spec_from_file_location("sqe_pdf_fixtures", ROOT / "backend/tests/test_pdf_parser.py")
        pdf_fixtures = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pdf_fixtures)
        markdown = "Câu 1: Tính $1+1$.\nA. 1\nB. 2\nC. 3\nD. 4\nBẢNG ĐÁP ÁN:\n1.B"
        latex = ("\\textbf{Câu 1:} Tính $1+1$.\n\\begin{enumerate}\n"
                 "\\item 1\n\\item 2\n\\item 3\n\\item 4\n\\end{enumerate}\nBẢNG ĐÁP ÁN:\n1.B")
        document = Document()
        for line in markdown.splitlines():
            document.add_paragraph(line)
        buffer = io.BytesIO()
        document.save(buffer)
        pdf_bytes = pdf_fixtures.make_pdf(pages=2)
        for origin in ("text", "md", "tex", "docx", "pdf"):
            with self.subTest(origin=origin):
                session = str(uuid4())
                self.sql(f"INSERT INTO exam_sessions(id,user_id,title) VALUES('{session}','{OWNER}','Origin {origin}');")
                initial = self.token(session)
                model_calls = []
                async def pdf_model(**kwargs):
                    await kwargs["context"].reserve_request()
                    model_calls.append(kwargs)
                    payload = pdf_fixtures.extraction()
                    payload["questions"][0]["solution_md"] = "PDF historical solution"
                    return pdf_fixtures.provider_response(json.dumps(payload))
                blueprints = CapturingBlueprints()
                operation = str(uuid4())
                with self.api(blueprints=blueprints, pdf_gateway=SimpleNamespace(generate_content=pdf_model)) as client:
                    if origin == "pdf":
                        # The real worker pool belongs to this TestClient's loop.
                        # Warm only its startup; the HTTP request retains its3s
                        # inspection budget and executes inspect_pdf again.
                        from anyio.to_process import run_sync
                        async def warm_inspector():
                            return await run_sync(inspect_pdf, pdf_bytes, cancellable=True)
                        self.assertEqual(client.portal.call(warm_inspector), 2)
                    def request_ingest():
                        if origin == "text":
                            return client.post(f"/api/sessions/{session}/ingest-text",
                                json={"raw_text": markdown, "source_revision": initial})
                        data, mime = {
                            "md": (markdown.encode(), "text/markdown"),
                            "tex": (latex.encode(), "application/x-tex"),
                            "docx": (buffer.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
                            "pdf": (pdf_bytes, "application/pdf"),
                        }[origin]
                        return client.post(f"/api/sessions/{session}/ingest-file",
                            data={"source_revision": initial}, files={"file": (f"source.{origin}", data, mime)},
                            headers={"Idempotency-Key": operation} if origin == "pdf" else {})
                    with patch("app.api.routes.sessions.upload_exam_file_to_storage", new_callable=AsyncMock) as archive, \
                         patch("starlette.background.BackgroundTasks.add_task") as schedule:
                        imported = request_ingest()
                        self.assertEqual(imported.status_code, 200, imported.text)
                        revision = imported.json()["source_revision"]
                        self.assertNotEqual(revision, initial)
                        ingested = self.rows(session)
                        self.assertEqual(imported.json()["questions"], ingested)
                        self.assertEqual(len(ingested), 1)
                        self.assertFalse(ingested[0]["has_missing_answer"])
                        question = ingested[0]["id"]
                        self.assertEqual(archive.await_count, int(origin != "text"))
                        if origin == "pdf":
                            receipt = json.loads(self.value("SELECT to_jsonb(r) FROM pdf_ingest_receipts r "
                                f"WHERE session_id='{session}' AND operation_id='{operation}';"))
                            self.assertEqual(receipt["committed_revision"], revision)
                            self.assertEqual(receipt["question_count"], 1)
                        edited = self.edit(client, session, question, revision)
                        self.assertEqual(edited.status_code, 200, edited.text)
                        persisted = self.rows(session)[0]
                        late = request_ingest()
                        self.assertEqual(late.status_code, 409, late.text)
                        self.assertEqual(self.rows(session), [persisted])
                        self.assertEqual(archive.await_count, int(origin != "text"))
                        self.assertEqual(len(model_calls), int(origin == "pdf"))
                        schedule.assert_not_called()
                    persisted = self.rows(session)[0]
                    self.assertEqual(persisted["solution_md"], ingested[0]["solution_md"])
                    self.assertEqual(persisted["id"], question)
                    reloaded = client.get(f"/api/sessions/{session}")
                    self.assertEqual(reloaded.status_code, 200, reloaded.text)
                    self.assertEqual(reloaded.json()["source_questions"], [persisted])
                    confirmed = client.post(f"/api/sessions/{session}/confirm-source",
                        headers={"Idempotency-Key": str(uuid4())}, json={"source_revision": edited.json()["source_revision"]})
                    self.assertEqual(confirmed.status_code, 200, confirmed.text)
                    self.assertEqual(len(blueprints.items), 1)
                    self.assertEqual(blueprints.items[0]["source"]["content"][0]["text"], persisted["raw_content"])
                    self.assertEqual(len(model_calls), int(origin == "pdf"))
                    captured = json.loads(self.value("SELECT confirmed_input FROM source_artifact_revisions "
                        f"WHERE source_question_id='{question}';"))
                    self.assertEqual(captured["solution"], persisted["solution_md"] or "")
                    self.assertEqual(captured["correct_answer"], "B")

    def test_edit_invalidates_existing_bindings_but_preserves_artifact_history(self):
        session, question = self.source("Historical")
        confirmation, revision, blueprint = (str(uuid4()) for _ in range(3))
        self.sql(f"INSERT INTO source_artifact_confirmations(confirmation_id,session_id,actor_id,result) "
            f"VALUES('{confirmation}','{session}','{OWNER}','{{}}');"
            "INSERT INTO source_artifact_revisions(source_revision_id,confirmation_id,source_question_id,confirmed_input,source_fingerprint) "
            f"VALUES('{revision}','{confirmation}','{question}','{{}}',repeat('a',64));"
            "INSERT INTO canonical_blueprint_revisions(blueprint_revision_id,source_revision_id,source_question_id,canonical_blueprint,schema_version) "
            f"VALUES('{blueprint}','{revision}','{question}','{{}}','0.4.0');"
            "INSERT INTO source_artifact_heads(source_question_id,source_revision_id,blueprint_revision_id) "
            f"VALUES('{question}','{revision}','{blueprint}');")
        before = self.rows(session)[0]
        binding = self.value("SELECT to_jsonb(h) FROM source_artifact_heads h;")
        expected_revision = self.token(session)
        # A recomputed warning is trusted worker input, never an HTTP field.
        # Semantically unchanged A-D options must keep the legacy array so the
        # content-invalidation trigger sees only the warning change.
        warned = self.worker.rpc("update_source_question", {
            "p_session_id": session, "p_actor_id": OWNER, "p_question_id": question,
            "p_expected_source_revision": expected_revision,
            "p_question": {"raw_content": before["raw_content"],
                           "options": dict(zip("ABCD", before["options"], strict=True)),
                           "correct_key": before["correct_key"]},
            "p_has_security_warning": True,
        }).execute().data
        self.assertNotEqual(warned["source_revision"], expected_revision)
        self.assertEqual(warned["question"]["options"], before["options"])
        self.assertEqual(warned["question"]["solution_md"], before["solution_md"])
        self.assertTrue(warned["question"]["has_security_warning"])
        self.assertEqual(self.value("SELECT to_jsonb(h) FROM source_artifact_heads h;"), binding)
        self.assertEqual(self.value(f"SELECT confirmed_at IS NOT NULL FROM question_blueprints WHERE source_question_id='{question}';"), "t")
        with self.api() as client:
            edited = self.edit(client, session, question, self.token(session))
        self.assertEqual(edited.status_code, 200, edited.text)
        self.assertEqual(self.value("SELECT count(*) FROM source_artifact_heads;"), "0")
        self.assertEqual(self.value("SELECT count(*) FROM source_artifact_revisions;"), "1")
        self.assertEqual(self.value("SELECT count(*) FROM canonical_blueprint_revisions;"), "1")

    def test_real_rpc_conflicts_owner_isolation_and_fence_map_through_http(self):
        session, question = self.source("Historical")
        original = self.rows(session)
        revision = self.token(session)
        with self.api() as client:
            forbidden = client.patch(f"/api/sessions/{session}/source-questions/{question}",
                json={"source_revision": revision, "raw_content": "Source", "options": dict(zip("ABCD", "1234")),
                      "correct_key": "A", "solution_md": None})
            self.assertEqual(forbidden.status_code, 422, forbidden.text)
            self.assertEqual(self.rows(session), original)
            stale = self.edit(client, session, question, str(uuid4()))
            self.assertEqual(stale.status_code, 409, stale.text)
            fence = client.post(f"/api/sessions/{session}/source-writes/reconcile", json={"source_revision": revision})
            self.assertEqual(fence.status_code, 200, fence.text)
            self.assertEqual(fence.json()["outcome"], "fenced")
            self.assertNotEqual(fence.json()["source_revision"], revision)
            self.assertEqual(fence.json()["source_questions"], original)
            late = self.edit(client, session, question, revision)
            self.assertEqual(late.status_code, 409, late.text)
            foreign = str(uuid4())
            app.dependency_overrides[get_current_user] = lambda: CurrentUser(
                id=foreign, email="foreign@example.invalid", access_token="fixture")
            denied = self.edit(client, session, question, self.token(session))
            self.assertEqual(denied.status_code, 404, denied.text)
            self.assertEqual(self.rows(session), original)

    def test_both_clone_paths_keep_historical_solutions_and_editable_independent_drafts(self):
        session, source = self.source("Historical\r\ne\u0301 $unclosed", number=9, warning=True)
        original = self.rows(session)
        revisions = {self.token(session)}
        for ext04 in (False, True):
            with self.subTest(ext04=ext04), self.api(ext04=ext04) as client:
                response = client.post(f"/api/sessions/{session}/clone")
                self.assertEqual(response.status_code, 201, response.text)
                cloned = response.json()["id"]
                rows = self.rows(cloned)
                self.assertEqual(len(rows), 1)
                for key in ("question_no", "raw_content", "options", "correct_key", "solution_md",
                            "has_missing_answer", "has_security_warning"):
                    self.assertEqual(rows[0][key], original[0][key])
                self.assertNotEqual(rows[0]["id"], source)
                revision = self.token(cloned)
                self.assertNotIn(revision, revisions)
                revisions.add(revision)
                edited = self.edit(client, cloned, rows[0]["id"], revision)
                self.assertEqual(edited.status_code, 200, edited.text)
                self.assertEqual(self.rows(session), original)

    def test_legacy_clone_failure_uses_authorized_cleanup_after_real_acl_denial(self):
        session, _ = self.source("Historical")
        count = self.value("SELECT count(*) FROM exam_sessions;")
        # Real SQL refusal after the source replacement, at the next copy step.
        self.sql("ALTER TABLE question_blueprints ADD CONSTRAINT sqe_copy_failure CHECK(false) NOT VALID;")
        with self.api(ext04=False) as client:
            response = client.post(f"/api/sessions/{session}/clone")
        self.assertEqual(response.status_code, 500, response.text)
        self.assertEqual(self.value("SELECT count(*) FROM exam_sessions;"), count)
        self.assertEqual(len(self.rows(session)), 1)
        self.assertIn("delete_draft_session", [name for name, _ in self.owner.calls])
        self.assertEqual(self.value("SELECT has_table_privilege('authenticated','exam_sessions','DELETE');"), "f")

    def test_approved_bank_original_and_version_reuse_survive_source_acl_cutover(self):
        session, source = self.source("Original preserved solution")
        version = str(uuid4())
        self.sql(f"INSERT INTO exam_versions(id,session_id,version_code,is_finalized) VALUES('{version}','{session}','101',true);"
            "INSERT INTO version_questions(version_id,source_question_id,question_no,content,options,correct_key,solution_md,"
            "canonical_question_no,canonical_options,canonical_correct_key,canonical_solution_md,status) "
            f"VALUES('{version}','{source}',1,'Version stem','[\"1\",\"2\",\"3\",\"4\"]','B','Version preserved solution',"
            "1,'[\"1\",\"2\",\"3\",\"4\"]','B','Version preserved solution','approved');"
            f"UPDATE exam_sessions SET status='approved',approved_at=now() WHERE id='{session}';"
            "SELECT public._backfill_legacy_exam_bank();")
        item = self.value(f"SELECT bank_item_id FROM exam_bank_rounds WHERE session_id='{session}';")
        original = self.rows(session)
        for source_type in ("original", "version"):
            with self.subTest(source_type=source_type), self.api() as client:
                body = {"source_type": source_type, "generation_mode": "shuffle_only"}
                if source_type == "version":
                    body["source_version_id"] = version
                response = client.post(f"/api/exam-bank/{item}/reuse", json=body,
                                       headers={"Idempotency-Key": str(uuid4())})
                self.assertEqual(response.status_code, 201, response.text)
                reused = response.json()["session_id"]
                copied = self.rows(reused)[0]
                self.assertEqual(copied["solution_md"], "Original preserved solution" if source_type == "original" else "Version preserved solution")
                self.assertNotEqual(copied["id"], source)
                self.assertNotEqual(self.token(reused), self.token(session))
                edited = self.edit(client, reused, copied["id"], self.token(reused))
                self.assertEqual(edited.status_code, 200, edited.text)
                self.assertEqual(self.rows(session), original)
