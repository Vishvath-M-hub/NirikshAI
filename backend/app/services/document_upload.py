import logging
import os
import secrets
from pathlib import Path

import pymupdf
from fastapi import UploadFile

logger = logging.getLogger(__name__)

DEFAULT_MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024
MAX_UPLOAD_SIZE_BYTES = int(
    os.getenv(
        "MAX_DOCUMENT_UPLOAD_SIZE_BYTES",
        str(DEFAULT_MAX_UPLOAD_SIZE_BYTES),
    )
)
if MAX_UPLOAD_SIZE_BYTES < 1:
    raise ValueError("MAX_DOCUMENT_UPLOAD_SIZE_BYTES must be positive")

STORAGE_DIR = Path(
    os.getenv(
        "DOCUMENT_STORAGE_DIR",
        str(Path(__file__).resolve().parents[2] / "data" / "uploads"),
    )
).resolve()
PDF_CONTENT_TYPE = "application/pdf"
READ_CHUNK_SIZE = 64 * 1024
MAX_PDF_PAGES = 300


class UploadValidationError(ValueError):
    pass


class UploadStorageError(OSError):
    pass


async def read_validated_pdf(
    upload: UploadFile, max_size_bytes: int | None = None
) -> bytes:
    if max_size_bytes is None:
        max_size_bytes = MAX_UPLOAD_SIZE_BYTES
    filename = upload.filename
    if not filename or not filename.strip() or not filename.casefold().endswith(".pdf"):
        raise UploadValidationError("A PDF filename ending in .pdf is required.")
    if len(filename) > 255 or "\x00" in filename:
        raise UploadValidationError("The supplied filename is invalid.")

    contents = bytearray()
    while True:
        remaining = max_size_bytes + 1 - len(contents)
        if remaining <= 0:
            break
        block = await upload.read(min(READ_CHUNK_SIZE, remaining))
        if not block:
            break
        contents.extend(block)
        if len(contents) > max_size_bytes:
            raise UploadValidationError(
                f"File exceeds the maximum size of {max_size_bytes} bytes."
            )

    if not contents:
        raise UploadValidationError("Empty files are not allowed.")
    if not contents.startswith(b"%PDF-"):
        raise UploadValidationError("The uploaded file is not a valid PDF.")

    try:
        with pymupdf.open(stream=bytes(contents), filetype="pdf") as document:
            if not document.is_pdf or document.is_repaired or document.page_count < 1:
                raise UploadValidationError("The uploaded file is not a valid PDF.")
            if document.page_count > MAX_PDF_PAGES:
                raise UploadValidationError(
                    f"PDF exceeds the maximum page count of {MAX_PDF_PAGES}."
                )
    except UploadValidationError:
        raise
    except (pymupdf.FileDataError, ValueError, RuntimeError) as exc:
        raise UploadValidationError("The uploaded file is not a valid PDF.") from exc

    return bytes(contents)


def store_pdf(contents: bytes, storage_dir: Path | None = None) -> str:
    if storage_dir is None:
        storage_dir = STORAGE_DIR
    try:
        storage_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise UploadStorageError("Could not prepare document storage.") from exc

    for _ in range(3):
        storage_key = f"{secrets.token_hex(16)}.pdf"
        target = storage_dir / storage_key
        try:
            descriptor = os.open(
                target,
                os.O_WRONLY | os.O_CREAT | os.O_EXCL,
                0o600,
            )
        except FileExistsError:
            continue
        except OSError as exc:
            raise UploadStorageError("Could not store the uploaded document.") from exc

        try:
            with os.fdopen(descriptor, "wb") as stored_file:
                stored_file.write(contents)
        except OSError as exc:
            try:
                target.unlink(missing_ok=True)
            except OSError:
                logger.exception("Could not remove an incomplete document upload.")
            raise UploadStorageError(
                "Could not store the uploaded document."
            ) from exc
        return storage_key

    raise UploadStorageError("Could not allocate a unique document storage key.")


def remove_stored_pdf(
    storage_key: str, storage_dir: Path | None = None
) -> None:
    if Path(storage_key).name != storage_key:
        raise ValueError("Storage key must be a filename, not a path.")
    if storage_dir is None:
        storage_dir = STORAGE_DIR
    (storage_dir / storage_key).unlink(missing_ok=True)
