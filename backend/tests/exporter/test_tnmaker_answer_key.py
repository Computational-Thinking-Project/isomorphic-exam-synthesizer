"""TNMaker answer key (Mcmix layout) built from the approved snapshot (I-EXT-04)."""

import re
import zipfile
from io import BytesIO

import pytest
from snapshot_fixtures import golden_rows, to_rows

from app.services.exporter.snapshot_builder import build_approved_snapshot
from app.services.exporter.tnmaker_answer_key import (
    HEADER,
    TnmakerKeyError,
    build_tnmaker_xlsx,
    tnmaker_rows,
)


@pytest.fixture
def snapshot():
    return build_approved_snapshot(to_rows(golden_rows()))


def _sheet_rows(data: bytes) -> list[list[str]]:
    with zipfile.ZipFile(BytesIO(data)) as archive:
        assert archive.testzip() is None
        names = set(archive.namelist())
        assert {"[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"} <= names
        xml = archive.read("xl/worksheets/sheet1.xml").decode()
    rows = []
    for row in re.findall(r"<row [^>]*>(.*?)</row>", xml):
        rows.append(re.findall(r"<(?:t|v)>(.*?)</(?:t|v)>", row))
    return rows


def test_rows_follow_display_order_and_display_keys(snapshot):
    rows = list(tnmaker_rows(snapshot, subject_code="toan"))
    expected = [
        ("toan", v.code, q.question_no, q.correct_key)
        for v in snapshot.versions
        for q in v.questions
    ]
    assert rows == expected
    assert {made for _, made, _, _ in rows} == {v.code for v in snapshot.versions}


def test_xlsx_has_one_sheet_with_the_mcmix_header(snapshot):
    rows = _sheet_rows(build_tnmaker_xlsx(snapshot))
    assert rows[0] == list(HEADER)
    body = [tuple(r) for r in rows[1:]]
    assert body == [(m, d, str(c), k) for m, d, c, k in tnmaker_rows(snapshot)]


def test_exam_code_is_text_so_leading_zero_would_survive(snapshot):
    with zipfile.ZipFile(BytesIO(build_tnmaker_xlsx(snapshot))) as archive:
        xml = archive.read("xl/worksheets/sheet1.xml").decode()
    code = snapshot.versions[0].code
    assert f'<c r="B2" t="inlineStr"><is><t>{code}</t></is></c>' in xml
    assert '<c r="C2"><v>1</v></c>' in xml


def test_output_is_deterministic(snapshot):
    assert build_tnmaker_xlsx(snapshot) == build_tnmaker_xlsx(snapshot)


@pytest.mark.parametrize("subject", ["", "toán", "a b", "x" * 33])
def test_subject_code_is_restricted(snapshot, subject):
    with pytest.raises(TnmakerKeyError):
        list(tnmaker_rows(snapshot, subject_code=subject))


def test_non_digit_exam_code_is_rejected(snapshot):
    version = snapshot.versions[0].model_copy(update={"code": "A1"})
    other = snapshot.model_copy(update={"versions": (version, *snapshot.versions[1:])})
    with pytest.raises(TnmakerKeyError):
        list(tnmaker_rows(other))
