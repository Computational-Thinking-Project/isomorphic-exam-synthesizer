"""EXT-03 G1/G2 reader-to-builder: R09 cases through ``ExportSnapshotReader`` (F115-01).

``test_snapshot_r09.py`` builds ``RawSnapshotRows`` directly. Here the same rows go
through the real reader and adapter, with a PostgREST stub that applies both the
filters and the ``select`` projection. A field the reader does not select (a frozen
policy, a Revert report, the job payload) is therefore missing in the builder, and
the case fails, as it would against PostgREST.
"""

from copy import deepcopy
from dataclasses import replace
from types import SimpleNamespace

import pytest
from snapshot_fixtures import OWNER_ID, SESSION_ID
from test_snapshot_q01 import Q01Client
from test_snapshot_r09 import PLACEHOLDER, SOURCE_SOLUTION, _fallback_rows, _revert_rows, _rows

from app.models.schemas import ReviewDomainException
from app.services.exporter.snapshot_adapter import load_approved_export_snapshot
from app.services.exporter.snapshot_builder import build_approved_snapshot

PROVENANCE_TABLES = {"generation_target_results", "generation_job_snapshots"}


class ProjectingQuery:
    """Filter first (filter columns need not be selected), then keep only the selected columns."""

    def __init__(self, client, name):
        self.client, self.name = client, name
        self.columns: list[str] | None = None
        self.filters: list[tuple[str, str, object]] = []

    def select(self, columns, *_a, **_k):
        self.columns = [c.strip() for c in columns.split(",")]
        return self

    def eq(self, field, value):
        self.filters.append(("eq", field, value))
        return self

    def in_(self, field, values):
        self.filters.append(("in", field, list(values)))
        return self

    def execute(self):
        self.client.calls.append(self.name)
        self.client.selected.setdefault(self.name, self.columns)
        rows = self.client.rows(self.name)
        for kind, field, value in self.filters:
            rows = [
                r
                for r in rows
                if (r.get(field) == value if kind == "eq" else r.get(field) in value)
            ]
        assert self.columns, f"{self.name}: select() must name its columns"
        return SimpleNamespace(data=deepcopy([{c: r.get(c) for c in self.columns} for r in rows]))


class ProjectingClient(Q01Client):
    def __init__(self, rows):
        super().__init__(rows)
        self.selected: dict[str, list[str] | None] = {}

    def table(self, name):
        return ProjectingQuery(self, name)


async def _load(rows, *, verifier=True):
    user, provenance = ProjectingClient(rows), ProjectingClient(rows)
    snapshot = await load_approved_export_snapshot(
        user, SESSION_ID, OWNER_ID, provenance_db=provenance if verifier else None
    )
    return snapshot, user, provenance


async def _rejected(rows, *, verifier=True):
    with pytest.raises(ReviewDomainException) as caught:
        await _load(rows, verifier=verifier)
    assert (caught.value.status_code, caught.value.error_code) == (
        409,
        "ERR_EXPORT_SNAPSHOT_INVALID",
    )


ACCEPTED = {
    "legacy-1.0-clone-null": lambda: _rows(solution=None, mapping_version="1.0"),
    "legacy-1.0-clone-placeholder": lambda: _rows(solution=PLACEHOLDER, mapping_version="1.0"),
    "mixed-1.1-clone-null": lambda: _rows(solution=None, mapping_version="1.1"),
    "mixed-1.1-clone-blank": lambda: _rows(solution="", mapping_version="1.1"),
    "mixed-1.1-clone-placeholder": lambda: _rows(solution=PLACEHOLDER, mapping_version="1.1"),
    "mixed-1.2-clone-placeholder": lambda: _rows(solution=PLACEHOLDER, mapping_version="1.2"),
    "shuffle-only-1.2": lambda: _rows(
        solution=PLACEHOLDER,
        mapping_version="1.2",
        clone_slot_kind="AI_RESULT",
        ledger_kind="ORIGINAL_CLONE",
        generation_mode="shuffle_only",
    ),
    "fallback-on-ai-slot": _fallback_rows,
    "revert-without-ledger": _revert_rows,
}


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ACCEPTED, ids=list(ACCEPTED))
async def test_reader_to_builder_accepts_what_the_builder_accepts(case):
    rows = ACCEPTED[case]()
    snapshot, user, provenance = await _load(rows)
    direct = build_approved_snapshot(rows)
    # Same snapshot and identity as the builder over unprojected rows: the reader
    # selected every column the R09 rule needs.
    assert snapshot.revision == direct.revision
    assert snapshot.versions[0].questions[0].solution_md in {"", PLACEHOLDER}
    # Ownership and content come from the RLS client; the verifier only reads provenance.
    assert not PROVENANCE_TABLES & set(user.calls)
    assert set(provenance.calls) == PROVENANCE_TABLES


@pytest.mark.asyncio
async def test_reader_selects_the_frozen_policy_and_revert_evidence():
    _, user, provenance = await _load(_revert_rows())
    job = set(provenance.selected["generation_job_snapshots"])
    assert {
        "mapping_version",
        "generation_mode",
        "public_modes",
        "canonical_dimensions",
        "confirmed_source_hash",
        "snapshot_payload",
    } <= job
    questions = set(user.selected["version_questions"])
    assert {
        "is_reverted",
        "validation_report",
        "has_warning",
        "regenerated_from_id",
        "canonical_question_no",
        "canonical_solution_md",
    } <= questions


@pytest.mark.asyncio
async def test_revert_without_ledger_still_reads_the_frozen_job():
    rows = _revert_rows()
    assert rows.provenance_results == ()
    _, _, provenance = await _load(rows)
    assert provenance.calls.count("generation_job_snapshots") == 1


REJECTED = {
    "ai-slot-1.1-null": lambda: _rows(
        solution=None, mapping_version="1.1", clone_slot_kind="AI_RESULT"
    ),
    "ai-slot-1.2-placeholder": lambda: _rows(
        solution=PLACEHOLDER,
        mapping_version="1.2",
        clone_slot_kind="AI_RESULT",
        ledger_kind="AI_RESULT",
    ),
    "clone-ledger-on-ai-slot": lambda: _rows(
        solution=None,
        mapping_version="1.1",
        clone_slot_kind="AI_RESULT",
        ledger_kind="ORIGINAL_CLONE",
    ),
    "clone-with-frozen-solution": lambda: _rows(
        solution=None, mapping_version="1.1", source_solution=SOURCE_SOLUTION
    ),
    "fallback-on-clone-slot": lambda: _fallback_rows(clone_slot_kind="ORIGINAL_CLONE"),
    "fallback-other-source": lambda: _fallback_rows(
        report_overrides={"source_fingerprint": "d" * 64}
    ),
    "revert-frozen-solution": lambda: _revert_rows(source_solution=SOURCE_SOLUTION),
    "revert-wrong-reason": lambda: _revert_rows(report_overrides={"reason": "ACCEPT"}),
    "revert-wrong-source-hash": lambda: _revert_rows(
        report_overrides={"confirmed_source_hash": "e" * 64}
    ),
    "missing-ledger": lambda: replace(
        _rows(solution=PLACEHOLDER, mapping_version="1.1"), provenance_results=()
    ),
    "missing-job": lambda: replace(
        _rows(solution=PLACEHOLDER, mapping_version="1.1"), provenance_snapshots=()
    ),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("case", REJECTED, ids=list(REJECTED))
async def test_reader_to_builder_rejects_invalid_or_missing_evidence(case):
    await _rejected(REJECTED[case]())


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["mixed-1.1-clone-placeholder", "revert-without-ledger"])
async def test_missing_verifier_fails_closed(case):
    await _rejected(ACCEPTED[case](), verifier=False)
