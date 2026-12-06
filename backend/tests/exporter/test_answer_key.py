"""EXT-03 separate answer key: service with fake rows, HTTP with a fake runtime."""

import copy
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_user_db
from app.api.routes import private_export
from app.core.config import settings
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.exporter import private_runtime
from app.services.exporter.answer_key import (
    AnswerKey,
    build_answer_key,
    original_answer_key,
    parse_target,
    version_answer_key,
)
from app.services.exporter.bank_snapshot import BankExportSnapshot, RoundKind
from app.services.exporter.bundle_models import ApprovedExportSnapshot
from app.services.exporter.print_layout import ExamMetadata
from app.services.exporter.private_models import ExportFailure
from app.services.exporter.snapshot_adapter import ExportSource

V101, V102 = str(uuid4()), str(uuid4())


@pytest.fixture
def two_versions(snapshot_data):
    data = copy.deepcopy(snapshot_data)
    second = copy.deepcopy(data["versions"][0])
    second["code"] = "102"
    q1, q2 = second["questions"]
    for q in (q1, q2):
        q["id"] = str(uuid4())
    # 102 shows the questions in swapped order, with question 1's options rotated.
    q2["question_no"], q1["question_no"] = 1, 2
    q1["options"], q1["correct_key"] = ["5", "3", "4", "6"], "A"
    second["questions"] = [q2, q1]
    data["versions"].append(second)
    return ApprovedExportSnapshot.model_validate(data)


def ext(snapshot):
    bank = BankExportSnapshot(snapshot, "bank-1", ExamMetadata(subject="Toán"), {"101": V101, "102": V102})
    return ExportSource(RoundKind.EXT, snapshot, bank)


SOURCE_ROWS = [
    {"question_no": 2, "correct_key": "B", "has_missing_answer": False},
    {"question_no": 1, "correct_key": "A", "has_missing_answer": False},
]


def test_version_key_uses_display_order_and_keys(two_versions):
    key = version_answer_key(ext(two_versions), ext(two_versions).bank.version_ids, V102)
    assert key.as_json() == {
        "session_id": str(two_versions.session_id),
        "target": "version",
        "version_id": V102,
        "public_version_code": "102",
        "questions": [{"question_no": 1, "correct_key": "B"}, {"question_no": 2, "correct_key": "A"}],
    }


@pytest.mark.parametrize("vid", [str(uuid4()), None])
def test_unknown_or_unmapped_version_is_not_found(two_versions, vid):
    ids = {"101": V101} if vid is None else {"101": V101, "102": V102}
    with pytest.raises(ExportFailure) as err:
        version_answer_key(ext(two_versions), ids, vid or V102)
    assert (err.value.code, err.value.http_status) == ("ERR_EXPORT_VERSION_NOT_FOUND", 404)


def test_original_key_follows_source_order(two_versions):
    key = original_answer_key(ext(two_versions), SOURCE_ROWS)
    assert key.questions == ((1, "A"), (2, "B"))
    assert (key.version_id, key.public_version_code) == (None, None)


@pytest.mark.parametrize(
    ("rows", "code"),
    [
        (SOURCE_ROWS[:1], "ERR_EXPORT_SNAPSHOT_INVALID"),
        ([SOURCE_ROWS[0], dict(SOURCE_ROWS[0])], "ERR_EXPORT_SNAPSHOT_INVALID"),
        ([SOURCE_ROWS[0], {**SOURCE_ROWS[1], "question_no": "1"}], "ERR_EXPORT_SNAPSHOT_INVALID"),
        ([SOURCE_ROWS[0], {**SOURCE_ROWS[1], "correct_key": None}], "ERR_EXPORT_ANSWER_KEY_UNAVAILABLE"),
        ([SOURCE_ROWS[0], {**SOURCE_ROWS[1], "correct_key": "E"}], "ERR_EXPORT_ANSWER_KEY_UNAVAILABLE"),
        ([SOURCE_ROWS[0], {**SOURCE_ROWS[1], "has_missing_answer": True}], "ERR_EXPORT_ANSWER_KEY_UNAVAILABLE"),
    ],
)
def test_incomplete_original_fails_closed(two_versions, rows, code):
    with pytest.raises(ExportFailure) as err:
        original_answer_key(ext(two_versions), rows)
    assert (err.value.code, err.value.http_status) == (code, 409)


def test_csv_has_bom_header_and_contract_filename():
    version = AnswerKey("s", "version", V101, "101", ((1, "C"), (2, "B")))
    assert version.as_csv() == "﻿ma_de,cau,dap_an\r\n101,1,C\r\n101,2,B\r\n".encode()
    assert version.filename() == "dap-an_101.csv"
    original = AnswerKey("s", "original", None, None, ((1, "A"),))
    assert original.as_csv().decode("utf-8-sig") == "ma_de,cau,dap_an\r\n,1,A\r\n"
    assert original.filename() == "dap-an_de-goc.csv"


@pytest.mark.parametrize(
    ("target", "vid", "expected"),
    [
        ("original", None, ("original", None)),
        ("version", V101.upper(), ("version", V101)),
    ],
)
def test_parse_target_accepts(target, vid, expected):
    assert parse_target(target, vid) == expected


@pytest.mark.parametrize(
    ("target", "vid", "code"),
    [
        ("version", None, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ("original", V101, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ("session", None, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ("version", "../x", "ERR_EXPORT_VERSION_NOT_FOUND"),
    ],
)
def test_parse_target_rejects(target, vid, code):
    with pytest.raises(ExportFailure) as err:
        parse_target(target, vid)
    assert err.value.code == code


class FakeDb:
    """Records RLS table reads; returns canned rows per table."""

    def __init__(self, tables):
        self.tables, self.reads = tables, []

    def table(self, name):
        query = Mock()
        query.select.return_value = query
        query.eq.side_effect = lambda col, val: self.reads.append((name, col, val)) or query
        query.execute.return_value = Mock(data=self.tables.get(name, []))
        return query


def test_build_reads_only_the_loaded_session(two_versions):
    sid = str(two_versions.session_id)
    db = FakeDb({"source_questions": SOURCE_ROWS})
    loader = Mock(return_value=ext(two_versions))
    key = build_answer_key(loader, db, sid.upper(), "owner", "original", None)
    loader.assert_called_once_with(sid.upper(), "owner")
    assert key.questions == ((1, "A"), (2, "B"))
    assert db.reads == [("source_questions", "session_id", sid)]
    # EXT version ids come from the Bank snapshot, never from exam_versions.
    db.reads.clear()
    assert build_answer_key(loader, db, sid, "owner", "version", V101).public_version_code == "101"
    assert db.reads == []


def test_build_legacy_version_maps_exam_versions(two_versions):
    sid = str(two_versions.session_id)
    db = FakeDb({"exam_versions": [{"id": V101, "version_code": "101"}, {"id": V102, "version_code": "102"}]})
    loader = Mock(return_value=ExportSource(RoundKind.LEGACY, two_versions))
    key = build_answer_key(loader, db, sid, "owner", "version", V102)
    assert key.questions == ((1, "B"), (2, "A"))
    assert db.reads == [("exam_versions", "session_id", sid)]


def test_build_propagates_source_failures_before_reading_keys(two_versions):
    db = FakeDb({})
    loader = Mock(side_effect=ReviewDomainException(409, "ERR_SESSION_NOT_APPROVED", "x"))
    with pytest.raises(ReviewDomainException):
        build_answer_key(loader, db, "s", "owner", "original", None)
    assert db.reads == []


# ---- runtime ----------------------------------------------------------------


@pytest.mark.parametrize("missing", ["flag", "timeout", "url"])
def test_runtime_disabled_never_creates_client(monkeypatch, missing):
    monkeypatch.setattr(settings, "EXT03_CONFIGURED_EXPORT_ENABLED", missing != "flag")
    monkeypatch.setattr(settings, "PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS", None if missing == "timeout" else 5)
    monkeypatch.setattr(settings, "SUPABASE_URL", "" if missing == "url" else "https://example.test")
    create = Mock()
    monkeypatch.setattr(private_runtime, "create_client", create)
    with pytest.raises(ExportFailure) as err:
        private_runtime.run_answer_key("s", "u", object(), "original", None)
    assert err.value.code == "ERR_EXPORT_UNAVAILABLE"
    create.assert_not_called()


# ---- HTTP -------------------------------------------------------------------


@pytest.fixture
def http(monkeypatch):
    app = FastAPI()
    app.include_router(private_export.router, prefix="/api/sessions")
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id="00000000-0000-0000-0000-000000000001", email="owner@example.test", access_token="test-only"
    )
    app.dependency_overrides[get_user_db] = lambda: object()
    calls = []
    result = {"value": AnswerKey("s1", "version", V101, "101", ((1, "C"),))}

    def run(session_id, owner, db, target, version_id):
        calls.append((session_id, target, version_id))
        value = result["value"]
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(private_export, "run_answer_key", run)
    with TestClient(app) as client:
        yield client, "/api/sessions/s1/answer-key", calls, result


def test_http_json_and_csv(http):
    client, path, calls, _ = http
    response = client.get(path, params={"target": "version", "version_id": V101})
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    assert response.json()["questions"] == [{"question_no": 1, "correct_key": "C"}]
    assert calls[-1] == ("s1", "version", V101)
    response = client.get(path, params={"target": "version", "version_id": V101, "format": "csv"})
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == 'attachment; filename="dap-an_101.csv"'
    assert response.content.startswith(b"\xef\xbb\xbfma_de,cau,dap_an")


def test_http_defaults_to_original_json(http):
    client, path, calls, _ = http
    assert client.get(path).status_code == 200
    assert calls[-1] == ("s1", "original", None)


@pytest.mark.parametrize(
    ("params", "status", "code"),
    [
        ({"target": "version"}, 422, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ({"target": "session"}, 422, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ({"format": "xlsx"}, 422, "ERR_EXPORT_ANSWER_KEY_TARGET_INVALID"),
        ({"target": "version", "version_id": "nope"}, 404, "ERR_EXPORT_VERSION_NOT_FOUND"),
    ],
)
def test_http_rejects_bad_requests_before_the_worker(http, params, status, code):
    client, path, calls, _ = http
    response = client.get(path, params=params)
    assert (response.status_code, response.json()["error_code"]) == (status, code)
    assert calls == []


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (ReviewDomainException(404, "ERR_SESSION_NOT_FOUND", "detail"), 404, "ERR_SESSION_NOT_FOUND"),
        (ExportFailure("ERR_EXPORT_ANSWER_KEY_UNAVAILABLE", 409), 409, "ERR_EXPORT_ANSWER_KEY_UNAVAILABLE"),
        (RuntimeError("secret detail"), 503, "ERR_EXPORT_UNAVAILABLE"),
    ],
)
def test_http_maps_failures_without_details(http, error, status, code):
    client, path, _, result = http
    result["value"] = error
    response = client.get(path)
    assert (response.status_code, response.json()) == (status, {"error_code": code})


def test_http_requires_authentication(http):
    client, path, *_ = http
    client.app.dependency_overrides.pop(get_current_user)
    assert client.get(path).status_code in {401, 403}
