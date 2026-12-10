import logging
import time
from pathlib import Path
from typing import Any

import pymupdf
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import SQLAlchemyError

from app.models import Document
from app.services import document_upload

LOGGER = logging.getLogger(__name__)


class DocumentTextExtractionError(Exception):
    """Base error for stored-document text extraction."""


class StoredDocumentNotFoundError(DocumentTextExtractionError):
    pass


class DocumentApplicationMismatchError(DocumentTextExtractionError):
    pass


class StoredFileNotFoundError(DocumentTextExtractionError):
    pass


class InvalidStoredPdfError(DocumentTextExtractionError):
    pass


class NoExtractableTextError(DocumentTextExtractionError):
    pass


class DocumentTooLargeError(DocumentTextExtractionError):
    pass


class UnsafeStorageKeyError(DocumentTextExtractionError):
    pass


MAX_EXTRACTED_TEXT_CHARS = 1_000_000


def resolve_stored_pdf_path(
    storage_key: str | None, storage_dir: Path | None = None
) -> Path:
    directory = (
        Path(storage_dir).resolve()
        if storage_dir is not None
        else document_upload.STORAGE_DIR.resolve()
    )
    if (
        not isinstance(storage_key, str)
        or not storage_key
        or Path(storage_key).name != storage_key
        or Path(storage_key).suffix.casefold() != ".pdf"
    ):
        raise UnsafeStorageKeyError("Stored document path is invalid.")

    try:
        resolved_path = (directory / storage_key).resolve(strict=True)
    except FileNotFoundError as exc:
        raise StoredFileNotFoundError("Stored document file was not found.") from exc
    except OSError as exc:
        raise DocumentTextExtractionError(
            "Could not access the stored document file."
        ) from exc

    try:
        resolved_path.relative_to(directory)
    except ValueError as exc:
        raise UnsafeStorageKeyError("Stored document path is invalid.") from exc

    if not resolved_path.is_file():
        raise StoredFileNotFoundError("Stored document file was not found.")
    return resolved_path


def extract_pdf_text(path: Path) -> list[dict[str, Any]]:
    try:
        with pymupdf.open(path) as pdf:
            if not pdf.is_pdf or pdf.is_repaired:
                raise InvalidStoredPdfError("Stored document is not a readable PDF.")
            if pdf.page_count > document_upload.MAX_PDF_PAGES:
                raise DocumentTooLargeError(
                    "Stored document exceeds the maximum page count."
                )

            pages = []
            total_chars = 0
            for page_number, page in enumerate(pdf, start=1):
                text = page.get_text("text")
                total_chars += len(text)
                if total_chars > MAX_EXTRACTED_TEXT_CHARS:
                    raise DocumentTooLargeError(
                        "Stored document exceeds the maximum extractable text size."
                    )
                pages.append({"page_number": page_number, "text": text})
    except DocumentTooLargeError:
        raise
    except InvalidStoredPdfError:
        raise
    except (pymupdf.FileDataError, OSError, RuntimeError, ValueError) as exc:
        raise InvalidStoredPdfError("Stored document is not a readable PDF.") from exc

    if not any(page["text"].strip() for page in pages):
        raise NoExtractableTextError(
            "No extractable text was found. The PDF may be blank or image-only; "
            "OCR is not performed."
        )
    return pages


async def extract_document_text(
    document_id: int,
    session: AsyncSession,
    application_id: int | None = None,
    storage_dir: Path | None = None,
) -> list[dict[str, Any]]:
    lookup_started = time.perf_counter()
    try:
        document = await session.get(Document, document_id)
    except SQLAlchemyError as exc:
        LOGGER.warning(
            "document_metadata_lookup_failed elapsed_seconds=%.3f error_type=%s",
            time.perf_counter() - lookup_started,
            type(exc).__name__,
        )
        raise
    LOGGER.info(
        "document_metadata_lookup_completed elapsed_seconds=%.3f found=%s",
        time.perf_counter() - lookup_started,
        document is not None,
    )
    if document is None:
        raise StoredDocumentNotFoundError("Document not found.")
    if (
        application_id is not None
        and document.application_id != application_id
    ):
        raise DocumentApplicationMismatchError(
            "Document does not belong to the specified application."
        )

    file_started = time.perf_counter()
    try:
        path = resolve_stored_pdf_path(document.storage_key, storage_dir)
    except DocumentTextExtractionError as exc:
        LOGGER.warning(
            "stored_pdf_resolution_failed elapsed_seconds=%.3f error_type=%s",
            time.perf_counter() - file_started,
            type(exc).__name__,
        )
        raise
    LOGGER.info(
        "stored_pdf_resolved elapsed_seconds=%.3f",
        time.perf_counter() - file_started,
    )

    extraction_started = time.perf_counter()
    try:
        pages = extract_pdf_text(path)
    except DocumentTextExtractionError as exc:
        LOGGER.warning(
            "pdf_text_extraction_failed elapsed_seconds=%.3f error_type=%s",
            time.perf_counter() - extraction_started,
            type(exc).__name__,
        )
        raise
    LOGGER.info(
        "pdf_text_extraction_completed elapsed_seconds=%.3f "
        "pages=%d extracted_chars=%d",
        time.perf_counter() - extraction_started,
        len(pages),
        sum(len(page["text"]) for page in pages),
    )
    return pages
