from collections.abc import Iterator
from pathlib import Path

import pymupdf
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

import database
from app.models import Application
from app.services import document_upload
from main import app


class FakeSession:
    def __init__(
        self,
        application_exists: bool = True,
        fail_commit: bool = False,
        fail_lookup: bool = False,
    ):
        self.application_exists = application_exists
        self.fail_commit = fail_commit
        self.fail_lookup = fail_lookup
        self.document = None
        self.rolled_back = False

    async def get(self, model, application_id):
        assert model is Application
        if self.fail_lookup:
            raise SQLAlchemyError("database detail must not be returned")
        if not self.application_exists:
            return None
        return Application(id=application_id, institution_id=42)

    def add(self, document) -> None:
        self.document = document

    async def flush(self) -> None:
        self.document.id = 501

    async def commit(self) -> None:
        if self.fail_commit:
            raise SQLAlchemyError("database detail must not be returned")

    async def rollback(self) -> None:
        self.rolled_back = True


@pytest.fixture
def upload_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[TestClient, FakeSession]]:
    session = FakeSession()
    monkeypatch.setattr(document_upload, "STORAGE_DIR", tmp_path / "private_uploads")

    async def override_get_db():
        yield session

    app.dependency_overrides[database.get_db] = override_get_db
    try:
        yield TestClient(app), session
    finally:
        app.dependency_overrides.pop(database.get_db, None)


def valid_pdf(page_count: int = 1) -> bytes:
    with pymupdf.open() as pdf:
        for _ in range(page_count):
            pdf.new_page()
        return pdf.tobytes()


def test_successful_pdf_upload_stores_random_file_and_metadata(
    upload_client: tuple[TestClient, FakeSession], tmp_path: Path
) -> None:
    client, session = upload_client
    contents = valid_pdf()

    response = client.post(
        "/applications/42/documents",
        files={"file": ("evidence.pdf", contents, "text/plain")},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["id"] == 501
    assert payload["application_id"] == 42
    assert payload["original_filename"] == "evidence.pdf"
    assert payload["content_type"] == "application/pdf"
    assert payload["file_size"] == len(contents)
    assert payload["upload_status"] == "stored"
    assert payload["storage_key"].endswith(".pdf")
    assert Path(payload["storage_key"]).name == payload["storage_key"]
    assert (tmp_path / "private_uploads" / payload["storage_key"]).read_bytes() == contents
    assert session.document.application_id == 42


def test_invalid_pdf_is_rejected(upload_client: tuple[TestClient, FakeSession]) -> None:
    client, _ = upload_client

    response = client.post(
        "/applications/42/documents",
        files={"file": ("not-a-pdf.pdf", b"%PDF-1.7\nnot a real PDF", "application/pdf")},
    )

    assert response.status_code == 400
    assert "valid PDF" in response.json()["detail"]


def test_empty_file_is_rejected(upload_client: tuple[TestClient, FakeSession]) -> None:
    client, _ = upload_client

    response = client.post(
        "/applications/42/documents",
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )

    assert response.status_code == 400
    assert "Empty files" in response.json()["detail"]


def test_oversized_file_is_rejected(
    upload_client: tuple[TestClient, FakeSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, _ = upload_client
    monkeypatch.setattr(document_upload, "MAX_UPLOAD_SIZE_BYTES", 20)

    response = client.post(
        "/applications/42/documents",
        files={"file": ("large.pdf", valid_pdf(), "application/pdf")},
    )

    assert response.status_code == 400
    assert "maximum size" in response.json()["detail"]


def test_pdf_with_too_many_pages_is_rejected(
    upload_client: tuple[TestClient, FakeSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = upload_client
    monkeypatch.setattr(document_upload, "MAX_PDF_PAGES", 1)

    response = client.post(
        "/applications/42/documents",
        files={"file": ("large.pdf", valid_pdf(2), "application/pdf")},
    )

    assert response.status_code == 400
    assert "maximum page count of 1" in response.json()["detail"]


def test_nonexistent_application_is_rejected_without_storing_file(
    upload_client: tuple[TestClient, FakeSession], tmp_path: Path
) -> None:
    client, session = upload_client
    session.application_exists = False

    response = client.post(
        "/applications/999/documents",
        files={"file": ("evidence.pdf", valid_pdf(), "application/pdf")},
    )

    assert response.status_code == 404
    assert not (tmp_path / "private_uploads").exists()


def test_database_lookup_failure_returns_safe_service_unavailable(
    upload_client: tuple[TestClient, FakeSession],
) -> None:
    client, session = upload_client
    session.fail_lookup = True

    response = client.post(
        "/applications/42/documents",
        files={"file": ("evidence.pdf", valid_pdf(), "application/pdf")},
    )

    assert response.status_code == 503
    assert response.json() == {"detail": "Could not load application metadata."}
    assert "database detail" not in response.text


def test_database_failure_removes_stored_file(
    upload_client: tuple[TestClient, FakeSession], tmp_path: Path
) -> None:
    client, session = upload_client
    session.fail_commit = True

    response = client.post(
        "/applications/42/documents",
        files={"file": ("evidence.pdf", valid_pdf(), "application/pdf")},
    )

    assert response.status_code == 503
    assert "database detail" not in response.text
    assert session.rolled_back
    storage_dir = tmp_path / "private_uploads"
    assert not storage_dir.exists() or list(storage_dir.iterdir()) == []
