import json

import pytest
from fastapi.testclient import TestClient

from app.services import handbook_search
from main import app


client = TestClient(app)


def write_chunks(path, chunks) -> None:
    path.write_text(
        "".join(json.dumps(chunk) + "\n" for chunk in chunks),
        encoding="utf-8",
    )


def sample_chunks() -> list[dict[str, object]]:
    return [
        {
            "chunk_id": "low",
            "text": "Approval may be granted after review.",
            "source_page": 12,
            "section_title": "Chapter-I",
            "chunk_index": 0,
        },
        {
            "chunk_id": "high",
            "text": "Institution approval requires approval review.",
            "source_page": 27,
            "section_title": "Chapter-II",
            "chunk_index": 1,
        },
        {
            "chunk_id": "unrelated",
            "text": "The application describes course requirements.",
            "source_page": 30,
            "section_title": "Chapter-III",
            "chunk_index": 0,
        },
    ]


def test_search_is_case_insensitive_and_returns_source_metadata(tmp_path) -> None:
    path = tmp_path / "handbook_chunks.jsonl"
    write_chunks(path, sample_chunks())

    chunks = handbook_search.load_chunks(path)
    results = handbook_search.search_chunks("APPROVAL", chunks)

    assert {result["chunk_id"] for result in results} == {"low", "high"}
    assert results[0]["chunk_id"] == "high"
    assert results[0]["source_page"] == 27
    assert results[0]["section_title"] == "Chapter-II"
    assert results[0]["score"] == 3


def test_search_ranks_term_coverage_and_frequency(tmp_path) -> None:
    path = tmp_path / "handbook_chunks.jsonl"
    write_chunks(path, sample_chunks())

    results = handbook_search.search_chunks(
        "institution approval", handbook_search.load_chunks(path)
    )

    assert [result["chunk_id"] for result in results] == ["high", "low"]
    assert results[0]["score"] == 4
    assert results[1]["score"] == 1.5


@pytest.mark.parametrize("query", ["", "  ", "\t"])
def test_search_rejects_empty_query(query) -> None:
    with pytest.raises(ValueError, match="at least one keyword"):
        handbook_search.search_chunks(query, sample_chunks())


def test_search_returns_empty_results_for_no_match() -> None:
    assert handbook_search.search_chunks("nonexistent", sample_chunks()) == []


def test_search_endpoint_returns_results_and_validates_query_and_limit(
    tmp_path, monkeypatch
) -> None:
    path = tmp_path / "handbook_chunks.jsonl"
    write_chunks(path, sample_chunks())
    monkeypatch.setattr(handbook_search, "CHUNKS_PATH", path)

    response = client.get("/handbook/search", params={"q": "APPROVAL", "limit": 1})

    assert response.status_code == 200
    payload = response.json()
    assert payload["query"] == "APPROVAL"
    assert len(payload["results"]) == 1
    assert payload["results"][0]["chunk_id"] == "high"

    assert client.get("/handbook/search", params={"q": "  "}).status_code == 422
    assert (
        client.get(
            "/handbook/search", params={"q": "approval", "limit": 0}
        ).status_code
        == 422
    )


def test_search_endpoint_returns_empty_list_for_no_match(
    tmp_path, monkeypatch
) -> None:
    path = tmp_path / "handbook_chunks.jsonl"
    write_chunks(path, sample_chunks())
    monkeypatch.setattr(handbook_search, "CHUNKS_PATH", path)

    response = client.get("/handbook/search", params={"q": "notfound"})

    assert response.status_code == 200
    assert response.json()["results"] == []
