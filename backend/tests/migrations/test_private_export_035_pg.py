"""RPC035 on real PostgreSQL15. Opt in RUN_POSTGRES_MIGRATION_TESTS=1.

Re-runs every RPC020 case with 035 applied (flag-off behaviour must not change),
then the I-EXT-05 kinds through the G5 service. Storage stays fake.
"""

import hashlib
import json

import test_private_export_pg as rpc020
from test_export_snapshot_pg import OWNER, ROOT, SqlReadClient, literal

from app.services.exporter.bank_snapshot import RoundKind
from app.services.exporter.print_layout import parse_export_config
from app.services.exporter.private_models import ExportFailure
from app.services.exporter.private_service import PrivateExportService, user_snapshot_loader
from app.services.exporter.snapshot_adapter import ExportSource

MIGRATION_035 = ROOT / "backend/migrations/035_ext03_export_identity.sql"
MD_ONLY = parse_export_config({"formats": ["md"]})


def w4_key(version, revision):
    return hashlib.sha256(f"{version}\n{revision}".encode()).hexdigest()


class Rpc035RegressionTests(rpc020.PrivateExportPostgresTests):
    """Every RPC020 test, unchanged, against the 035 function."""

    def setUp(self):
        super().setUp()
        self.sql(MIGRATION_035.read_text(encoding="utf-8"))


class Rpc035IdentityTests(rpc020.PrivateExportPostgresTests):
    def setUp(self):
        super().setUp()
        self.sql(MIGRATION_035.read_text(encoding="utf-8"))
        load = user_snapshot_loader(SqlReadClient(self))
        self.kind = RoundKind.LEGACY

        def source(sid, uid):
            return ExportSource(self.kind, load(sid, uid))

        self.g5 = PrivateExportService(
            load,
            self.ledger,
            self.store,
            build=self.service.build,
            source_loader=source,
            build_configured=lambda snapshot, config, metadata: self.service.build(snapshot),
        )

    def rows(self):
        return self.value(
            "SELECT json_agg(json_build_object('k',identity_kind,'c',effective_config) "
            "ORDER BY identity_kind)::text FROM private_export_ledger;"
        )

    def test_configured_and_default_packages_coexist_and_resolve_by_key(self):
        default = self.g5.export(self.sid, OWNER)
        configured = self.g5.export(self.sid, OWNER, MD_ONLY)
        self.assertEqual((default.state, configured.state), ("ready", "ready"))
        self.assertEqual(default.identity.packaging_key, self.identity.packaging_key)
        self.assertNotEqual(configured.identity.packaging_key, default.identity.packaging_key)
        stored = self.ledger.lookup(
            configured.identity.session_id, configured.identity.owner_id,
            configured.identity.packaging_key,
        )
        self.assertEqual(stored.identity_kind, "configured")
        self.assertEqual(stored.effective_config, json.loads(MD_ONLY.canonical_json()))
        again = self.g5.status(self.sid, OWNER, configured.identity.packaging_key)
        self.assertEqual((again.state, again.identity), ("ready", configured.identity))
        self.assertEqual(self.builds, 2)
        self.assertEqual(
            json.loads(self.rows()),
            [{"k": "configured", "c": json.loads(MD_ONLY.canonical_json())},
             {"k": "legacy_default", "c": None}],
        )

    def test_ext_default_key_is_accepted_and_kept_apart(self):
        self.kind = RoundKind.EXT
        result = self.g5.export(self.sid, OWNER)
        self.assertEqual(result.identity.identity_kind, "ext_default")
        self.assertNotEqual(result.identity.packaging_key, self.identity.packaging_key)
        self.assertEqual(self.service.status(self.sid, OWNER).state, "idle")

    def test_legacy_claim_pins_version_and_g5_replays_it(self):
        old = w4_key("w4-export-v1", self.identity.revision)
        self.sql(
            "INSERT INTO private_export_legacy_identity(session_id,owner_id,revision,packager_version,packaging_key) "
            f"VALUES({literal(self.sid)},{literal(OWNER)},{literal(self.identity.revision)},'w4-export-v1',{literal(old)});"
        )
        result = self.g5.export(self.sid, OWNER)
        self.assertEqual(result.identity.packaging_key, old)
        self.assertEqual(result.identity.packager_version, "w4-export-v1")
        # Flag off still sends the runtime key, as under RPC020.
        flag_off = self.service.export(self.sid, OWNER).identity
        self.assertEqual(flag_off.packaging_key, self.identity.packaging_key)
        self.assertEqual(self.value("SELECT count(*) FROM private_export_ledger;"), "2")

    def test_first_legacy_claim_records_the_mapping(self):
        self.g5.export(self.sid, OWNER)
        self.assertEqual(
            self.value("SELECT packager_version FROM private_export_legacy_identity;"),
            "w4-export-v2",
        )
        sid = self.identity.session_id
        self.assertEqual(
            self.ledger.legacy_version(sid, self.identity.owner_id, self.identity.revision),
            "w4-export-v2",
        )

    def test_rpc_rejects_inconsistent_identities(self):
        good = self.g5.export(self.sid, OWNER, MD_ONLY).identity
        cases = {
            "config on a default kind": {"identity_kind": "ext_default", "effective_config": {}},
            "configured without config": {"identity_kind": "configured", "effective_config": None},
            "unknown kind": {"identity_kind": "custom", "effective_config": None},
            "same key, other config": {
                "identity_kind": "configured", "effective_config": {"formats": ["pdf"]},
            },
        }
        for name, extra in cases.items():
            with self.subTest(name):
                params = self.params("claim", identity=good)
                params["p_identity"].update(extra)
                result = self.command(params, check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("ERR_EXPORT_IDENTITY_INVALID", result.stderr)
        # legacy_default keeps the RPC020 key formula check.
        params = self.params("claim")
        params["p_identity"]["packaging_key"] = "f" * 64
        self.assertIn("ERR_EXPORT_IDENTITY_INVALID", self.command(params, check=False).stderr)

    def test_lookup_of_unknown_or_foreign_key_is_not_found(self):
        self.g5.export(self.sid, OWNER, MD_ONLY)
        for key in ("a" * 64, self.identity.packaging_key):
            with self.subTest(key=key[:4]):
                with self.assertRaises(ExportFailure) as err:
                    self.g5.status(self.sid, OWNER, key)
                self.assertEqual(err.exception.code, "ERR_EXPORT_PACKAGE_NOT_FOUND")


class Rpc035BackfillTests(rpc020.PrivateExportPostgresTests):
    """035 applied over existing RPC020 rows maps each round's W4 version."""

    def test_backfill_prefers_the_runtime_key_then_the_single_ready_row(self):
        self.assertEqual(self.run_export().state, "ready")
        self.sql(MIGRATION_035.read_text(encoding="utf-8"))
        self.assertEqual(
            self.value(
                "SELECT packager_version||':'||(packaging_key="
                f"{literal(self.identity.packaging_key)})::text FROM private_export_legacy_identity;"
            ),
            "w4-export-v2:true",
        )
        self.assertEqual(
            self.value("SELECT identity_kind||':'||(effective_config IS NULL)::text FROM private_export_ledger;"),
            "legacy_default:true",
        )

    def test_ambiguous_legacy_rows_fail_closed_409_without_minting_new_key(self):
        v1 = w4_key("w4-export-v1", self.identity.revision)
        v3 = w4_key("w4-export-v3", self.identity.revision)
        for ver, key in (("w4-export-v1", v1), ("w4-export-v3", v3)):
            self.sql(
                "INSERT INTO private_export_ledger(session_id,packaging_key,revision,packager_version,approved_at,snapshot_title,state,phase,token,lease_until,expected) "
                f"VALUES({literal(self.sid)},{literal(key)},{literal(self.identity.revision)},{literal(ver)},"
                "(SELECT approved_at FROM exam_sessions WHERE id="
                f"{literal(self.sid)}),(SELECT title FROM exam_sessions WHERE id="
                f"{literal(self.sid)}),'ready','build',gen_random_uuid(),clock_timestamp(),"
                f"jsonb_build_object('object_path',{literal(self.sid + '/' + key + '/00000000-0000-4000-8000-000000000001.zip')},"
                f"'filename',{literal('exam_bundle_' + self.sid + '.zip')},"
                f"'sha256',{literal('a' * 64)},'size_bytes',1024));"
            )
        self.sql(MIGRATION_035.read_text(encoding="utf-8"))
        self.assertEqual(self.value("SELECT count(*) FROM private_export_legacy_identity;"), "0")
        with self.assertRaises(ExportFailure) as err:
            self.ledger.legacy_version(self.identity.session_id, self.identity.owner_id, self.identity.revision)
        self.assertEqual((err.exception.code, err.exception.http_status), ("ERR_EXPORT_SNAPSHOT_INVALID", 409))


# The two classes above reuse the RPC020 fixture only; its own cases run once, in
# Rpc035RegressionTests.
for _cls in (Rpc035IdentityTests, Rpc035BackfillTests):
    for _name in dir(rpc020.PrivateExportPostgresTests):
        if _name.startswith("test_"):
            setattr(_cls, _name, None)
