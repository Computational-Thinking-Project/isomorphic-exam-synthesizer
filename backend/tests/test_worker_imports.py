"""Cold worker imports must not initialize unrelated API/model clients."""

import subprocess
import sys
from pathlib import Path

import pytest


@pytest.mark.parametrize("module", [
    "app.services.pdf_inspection",
    "app.services.validator.worker",
])
def test_worker_import_does_not_load_model_or_blueprint_stack(module):
    result = subprocess.run(
        [sys.executable, "-c", (
            f"import {module}; import sys; "
            "assert not any(name in sys.modules for name in "
            "('google.genai', 'supabase', 'docx', 'app.services.blueprint.adapters'))"
        )],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 0, result.stderr


def test_pdf_parser_retains_worker_exports():
    from app.services import pdf_inspection
    from app.services.parser import pdf_parser

    assert pdf_parser.inspect_pdf is pdf_inspection.inspect_pdf
    assert pdf_parser.PdfFileError is pdf_inspection.PdfFileError
    assert pdf_parser.MAX_PDF_BYTES == pdf_inspection.MAX_PDF_BYTES
    assert pdf_parser.MAX_PDF_PAGES == pdf_inspection.MAX_PDF_PAGES
