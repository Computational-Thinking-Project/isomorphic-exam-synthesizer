"""EXT-03 G5 (I-EXT-05) identity wiring with fake ports, NOT RPC035/DB proof."""

import hashlib
import json
from threading import Lock
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_private_export import Store, args
from test_private_export import workflow as shared_workflow

from app.api.dependencies import get_current_user, get_user_db
from app.api.routes import private_export
from app.core.config import settings
from app.models.schemas import CurrentUser
from app.services.exporter import private_service
from app.services.exporter.bank_snapshot import BankExportSnapshot, RoundKind
from app.services.exporter.export_identity import MAX_BODY_BYTES
from app.services.exporter.print_layout import ExamMetadata, parse_export_config
from app.services.exporter.private_models import (
    PACKAGER_VERSION,
    ExportClaim,
    ExportFailure,
    ExportResult,
    StoredIdentity,
)
from app.services.exporter.private_service import PrivateExportService
from app.services.exporter.snapshot_adapter import ExportSource

OMR = parse_export_config({"formats": ["md"]})  # OMR itself is gated off until OMR-01


class KeyedLedger:
    """One row per (session, packaging_key), like RPC035; lookup/legacy are fakes."""

    def __init__(self):
        self.lock = Lock()
        self.rows = {}
        self.legacy = None
        self.legacy_calls = 0

    def _row(self, identity):
        return self.rows.setdefault(
            identity.packaging_key, {"identity": identity, "token": None, "built": None, "ready": None}
        )

    def read(self, identity):
        row = self.rows.get(identity.packaging_key)
        if row is None:
            return ExportClaim("idle")
        assert row["identity"] == identity, "same key must mean the same identity"
        if row["ready"]:
            return ExportClaim("ready", artifact=row["ready"])
        return ExportClaim("pending") if row["token"] else ExportClaim("idle")

    def claim(self, identity):
        with self.lock:
            row = self._row(identity)
            if row["ready"] or row["token"]:
                return self.read(identity)
            row["token"] = uuid4()
            return ExportClaim("claimed", row["token"])

    def record_built(self, artifact, token):
        self.rows[artifact.identity.packaging_key]["built"] = artifact

    def complete(self, artifact, token):
        row = self.rows[artifact.identity.packaging_key]
        assert row["token"] == token and row["built"] == artifact
        row["ready"] = artifact
        return artifact

    def fail(self, identity, token, error_code):
        raise AssertionError(error_code)

    def lookup(self, session_id, owner_id, packaging_key):
        row = self.rows.get(packaging_key)
        if row is None:
            return None
        i = row["identity"]
        if (i.session_id, i.owner_id) != (session_id, owner_id):
            return None
        config = json.loads(i.effective_config) if i.effective_config else None
        return StoredIdentity(i.revision, i.packager_version, i.identity_kind, config)

    def legacy_version(self, session_id, owner_id, revision):
        self.legacy_calls += 1
        return self.legacy


@pytest.fixture
def g5(snapshot):
    flow = shared_workflow.__wrapped__(snapshot)
    service, _, _, loader, builder = flow
    approved = loader.return_value
    ledger, store = KeyedLedger(), Store()
    metadata = ExamMetadata(subject="Toán")
    source = ExportSource(
        RoundKind.EXT,
        approved,
        BankExportSnapshot(approved, "bank-1", metadata, {v.code: f"ver-{v.code}" for v in approved.versions}),
    )
    configured = Mock(return_value=builder.return_value)
    g5_service = PrivateExportService(
        loader,
        ledger,
        store,
        build=builder,
        now=service.now,
        source_loader=Mock(return_value=source),
        build_configured=configured,
    )
    return g5_service, ledger, source, builder, configured, args(flow)


def w4_key(version, revision):
    return hashlib.sha256(f"{version}\n{revision}".encode()).hexdigest()


def test_flag_off_rejects_config_and_keys_without_touching_the_ledger(snapshot):
    flow = shared_workflow.__wrapped__(snapshot)
    service, ledger = flow[0], flow[1]
    sid, uid = args(flow)
    with pytest.raises(ExportFailure) as body:
        service.export(sid, uid, OMR)
    assert (body.value.code, body.value.http_status) == ("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)
    with pytest.raises(ExportFailure) as key:
        service.status(sid, uid, "a" * 64)
    assert (key.value.code, key.value.http_status) == ("ERR_EXPORT_PACKAGE_NOT_FOUND", 404)
    assert ledger.current is None and ledger.ready is None


def test_ext_default_and_configured_are_separate_packages(g5):
    service, ledger, source, builder, configured, (sid, uid) = g5
    default = service.export(sid, uid)
    assert default.state == "ready" and default.identity.identity_kind == "ext_default"
    assert default.identity.effective_config is None
    assert default.identity.packaging_key != w4_key(PACKAGER_VERSION, source.snapshot.revision)
    builder.assert_called_once_with(source.snapshot)

    omr = service.export(sid, uid, OMR)
    assert omr.identity.identity_kind == "configured"
    assert json.loads(omr.identity.effective_config) == json.loads(OMR.canonical_json())
    assert omr.identity.packaging_key not in {default.identity.packaging_key}
    configured.assert_called_once_with(source.snapshot, OMR, source.bank.metadata)
    assert builder.call_count == 1  # replay of a ready package never rebuilds
    assert service.export(sid, uid, OMR).identity == omr.identity
    assert configured.call_count == 1

    # The stored key reads back the configured package, not the default one.
    by_key = service.status(sid, uid, omr.identity.packaging_key)
    assert by_key.state == "ready" and by_key.identity == omr.identity
    assert service.status(sid, uid).identity == default.identity
    assert service.download(sid, uid, omr.identity.packaging_key).filename
    assert service.files(sid, uid, omr.identity.packaging_key)


def test_unknown_or_stale_keys_are_not_found(g5):
    service, ledger, source, *_, (sid, uid) = g5
    ready = service.export(sid, uid, OMR)
    for key in ("b" * 64, w4_key(PACKAGER_VERSION, source.snapshot.revision)):
        with pytest.raises(ExportFailure) as err:
            service.status(sid, uid, key)
        assert err.value.code == "ERR_EXPORT_PACKAGE_NOT_FOUND"
    # A key whose stored inputs no longer recompute to it (here: a tampered config).
    row = ledger.rows[ready.identity.packaging_key]
    row["identity"] = type(ready.identity)(
        *[getattr(ready.identity, f) for f in ("session_id", "owner_id", "revision", "packaging_key", "packager_version", "identity_kind")],
        parse_export_config({"formats": ["pdf"]}).canonical_json(),
    )
    with pytest.raises(ExportFailure) as err:
        service.status(sid, uid, ready.identity.packaging_key)
    assert err.value.http_status == 404


@pytest.mark.parametrize("config", [None, OMR], ids=["ext-default", "configured"])
def test_keyed_package_remains_readable_after_packager_upgrade(g5, monkeypatch, config):
    service, ledger, _, _, _, (sid, uid) = g5
    resolve_identity = private_service.resolve_identity

    def resolve_old_identity(**inputs):
        if config is None:
            inputs["packager_version"] = "ext-previous"
        else:
            inputs["configured_packager_version"] = "configured-previous"
        return resolve_identity(**inputs)

    with monkeypatch.context() as old_version:
        old_version.setattr(private_service, "resolve_identity", resolve_old_identity)
        previous = service.export(sid, uid, config).identity

    current = service.export(sid, uid, config).identity
    key = previous.packaging_key
    assert current.packager_version != previous.packager_version
    assert current.packaging_key != key
    assert len(ledger.rows) == 2
    assert service.status(sid, uid, key).identity == previous
    assert service.download(sid, uid, key).filename
    assert service.files(sid, uid, key)
    with pytest.raises(ExportFailure, match="ERR_EXPORT_PACKAGE_NOT_FOUND"):
        service.download(sid, str(uuid4()), key)
    assert ledger.lookup(str(uuid4()), uid, key) is None


@pytest.mark.parametrize("mapped", [None, "w4-export-v1"])
def test_legacy_round_keeps_the_persisted_w4_key(g5, mapped):
    service, ledger, source, builder, configured, (sid, uid) = g5
    service.source_loader.return_value = ExportSource(RoundKind.LEGACY, source.snapshot)
    ledger.legacy = mapped
    result = service.export(sid, uid)
    version = mapped or PACKAGER_VERSION
    assert result.identity.identity_kind == "legacy_default"
    assert result.identity.packager_version == version
    assert result.identity.packaging_key == w4_key(version, source.snapshot.revision)
    assert ledger.legacy_calls == 1
    # Replay by key reuses the stored version without asking the mapping again.
    assert service.status(sid, uid, result.identity.packaging_key).state == "ready"
    assert ledger.legacy_calls == 1


def test_legacy_round_with_config_is_configured_without_metadata(g5):
    service, ledger, source, builder, configured, (sid, uid) = g5
    service.source_loader.return_value = ExportSource(RoundKind.LEGACY, source.snapshot)
    result = service.export(sid, uid, OMR)
    assert result.identity.identity_kind == "configured" and ledger.legacy_calls == 0
    configured.assert_called_once_with(source.snapshot, OMR, None)


# ---- HTTP with the flag on -------------------------------------------------


@pytest.fixture
def http_g5(monkeypatch):
    app = FastAPI()
    app.include_router(private_export.router, prefix="/api/sessions")
    uid = "00000000-0000-0000-0000-000000000001"
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=uid, email="owner@example.test", access_token="test-only"
    )
    app.dependency_overrides[get_user_db] = lambda: object()
    calls = []
    identity = Mock(
        packaging_key="c" * 64,
        identity_kind="configured",
        effective_config=OMR.canonical_json(),
    )

    def run(operation, session, owner, user_db, **extra):
        calls.append((operation, extra))
        if operation == "download":
            raise ExportFailure("ERR_EXPORT_NOT_READY", 409)
        return ExportResult("pending", identity=identity)

    monkeypatch.setattr(private_export, "run_private_export", run)
    monkeypatch.setattr(settings, "EXT03_CONFIGURED_EXPORT_ENABLED", True)
    with TestClient(app) as client:
        yield client, "/api/sessions/s1/export", calls


def test_http_g5_passes_config_and_returns_identity(http_g5):
    client, path, calls = http_g5
    response = client.post(path, json={"config": {"formats": ["md"]}})
    assert response.status_code == 202
    body = response.json()
    assert body["state"] == "preparing" and body["packaging_key"] == "c" * 64
    assert body["identity_kind"] == "configured"
    assert body["effective_config"] == json.loads(OMR.canonical_json())
    assert calls[-1] == ("export", {"config": OMR})
    client.post(path)
    assert calls[-1] == ("export", {})


def test_http_g5_keys_reach_status_files_and_download(http_g5):
    client, path, calls = http_g5
    key = "d" * 64
    assert client.get(path, params={"packaging_key": key}).status_code == 200
    assert calls[-1] == ("status", {"packaging_key": key})
    client.post(path + "/download-url", json={"packaging_key": key})
    assert calls[-1] == ("download", {"packaging_key": key})
    client.get(path + "/files", params={"format": "pdf", "packaging_key": key})
    assert calls[-1] == ("files", {"packaging_key": key})


@pytest.mark.parametrize(
    ("body", "status", "code"),
    [
        (b"x" * (MAX_BODY_BYTES + 1), 400, "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED"),
        (b"[]", 400, "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED"),
        (b'{"config": {"answer_sheet": "nope"}}', 422, None),
    ],
)
def test_http_g5_rejects_bad_bodies_before_the_worker(http_g5, body, status, code):
    client, path, calls = http_g5
    response = client.post(path, content=body, headers={"content-type": "application/json"})
    assert response.status_code == status
    if code:
        assert response.json()["error_code"] == code
    assert calls == []


def test_http_g5_malformed_key_is_not_found(http_g5):
    client, path, calls = http_g5
    response = client.get(path, params={"packaging_key": "../x"})
    assert (response.status_code, response.json()["error_code"]) == (404, "ERR_EXPORT_PACKAGE_NOT_FOUND")
    assert calls == []


def test_http_flag_off_rejects_keys_and_bodies_but_serves_mvp_status(http_g5, monkeypatch):
    client, path, calls = http_g5
    monkeypatch.setattr(settings, "EXT03_CONFIGURED_EXPORT_ENABLED", False)
    assert client.post(path, json={"config": {}}).status_code == 400
    params = {"packaging_key": "e" * 64}
    for endpoint, query in ((path, params), (path + "/files", {**params, "format": "pdf"})):
        response = client.get(endpoint, params=query)
        assert (response.status_code, response.json()["error_code"]) == (404, "ERR_EXPORT_PACKAGE_NOT_FOUND")
    assert client.post(path + "/download-url", json=params).status_code == 400
    assert calls == []
    response = client.get(path)
    assert calls[-1] == ("status", {})
    assert set(response.json()) == {"state"}


def test_http_g5_legacy_default_returns_null_effective_config(monkeypatch):
    from app.services.exporter.private_models import ExportIdentity

    app = FastAPI()
    app.include_router(private_export.router, prefix="/api/sessions")
    uid = "00000000-0000-0000-0000-000000000001"
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=uid, email="owner@example.test", access_token="test-only"
    )
    app.dependency_overrides[get_user_db] = lambda: object()
    legacy_id = ExportIdentity(
        uuid4(), uuid4(), "sha256:" + "0" * 64, "a" * 64, "w4-export-v2", "legacy_default", None
    )
    monkeypatch.setattr(
        private_export,
        "run_private_export",
        lambda *_args, **_kwargs: ExportResult("idle", identity=legacy_id),
    )
    monkeypatch.setattr(settings, "EXT03_CONFIGURED_EXPORT_ENABLED", True)
    with TestClient(app) as client:
        body = client.get("/api/sessions/s1/export").json()
        assert body["identity_kind"] == "legacy_default"
        assert body["effective_config"] is None


@pytest.mark.parametrize("bad_code", ["A101", "007", "100", "7"])
def test_omr_rejects_non_public_range_exam_codes(g5, monkeypatch, bad_code):
    monkeypatch.setattr(settings, "EXT03_OMR_EXPORT_ENABLED", True)
    service, _, source, _, _, (sid, uid) = g5
    bad_versions = tuple(
        v.model_copy(update={"code": bad_code if idx == 0 else v.code})
        for idx, v in enumerate(source.snapshot.versions)
    )
    bad_snapshot = source.snapshot.model_copy(update={"versions": bad_versions})
    service.source_loader.return_value = ExportSource(RoundKind.EXT, bad_snapshot, source.bank)
    omr_cfg = parse_export_config({"answer_sheet": "omr_bubbles", "formats": ["pdf"]})
    with pytest.raises(ExportFailure) as err:
        service.export(sid, uid, omr_cfg)
    assert (err.value.code, err.value.http_status) == ("ERR_EXPORT_OMR_UNAVAILABLE", 422)


def test_two_configured_packages_are_managed_independently(g5):
    service, _, _, _, configured, (sid, uid) = g5
    full_cfg = parse_export_config({"formats": ["pdf"], "documents": ["exam", "answer_key", "solutions"]})
    exam_cfg = parse_export_config({"formats": ["pdf"], "documents": ["exam"]})

    pkg_a = service.export(sid, uid, full_cfg)
    pkg_b = service.export(sid, uid, exam_cfg)
    assert pkg_a.identity.packaging_key != pkg_b.identity.packaging_key
    assert service.status(sid, uid, pkg_a.identity.packaging_key).identity == pkg_a.identity
    assert service.status(sid, uid, pkg_b.identity.packaging_key).identity == pkg_b.identity
    assert configured.call_count == 2
