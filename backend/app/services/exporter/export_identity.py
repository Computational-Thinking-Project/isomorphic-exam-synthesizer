"""EXT-03 G5: package identity for one approved round (I-EXT-05, contract §"Package identity").

Three kinds, decided for G3 (F113-02):

- ``legacy_default``: MVP round, no config. Keeps the W4 key
  ``sha256("<packager_version>\\n<revision>")`` with the packager version persisted
  for the round (F113-01), so an existing artifact keeps its file and checksum.
- ``ext_default``: EXT round, no config. MVP layout and formats with the round's
  public codes.
- ``configured``: any approved round with a ``config`` body, even when the
  normalized config equals the default layout.

The key of the two new kinds hashes a canonical JSON document that starts with a
domain tag, so two kinds never share a key. Everything here is pure: no database,
no HTTP, no Typst. The route parses the body with :func:`parse_export_body` and the
service passes the loaded round to :func:`resolve_identity`.
"""

import hashlib
import json
import re
from dataclasses import dataclass
from enum import Enum
from typing import Any, Mapping

from app.services.exporter.bank_snapshot import RoundKind
from app.services.exporter.bundle_models import ApprovedExportSnapshot
from app.services.exporter.print_layout import (
    DEFAULT_EXPORT_CONFIG,
    ExportConfig,
    ExportConfigError,
    parse_export_config,
)
from app.services.exporter.private_models import (
    CONFIGURED_PACKAGER_VERSION,
    PACKAGER_VERSION,
    ExportFailure,
)

PACKAGING_KEY = re.compile(r"^[0-9a-f]{64}$")
# Larger than any valid config (12 fields, 3 formats) with room for whitespace.
MAX_BODY_BYTES = 4096
_TAGS = {"ext_default": "i-ext-05/ext_default/v1", "configured": "i-ext-05/configured/v2"}


class IdentityKind(str, Enum):
    LEGACY_DEFAULT = "legacy_default"
    EXT_DEFAULT = "ext_default"
    CONFIGURED = "configured"


@dataclass(frozen=True)
class ResolvedIdentity:
    kind: IdentityKind
    packaging_key: str
    packager_version: str
    # The config the package is built with; the MVP layout for the default kinds.
    effective_config: ExportConfig
    # Only ``configured`` builds the PDF from the config; defaults keep the MVP layout.
    build_config: ExportConfig | None


def _body_error() -> ExportFailure:
    return ExportFailure("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)


def _json_object(raw: bytes) -> Mapping[str, Any] | None:
    if len(raw) > MAX_BODY_BYTES:
        raise _body_error()
    if not raw.strip():
        return None
    try:
        value = json.loads(raw)
    except (UnicodeDecodeError, ValueError):
        raise _body_error() from None
    if not isinstance(value, dict):
        raise _body_error()
    return value


def parse_export_body(raw: bytes, *, omr_enabled: bool | None = None) -> ExportConfig | None:
    """``POST /export`` body: empty for the default identity, else exactly ``{"config": {...}}``.

    Owner, revision, content or any other key is rejected with 400; a config that
    fails validation keeps its 422 code from :func:`parse_export_config`.
    """
    body = _json_object(raw)
    if body is None:
        return None
    if set(body) != {"config"}:
        raise _body_error()
    try:
        return parse_export_config(body["config"], omr_enabled=omr_enabled)
    except ExportConfigError as error:
        raise ExportFailure(error.code, 422) from None


def parse_packaging_key(value: Any) -> str:
    """A stored key from the query or body; anything else is indistinguishable from not found."""
    if not isinstance(value, str) or not PACKAGING_KEY.fullmatch(value):
        raise ExportFailure("ERR_EXPORT_PACKAGE_NOT_FOUND", 404)
    return value


def parse_download_body(raw: bytes) -> str | None:
    """``POST /export/download-url`` body: empty for the default identity, else ``{"packaging_key"}``."""
    body = _json_object(raw)
    if body is None:
        return None
    if set(body) != {"packaging_key"}:
        raise _body_error()
    return parse_packaging_key(body["packaging_key"])


def _code_mapping(snapshot: ApprovedExportSnapshot, version_ids: Mapping[str, str] | None) -> list[list[str]]:
    """The round's printed codes in order, each with its version id when the round has one."""
    ids = version_ids or {}
    return [[version.code, str(ids.get(version.code, ""))] for version in snapshot.versions]


def _canonical_key(kind: str, document: Mapping[str, Any]) -> str:
    wire = json.dumps(
        {"tag": _TAGS[kind], **document}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(wire.encode("utf-8")).hexdigest()


def resolve_identity(
    *,
    round_kind: RoundKind,
    snapshot: ApprovedExportSnapshot,
    config: ExportConfig | None,
    version_ids: Mapping[str, str] | None = None,
    legacy_packager_version: str | None = None,
    packager_version: str = PACKAGER_VERSION,
    configured_packager_version: str | None = None,
) -> ResolvedIdentity:
    """Pick the identity kind and compute its key; the inputs are server-side only.

    ``legacy_packager_version`` is the version persisted for an MVP round by the
    EXT-03 migration. Until that mapping exists the runtime version is used, which
    is exactly the key the W4 route computes today.
    """
    if config is None and round_kind is RoundKind.LEGACY:
        version = legacy_packager_version or packager_version
        key = hashlib.sha256(f"{version}\n{snapshot.revision}".encode()).hexdigest()
        return ResolvedIdentity(IdentityKind.LEGACY_DEFAULT, key, version, DEFAULT_EXPORT_CONFIG, None)
    if config is None:
        document: dict[str, Any] = {
            "packager_version": packager_version,
            "snapshot_revision": snapshot.revision,
            "codes": _code_mapping(snapshot, version_ids),
        }
        key = _canonical_key("ext_default", document)
        return ResolvedIdentity(IdentityKind.EXT_DEFAULT, key, packager_version, DEFAULT_EXPORT_CONFIG, None)
    configured_ver = configured_packager_version or (
        CONFIGURED_PACKAGER_VERSION if packager_version == PACKAGER_VERSION else packager_version
    )
    configured_doc: dict[str, Any] = {
        "packager_version": configured_ver,
        "snapshot_revision": snapshot.revision,
        "codes": _code_mapping(snapshot, version_ids),
        "config": json.loads(config.canonical_json()),
    }
    key = _canonical_key("configured", configured_doc)
    return ResolvedIdentity(IdentityKind.CONFIGURED, key, configured_ver, config, config)
