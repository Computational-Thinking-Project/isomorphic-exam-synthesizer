"""EXT-03 G5: identity kinds, keys and request bodies (I-EXT-05)."""

import hashlib
import json

import pytest

from app.services.exporter.bank_snapshot import RoundKind
from app.services.exporter.export_identity import (
    MAX_BODY_BYTES,
    IdentityKind,
    parse_download_body,
    parse_export_body,
    parse_packaging_key,
    resolve_identity,
)
from app.services.exporter.print_layout import DEFAULT_EXPORT_CONFIG, parse_export_config
from app.services.exporter.private_models import PACKAGER_VERSION, ExportFailure

KEY = "a" * 64


def body(value) -> bytes:
    return json.dumps(value).encode()


def failure(call) -> tuple[str, int]:
    with pytest.raises(ExportFailure) as caught:
        call()
    return caught.value.code, caught.value.http_status


def test_legacy_default_keeps_the_w4_key(snapshot):
    identity = resolve_identity(round_kind=RoundKind.LEGACY, snapshot=snapshot, config=None)

    expected = hashlib.sha256(f"{PACKAGER_VERSION}\n{snapshot.revision}".encode()).hexdigest()
    assert identity.kind is IdentityKind.LEGACY_DEFAULT
    assert identity.packaging_key == expected
    assert identity.build_config is None
    assert identity.effective_config == DEFAULT_EXPORT_CONFIG


def test_legacy_default_uses_the_persisted_packager_version(snapshot):
    identity = resolve_identity(
        round_kind=RoundKind.LEGACY, snapshot=snapshot, config=None, legacy_packager_version="w4-export-v1"
    )

    assert identity.packager_version == "w4-export-v1"
    assert identity.packaging_key == hashlib.sha256(f"w4-export-v1\n{snapshot.revision}".encode()).hexdigest()


def test_ext_default_has_its_own_key_from_revision_and_codes(snapshot):
    ext = resolve_identity(round_kind=RoundKind.EXT, snapshot=snapshot, config=None, version_ids={"101": "v1"})
    legacy = resolve_identity(round_kind=RoundKind.LEGACY, snapshot=snapshot, config=None)
    other_ids = resolve_identity(round_kind=RoundKind.EXT, snapshot=snapshot, config=None, version_ids={"101": "v2"})
    newer = resolve_identity(
        round_kind=RoundKind.EXT, snapshot=snapshot, config=None, version_ids={"101": "v1"}, packager_version="next"
    )

    assert ext.kind is IdentityKind.EXT_DEFAULT
    assert ext.build_config is None
    assert len({ext.packaging_key, legacy.packaging_key, other_ids.packaging_key, newer.packaging_key}) == 4


@pytest.mark.parametrize("round_kind", [RoundKind.LEGACY, RoundKind.EXT])
def test_explicit_default_config_is_configured_with_a_separate_key(snapshot, round_kind):
    default = resolve_identity(round_kind=round_kind, snapshot=snapshot, config=None)
    configured = resolve_identity(round_kind=round_kind, snapshot=snapshot, config=DEFAULT_EXPORT_CONFIG)

    assert configured.kind is IdentityKind.CONFIGURED
    assert configured.build_config == DEFAULT_EXPORT_CONFIG
    assert configured.packaging_key != default.packaging_key


def test_equivalent_configs_share_a_key_and_different_output_does_not(snapshot):
    def key(raw):
        return resolve_identity(
            round_kind=RoundKind.EXT, snapshot=snapshot, config=parse_export_config(raw)
        ).packaging_key

    first = key({"visible_fields": ["student_name", "title"], "formats": ["md", "pdf"]})
    reordered = key({"visible_fields": ["title", "student_name", "title"], "formats": ["pdf", "md"]})
    with_sheet = key({"visible_fields": ["title", "student_name"], "formats": ["pdf", "md"], "answer_sheet": "written_boxes"})
    reordered_docs = key({
        "visible_fields": ["title", "student_name"],
        "formats": ["pdf", "md"],
        "documents": ["solutions", "exam", "answer_key", "exam"],
    })
    exam_only = key({
        "visible_fields": ["title", "student_name"],
        "formats": ["pdf", "md"],
        "documents": ["exam"],
    })

    assert first == reordered == reordered_docs
    assert first != with_sheet
    assert first != exam_only


def test_keys_fit_the_ledger_format(snapshot):
    for round_kind in RoundKind:
        for config in (None, DEFAULT_EXPORT_CONFIG):
            key = resolve_identity(round_kind=round_kind, snapshot=snapshot, config=config).packaging_key
            assert len(key) == 64 and set(key) <= set("0123456789abcdef")


@pytest.mark.parametrize("raw", [b"", b"  \n"])
def test_empty_export_body_is_the_default_identity(raw):
    assert parse_export_body(raw) is None


def test_export_body_parses_and_normalizes_config():
    config = parse_export_body(body({"config": {"formats": ["pdf"], "visible_fields": ["student_id", "title"]}}))

    assert config.visible_fields == ("title", "student_id")
    assert config.formats == ("pdf",)


@pytest.mark.parametrize(
    "raw",
    [
        b"not json",
        b"\xff\xfe",
        body([1, 2]),
        body({}),
        body({"config": {}, "owner_id": "x"}),
        body({"revision": "sha256:" + "0" * 64}),
        b"{" + b" " * MAX_BODY_BYTES + b"}",
    ],
)
def test_export_body_rejects_anything_but_a_config(raw):
    assert failure(lambda: parse_export_body(raw)) == ("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)


@pytest.mark.parametrize(
    ("config", "code"),
    [
        ({"visible_fields": ["teacher"]}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"formats": []}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"documents": []}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"documents": ["omr_sheet"]}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"formats": ["md"], "answer_sheet": "written_boxes"}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"formats": ["md"], "documents": ["exam"]}, "ERR_EXPORT_CONFIG_INVALID"),
        ({"answer_sheet": "omr_bubbles"}, "ERR_EXPORT_OMR_UNAVAILABLE"),
        ("pdf", "ERR_EXPORT_CONFIG_INVALID"),
    ],
)
def test_invalid_config_keeps_its_422_code(config, code, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "EXT03_OMR_EXPORT_ENABLED", False)
    assert failure(lambda: parse_export_body(body({"config": config}))) == (code, 422)


def test_download_body_takes_only_a_packaging_key():
    assert parse_download_body(b"") is None
    assert parse_download_body(body({"packaging_key": KEY})) == KEY
    assert failure(lambda: parse_download_body(body({"packaging_key": KEY, "x": 1}))) == (
        "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED",
        400,
    )


@pytest.mark.parametrize("value", [None, "", "A" * 64, "a" * 63, "g" * 64, 1, "../" + "a" * 61])
def test_malformed_packaging_key_reads_as_not_found(value):
    assert failure(lambda: parse_packaging_key(value)) == ("ERR_EXPORT_PACKAGE_NOT_FOUND", 404)
