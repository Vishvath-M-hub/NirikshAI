from collections.abc import Iterator
from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient

import database
from app.models import Application, Document
from app.services import document_text_extraction
from main import app


class FakeSession:
    def __init__(self, document: Document | None):
        self.document = document

    async def get(self, model, document_id):
        if model is Application:
            return Application(id=document_id, institution_id=42)
        assert model is Document
        return self.document if self.document and self.document.id == document_id else None


@pytest.fixture
def extraction_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[TestClient, dict[str, Document | None], Path]]:
    storage_dir = tmp_path / "private_uploads"
    storage_dir.mkdir()
    state: dict[str, Document | None] = {"document": None}
    monkeypatch.setattr(
        document_text_extraction.document_upload,
        "STORAGE_DIR",
        storage_dir,
    )

    async def override_get_db():
        yield FakeSession(state["document"])

    app.dependency_overrides[database.get_db] = override_get_db
    try:
        yield TestClient(app), state, storage_dir
    finally:
        app.dependency_overrides.pop(database.get_db, None)


def create_pdf(path: Path, texts: list[str]) -> None:
    with pymupdf.open() as pdf:
        for text in texts:
            page = pdf.new_page()
            if text:
                page.insert_text((72, 72), text)
        pdf.save(path)


def set_document(
    state: dict[str, Document | None],
    storage_key: str,
    application_id: int = 42,
) -> None:
    state["document"] = Document(
        id=7,
        application_id=application_id,
        original_filename="uploaded.pdf",
        storage_key=storage_key,
        content_type="application/pdf",
        file_size=1,
    )


def test_extracts_text_per_physical_page(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path]
) -> None:
    client, state, storage_dir = extraction_client
    stored_file = storage_dir / "random-key.pdf"
    create_pdf(stored_file, ["First page text", "Second page text"])
    set_document(state, stored_file.name)

    response = client.post(
        "/applications/42/documents/7/extract-text"
    )

    assert response.status_code == 200
    assert response.json() == {
        "document_id": 7,
        "application_id": 42,
        "pages": [
            {"page_number": 1, "text": "First page text\n"},
            {"page_number": 2, "text": "Second page text\n"},
        ],
    }
    assert str(storage_dir) not in response.text


def test_missing_document_returns_404(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path]
) -> None:
    client, _, _ = extraction_client

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


def test_missing_stored_file_returns_404(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path]
) -> None:
    client, state, _ = extraction_client
    set_document(state, "missing.pdf")

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 404
    assert response.json() == {"detail": "Stored document file was not found."}


def test_invalid_pdf_returns_safe_error(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path]
) -> None:
    client, state, storage_dir = extraction_client
    (storage_dir / "invalid.pdf").write_bytes(b"not a pdf")
    set_document(state, "invalid.pdf")

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 422
    assert response.json() == {"detail": "Stored document is not a readable PDF."}
    assert str(storage_dir) not in response.text


@pytest.mark.parametrize(
    ("limit_name", "limit", "texts"),
    [
        ("MAX_PDF_PAGES", 1, ["First page", "Second page"]),
        ("MAX_EXTRACTED_TEXT_CHARS", 5, ["More than five characters"]),
    ],
)
def test_oversized_stored_pdf_is_rejected(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path],
    monkeypatch: pytest.MonkeyPatch,
    limit_name: str,
    limit: int,
    texts: list[str],
) -> None:
    client, state, storage_dir = extraction_client
    stored_file = storage_dir / "large.pdf"
    create_pdf(stored_file, texts)
    set_document(state, stored_file.name)
    if limit_name == "MAX_PDF_PAGES":
        monkeypatch.setattr(
            document_text_extraction.document_upload,
            limit_name,
            limit,
        )
    else:
        monkeypatch.setattr(document_text_extraction, limit_name, limit)

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 413
    assert "maximum" in response.json()["detail"]


@pytest.mark.parametrize("texts", [[], [""]])
def test_blank_or_image_only_pdf_reports_no_extractable_text(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path],
    texts: list[str],
) -> None:
    client, state, storage_dir = extraction_client
    if texts:
        with pymupdf.open() as image:
            page = image.new_page()
            page.draw_rect(pymupdf.Rect(50, 50, 150, 150), fill=(0, 0, 0))
            image.save(storage_dir / "blank.pdf")
    else:
        with pymupdf.open() as blank:
            blank.new_page()
            blank.save(storage_dir / "blank.pdf")
    set_document(state, "blank.pdf")

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 422
    assert "No extractable text" in response.json()["detail"]
    assert "OCR is not performed" in response.json()["detail"]


def test_document_from_another_application_is_not_exposed(
    extraction_client: tuple[TestClient, dict[str, Document | None], Path]
) -> None:
    client, state, _ = extraction_client
    set_document(state, "does-not-need-to-be-read.pdf", application_id=99)

    response = client.post("/applications/42/documents/7/extract-text")

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


def test_storage_key_cannot_escape_storage_directory(tmp_path: Path) -> None:
    with pytest.raises(document_text_extraction.UnsafeStorageKeyError):
        document_text_extraction.resolve_stored_pdf_path(
            "..\\outside.pdf",
            tmp_path,
        )
