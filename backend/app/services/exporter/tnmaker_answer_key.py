"""EXT-03 I-EXT-04: answer key in the format TNMaker imports (Mcmix layout).

TNMaker grades its own printed answer sheets with a phone camera. Its answer key
import takes the Excel file of the Mcmix mixer: one sheet, header row
``mamon, made, cautron, dapan`` and one row per question of each exam code, in
display order (https://tnmaker.net/huong-dan/nap-dap-an-nhanh/, sample file
"Định dạng Mcmix (TNMaker)"). The teacher uploads the file to TNMaker's QR page and
scans the QR in the app, which fills the key for every exam code.

This module only builds the file from the approved snapshot. It prints no
answer sheet: the sheet layout is TNMaker's own and is not published, so
``omr_bubbles`` stays closed until a printed, filled and scanned sheet is
recorded under I-EXT-04.
"""

import re
import zipfile
from io import BytesIO
from typing import Iterator
from xml.sax.saxutils import escape

from app.services.exporter.bundle_models import ApprovedExportSnapshot, revalidate_snapshot

HEADER = ("mamon", "made", "cautron", "dapan")
XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_SUBJECT_CODE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


class TnmakerKeyError(ValueError):
    """The snapshot cannot be expressed as a TNMaker answer key."""


def tnmaker_rows(
    snapshot: ApprovedExportSnapshot, *, subject_code: str = "de"
) -> Iterator[tuple[str, str, int, str]]:
    """Yield ``(mamon, made, cautron, dapan)`` for every display question.

    ``made`` is the public exam code as printed on the exam (kept as text, so a
    leading zero would survive), ``cautron`` the display question number and
    ``dapan`` the display key after option shuffling.
    """
    if not _SUBJECT_CODE.fullmatch(subject_code):
        raise TnmakerKeyError("subject_code must be 1-32 letters, digits, '-' or '_'")
    snapshot = revalidate_snapshot(snapshot)
    for version in snapshot.versions:
        if not version.code.isdigit():
            # TNMaker reads the exam code from filled digit bubbles.
            raise TnmakerKeyError(f"exam code {version.code!r} is not all digits")
        for question in version.questions:
            yield subject_code, version.code, question.question_no, question.correct_key


def _cell(ref: str, value: str | int) -> str:
    if isinstance(value, int):
        return f'<c r="{ref}"><v>{value}</v></c>'
    return f'<c r="{ref}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'


def _sheet_xml(rows: list[tuple[str | int, ...]]) -> str:
    lines = []
    for index, row in enumerate(rows, start=1):
        cells = "".join(_cell(f"{col}{index}", value) for col, value in zip("ABCD", row))
        lines.append(f'<row r="{index}">{cells}</row>')
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{''.join(lines)}</sheetData></worksheet>"
    )


_PARTS = {
    "[Content_Types].xml": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" '
        'ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/'
        'vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/'
        'vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    ),
    "_rels/.rels": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/'
        '2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    ),
    "xl/workbook.xml": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ),
    "xl/_rels/workbook.xml.rels": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/'
        '2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    ),
}


def build_tnmaker_xlsx(snapshot: ApprovedExportSnapshot, *, subject_code: str = "de") -> bytes:
    """One-sheet .xlsx with the TNMaker (Mcmix) header and rows; deterministic bytes."""
    rows: list[tuple[str | int, ...]] = [HEADER, *tnmaker_rows(snapshot, subject_code=subject_code)]
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, xml in [*_PARTS.items(), ("xl/worksheets/sheet1.xml", _sheet_xml(rows))]:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, xml)
    return buffer.getvalue()
