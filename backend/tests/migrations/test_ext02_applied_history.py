"""EXT-02: migrations already applied on the target DB must stay byte-identical (no PostgreSQL).

The target DB applied 028..029c (Q05 on #114); later EXT-02 changes go into new forward migrations.
"""

import pytest

from tests.migrations.test_ext02_followup_pg import APPLIED_FILES, ROOT, applied_sql


def normalized(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


@pytest.mark.parametrize("name", APPLIED_FILES)
def test_applied_migration_is_unchanged_in_this_checkout(name: str) -> None:
    local = (ROOT / "backend/migrations" / name).read_bytes()
    assert normalized(local) == normalized(applied_sql(name).encode("utf-8"))
