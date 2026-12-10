from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

import database
from main import app

client = TestClient(app)


def test_existing_health_endpoints_remain_available() -> None:
    assert client.get("/").json() == {
        "message": "Welcome to the AICTE verification backend."
    }
    assert client.get("/health").json() == {"status": "healthy"}


def test_db_health_returns_503_without_database_url(
    monkeypatch,
) -> None:
    monkeypatch.setattr(database, "engine", None)

    response = client.get("/db-health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database connection unavailable."}


def test_database_dependency_returns_safe_503_when_unconfigured(
    monkeypatch,
) -> None:
    monkeypatch.setattr(database, "async_session_factory", None)

    response = client.post(
        "/applications/1/documents/1/extract-text"
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "Database connection is not configured."
    }


def test_db_health_returns_success_after_query(monkeypatch) -> None:
    class FakeConnection:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def execute(self, statement):
            assert str(statement) == "SELECT 1"

    class FakeEngine:
        def connect(self):
            return FakeConnection()

    monkeypatch.setattr(database, "engine", FakeEngine())

    response = client.get("/db-health")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy", "database": "connected"}


def test_db_health_hides_database_error_details(monkeypatch) -> None:
    class FakeEngine:
        def connect(self):
            raise SQLAlchemyError("sensitive database detail")

    monkeypatch.setattr(database, "engine", FakeEngine())

    response = client.get("/db-health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database connection unavailable."}
    assert "sensitive database detail" not in response.text
