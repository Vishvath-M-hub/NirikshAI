import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.services import handbook_search, handbook_semantic_search
from main import app

client = TestClient(app)


def sample_chunks() -> list[dict[str, object]]:
    return [
        {
            "chunk_id": "institution-approval",
            "text": "Institution approval requires a review.",
            "source_page": 27,
            "section_title": "Chapter-II",
            "chunk_index": 0,
        },
        {
            "chunk_id": "course-requirements",
            "text": "Course requirements are described in this section.",
            "source_page": 40,
            "section_title": "Chapter-III",
            "chunk_index": 1,
        },
    ]


def write_chunks(path, chunks) -> None:
    path.write_text(
        "".join(json.dumps(chunk) + "\n" for chunk in chunks),
        encoding="utf-8",
    )


def test_embedding_index_persists_vectors_and_exact_source_metadata(tmp_path) -> None:
    chunks = sample_chunks()
    source_path = tmp_path / "handbook_chunks.jsonl"
    index_path = tmp_path / "handbook_embeddings.jsonl"
    write_chunks(source_path, chunks)
    vectors = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]

    handbook_semantic_search.write_embedding_index(index_path, chunks, vectors)
    loaded = handbook_semantic_search.load_embedding_index(index_path, source_path)

    assert [record["embedding"] for record in loaded] == vectors
    assert [
        {key: value for key, value in record.items() if key != "embedding"}
        for record in loaded
    ] == chunks


def test_default_embedding_index_is_cached_across_calls(
    tmp_path, monkeypatch
) -> None:
    chunks = sample_chunks()
    source_path = tmp_path / "handbook_chunks.jsonl"
    index_path = tmp_path / "handbook_embeddings.jsonl"
    write_chunks(source_path, chunks)
    handbook_semantic_search.write_embedding_index(
        index_path,
        chunks,
        [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
    )
    monkeypatch.setattr(handbook_search, "CHUNKS_PATH", source_path)
    monkeypatch.setattr(handbook_semantic_search, "INDEX_PATH", index_path)
    handbook_semantic_search._load_default_embedding_index.cache_clear()

    try:
        with ThreadPoolExecutor(max_workers=4) as executor:
            results = list(
                executor.map(
                    lambda _index: handbook_semantic_search.load_embedding_index(),
                    range(8),
                )
            )
        assert all(result is results[0] for result in results)
        assert len(results[0]) == len(chunks)
    finally:
        handbook_semantic_search._load_default_embedding_index.cache_clear()


def test_model_initialization_is_single_and_cached_concurrently(
    tmp_path, monkeypatch
) -> None:
    for filename in handbook_semantic_search.MODEL_FILES:
        (tmp_path / filename).write_bytes(b"")

    calls = 0
    calls_lock = threading.Lock()

    class FakeSession:
        def get_inputs(self):
            return [
                type("Input", (), {"name": name})()
                for name in ("input_ids", "attention_mask", "token_type_ids")
            ]

        def get_outputs(self):
            return [type("Output", (), {"name": "last_hidden_state"})()]

    def fake_inference_session(*_args, **_kwargs):
        nonlocal calls
        with calls_lock:
            calls += 1
        time.sleep(0.02)
        return FakeSession()

    monkeypatch.setattr(handbook_semantic_search, "_read_vocab", lambda _path: {})
    monkeypatch.setattr(
        handbook_semantic_search.ort,
        "InferenceSession",
        fake_inference_session,
    )
    handbook_semantic_search._load_cached_model.cache_clear()

    try:
        with ThreadPoolExecutor(max_workers=8) as executor:
            models = list(
                executor.map(
                    lambda _index: handbook_semantic_search._load_model(
                        str(tmp_path.resolve())
                    ),
                    range(16),
                )
            )
        assert calls == 1
        assert all(model is models[0] for model in models)
    finally:
        handbook_semantic_search._load_cached_model.cache_clear()


def test_failed_model_initialization_is_not_cached(tmp_path, monkeypatch) -> None:
    for filename in handbook_semantic_search.MODEL_FILES:
        (tmp_path / filename).write_bytes(b"")

    calls = 0

    def failed_inference_session(*_args, **_kwargs):
        nonlocal calls
        calls += 1
        raise RuntimeError("model initialization failed")

    monkeypatch.setattr(handbook_semantic_search, "_read_vocab", lambda _path: {})
    monkeypatch.setattr(
        handbook_semantic_search.ort,
        "InferenceSession",
        failed_inference_session,
    )
    handbook_semantic_search._load_cached_model.cache_clear()

    for _ in range(2):
        with pytest.raises(
            handbook_semantic_search.SemanticSearchDataError,
            match="could not be loaded",
        ):
            handbook_semantic_search._load_model(str(tmp_path.resolve()))

    assert calls == 2
    handbook_semantic_search._load_cached_model.cache_clear()


def test_semantic_search_ranks_by_cosine_similarity() -> None:
    chunks = [
        {**sample_chunks()[0], "embedding": [0.8, 0.6, 0.0]},
        {**sample_chunks()[1], "embedding": [0.0, 1.0, 0.0]},
    ]

    results = handbook_semantic_search.search_chunks_semantic(
        "institution approval", chunks, [1.0, 0.0, 0.0]
    )

    assert [result["chunk_id"] for result in results] == [
        "institution-approval",
        "course-requirements",
    ]
    assert results[0]["score"] == pytest.approx(0.8)
    assert results[0]["source_page"] == 27
    assert results[0]["section_title"] == "Chapter-II"
    assert results[0]["text"] == chunks[0]["text"]


@pytest.mark.parametrize("query", ["", " ", "\t"])
def test_semantic_search_rejects_empty_query(query) -> None:
    with pytest.raises(ValueError, match="must not be empty"):
        handbook_semantic_search.search_chunks_semantic(query, [], [1.0])


def test_semantic_index_rejects_changed_source_references(tmp_path) -> None:
    source_path = tmp_path / "handbook_chunks.jsonl"
    index_path = tmp_path / "handbook_embeddings.jsonl"
    chunks = sample_chunks()
    write_chunks(source_path, chunks)
    handbook_semantic_search.write_embedding_index(
        index_path, chunks, [[1.0, 0.0], [0.0, 1.0]]
    )
    changed_chunks = [dict(chunks[0]), dict(chunks[1])]
    changed_chunks[0]["source_page"] = 99
    write_chunks(source_path, changed_chunks)

    with pytest.raises(
        handbook_semantic_search.SemanticSearchDataError,
        match="does not match",
    ):
        handbook_semantic_search.load_embedding_index(index_path, source_path)


def test_semantic_search_endpoint_returns_ranked_results(monkeypatch) -> None:
    expected = [
        {
            "chunk_id": "institution-approval",
            "text": "Institution approval requires a review.",
            "source_page": 27,
            "section_title": "Chapter-II",
            "score": 0.91,
        }
    ]

    def fake_search(query, limit):
        assert query == "institution approval"
        assert limit == 1
        return expected

    monkeypatch.setattr(
        handbook_semantic_search,
        "search_handbook_semantic",
        fake_search,
    )

    response = client.get(
        "/handbook/semantic-search",
        params={"q": "institution approval", "limit": 1},
    )

    assert response.status_code == 200
    assert response.json() == {
        "query": "institution approval",
        "results": expected,
    }
    assert (
        client.get("/handbook/semantic-search", params={"q": " "}).status_code
        == 422
    )
