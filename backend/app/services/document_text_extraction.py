import logging
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

import pymupdf
try:
    import cv2
    import numpy as np
except ImportError:  # pragma: no cover
    cv2 = None
    np = None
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


def _assess_and_ocr_scanned_page(page: Any) -> tuple[str, dict[str, Any]]:
    """Uses PyMuPDF + OpenCV scan enhancement and optional Tesseract OCR for scanned pages."""
    quality: dict[str, Any] = {
        "extraction_method": "scanned_image",
        "scan_sharpness": None,
        "extraction_confidence": 0.0,
        "ocr_attempted": False,
    }
    if cv2 is None or np is None:
        return "", quality

    try:
        pix = page.get_pixmap(dpi=200)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(
            pix.height, pix.width, pix.n
        )
        gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY) if pix.n >= 3 else img
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        quality["scan_sharpness"] = round(sharpness, 2)

        # Enhance contrast / binarize for cleaner OCR
        denoised = cv2.GaussianBlur(gray, (3, 3), 0)
        enhanced = cv2.adaptiveThreshold(
            denoised,
            255,
            cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY,
            31,
            11,
        )

        tesseract_bin = shutil.which("tesseract")
        if tesseract_bin:
            quality["ocr_attempted"] = True
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                tmp_path = Path(tmp.name)
            try:
                cv2.imwrite(str(tmp_path), enhanced)
                proc = subprocess.run(
                    [tesseract_bin, str(tmp_path), "stdout", "--psm", "6"],
                    capture_output=True,
                    text=True,
                    timeout=20,
                    check=False,
                )
                ocr_text = (proc.stdout or "").strip()
                if ocr_text:
                    quality["extraction_method"] = "ocr_enhanced"
                    quality["extraction_confidence"] = round(
                        min(0.88, 0.55 + min(sharpness, 300.0) / 900.0), 2
                    )
                    return ocr_text, quality
            finally:
                tmp_path.unlink(missing_ok=True)
    except Exception:
        LOGGER.debug("opencv_ocr_fallback_failed", exc_info=True)

    return "", quality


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
                page_meta: dict[str, Any] = {
                    "extraction_method": "native_text",
                    "extraction_confidence": 0.96 if len(text.strip()) >= 80 else 0.65,
                }
                if not text.strip():
                    ocr_text, scan_meta = _assess_and_ocr_scanned_page(page)
                    if ocr_text:
                        text = ocr_text
                    page_meta = scan_meta

                total_chars += len(text)
                if total_chars > MAX_EXTRACTED_TEXT_CHARS:
                    raise DocumentTooLargeError(
                        "Stored document exceeds the maximum extractable text size."
                    )
                pages.append(
                    {
                        "page_number": page_number,
                        "text": text,
                        **page_meta,
                    }
                )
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
