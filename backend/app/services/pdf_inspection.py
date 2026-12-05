"""Small import boundary for isolated PDF container inspection."""

import io
import logging

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_PDF_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 10


class PdfFileError(ValueError):
    pass


def inspect_pdf(file_bytes: bytes) -> int:
    """Called in a killable worker, without rendering or extracting page content."""
    if not file_bytes or len(file_bytes) > MAX_PDF_BYTES:
        raise PdfFileError("PDF_FILE_SIZE")
    if not file_bytes.startswith(b"%PDF-"):
        raise PdfFileError("PDF_FILE_INVALID")
    pdf_logger = logging.getLogger("pypdf")
    previous_level = pdf_logger.level
    pdf_logger.setLevel(logging.CRITICAL + 1)
    try:
        reader = PdfReader(io.BytesIO(file_bytes), strict=True)
        if reader.is_encrypted:
            raise PdfFileError("PDF_FILE_ENCRYPTED")
        count = len(reader.pages)
    except PdfFileError:
        raise
    except (PdfReadError, ValueError, TypeError, KeyError, OSError, RecursionError, NotImplementedError):
        raise PdfFileError("PDF_FILE_INVALID") from None
    finally:
        pdf_logger.setLevel(previous_level)
    if not 1 <= count <= MAX_PDF_PAGES:
        raise PdfFileError("PDF_PAGE_LIMIT")
    return count

