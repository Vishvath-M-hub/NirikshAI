import asyncio
import json
import httpx
import threading
from concurrent.futures import Future
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

import database
from app.models import Application, Document, Institution
from app.services import (
    document_rag_analysis,
    document_regulation_matching,
    document_text_extraction,
    handbook_semantic_search,
)
from main import app

client = TestClient(app)


class FakeSession:
    async def get(self, model, item_id):
        if model is Application:
            return Application(id=item_id, institution_id=42)
        if model is Document:
            return Document(
                id=item_id,
                application_id=42,
                original_filename="uploaded.pdf",
                content_type="application/pdf",
                file_size=1,
            )
        if model is Institution:
            return Institution(id=item_id, name="Test Institution", institution_code="TEST")
        raise AssertionError(f"Unexpected model: {model}")

    def add(self, _item) -> None:
        return None

    async def commit(self) -> None:
        return None


DOCUMENT_PAGES = [
    {
        "page_number": 3,
        "text": (
            "The institution maintains qualified faculty and adequate "
            "laboratory facilities for the programme."
        ),
    }
]
HANDBOOK_CHUNK = {
    "chunk_id": "page-0072-chunk-0000-4b0dfc5723a0",
    "text": "Faculty qualifications and laboratory infrastructure are required.",
    "source_page": 72,
    "section_title": "Chapter-II",
    "chunk_index": 0,
}
RETRIEVED_CHUNK = {**HANDBOOK_CHUNK, "embedding": [1.0, 0.0]}
VALID_FINDING = {
    "description": "The document describes faculty qualifications.",
    "document_evidence": {
        "quote": "qualified faculty",
        "source_page": 3,
    },
    "handbook_references": [
        {
            "chunk_id": HANDBOOK_CHUNK["chunk_id"],
            "source_page": 72,
        }
    ],
    "relationship_explanation": (
        "The document statement may relate to the handbook's faculty qualification "
        "passage, but the excerpt alone does not establish whether all conditions "
        "are satisfied."
    ),
    "uncertainty": "The full evidence and applicable standards need human review.",
    "status": "potentially_relevant",
}


def _mock_openrouter_client(monkeypatch, handler) -> None:
    class FakeAsyncClient:
        def __init__(self, timeout):
            assert timeout.read == document_rag_analysis.OPENROUTER_ATTEMPT_TIMEOUT_SECONDS

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, url, *, headers, json):
            return await handler(url, headers, json)

    monkeypatch.setattr(document_rag_analysis.httpx, "AsyncClient", FakeAsyncClient)


def _contains_additional_properties(value) -> bool:
    if isinstance(value, dict):
        return any(
            key in {"additional_properties", "additionalProperties"}
            or _contains_additional_properties(item)
            for key, item in value.items()
        )
    if isinstance(value, list):
        return any(_contains_additional_properties(item) for item in value)
    return False


def test_openrouter_request_uses_configured_model_json_mode_and_limits(
    monkeypatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-openrouter-secret")
    monkeypatch.setenv(
        "OPENROUTER_MODEL",
        "nvidia/nemotron-3.5-super-vl:free",
    )
    calls = []

    async def respond(url, headers, body):
        calls.append((url, headers, body))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {"content": '{"findings": []}'},
                        "finish_reason": "stop",
                    }
                ]
            },
        )

    _mock_openrouter_client(monkeypatch, respond)
    assert asyncio.run(
        document_rag_analysis._call_openrouter("bounded test prompt")
    ) == '{"findings": []}'
    assert len(calls) == 1
    url, headers, body = calls[0]
    assert url == "https://openrouter.ai/api/v1/chat/completions"
    assert headers["Authorization"].startswith("Bearer ")
    assert body == {
        "model": "nvidia/nemotron-3.5-super-vl:free",
        "messages": [
            {"role": "system", "content": document_rag_analysis.SYSTEM_PROMPT},
            {"role": "user", "content": "bounded test prompt"},
        ],
        "max_tokens": 4096,
        "response_format": {"type": "json_object"},
        "stream": False,
    }


def test_openrouter_requires_key_without_making_request(monkeypatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    def fail_if_called(*_args, **_kwargs):
        pytest.fail("OpenRouter request must not run without an API key.")

    monkeypatch.setattr(document_rag_analysis.httpx, "AsyncClient", fail_if_called)
    with pytest.raises(
        document_rag_analysis.OpenRouterConfigurationError,
        match="OPENROUTER_API_KEY is not configured",
    ):
        asyncio.run(document_rag_analysis._call_openrouter("prompt"))


def test_openrouter_api_error_is_safe_and_does_not_log_provider_payload(
    monkeypatch, caplog
) -> None:
    secret = "test-openrouter-secret"
    monkeypatch.setenv("OPENROUTER_API_KEY", secret)

    async def respond(_url, _headers, _body):
        return httpx.Response(
            401,
            json={"error": {"message": f"Invalid key {secret}"}},
        )

    _mock_openrouter_client(monkeypatch, respond)
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(document_rag_analysis.OpenRouterAPIError) as error:
            asyncio.run(document_rag_analysis._call_openrouter("private prompt"))
    assert error.value.http_status == 401
    assert error.value.public_status_code == 503
    assert "OPENROUTER_API_KEY" in error.value.public_message
    assert secret not in error.value.public_message
    assert secret not in caplog.text
    assert "Invalid key" not in caplog.text
    assert "private prompt" not in caplog.text
    assert "http_status=401" in caplog.text
    assert "AUTHENTICATION_OR_ACCESS" in caplog.text


def test_openrouter_retries_transient_status_then_succeeds(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    attempts = []
    delays = []

    async def no_wait(delay):
        delays.append(delay)

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    async def respond(_url, _headers, _body):
        attempts.append(1)
        if len(attempts) == 1:
            return httpx.Response(503, headers={"Retry-After": "30"})
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {"content": '{"findings": []}'},
                        "finish_reason": "stop",
                    }
                ]
            },
        )

    _mock_openrouter_client(monkeypatch, respond)
    assert asyncio.run(document_rag_analysis._call_openrouter("prompt")) == (
        '{"findings": []}'
    )
    assert len(attempts) == 2
    assert delays == [document_rag_analysis.OPENROUTER_MAX_RETRY_DELAY_SECONDS]


def test_openrouter_timeout_is_bounded(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(document_rag_analysis, "OPENROUTER_TIMEOUT_SECONDS", 0.01)
    calls = []

    async def respond(_url, _headers, _body):
        calls.append(1)
        await asyncio.sleep(1)
        return httpx.Response(200, json={})

    _mock_openrouter_client(monkeypatch, respond)
    with pytest.raises(document_rag_analysis.OpenRouterTimeoutError):
        asyncio.run(document_rag_analysis._call_openrouter("prompt"))
    assert len(calls) == 1


def test_openrouter_connection_failure_retries_without_exposing_exception_text(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    attempts = []

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    async def respond(_url, _headers, _body):
        attempts.append(1)
        raise httpx.ConnectError("private connection detail")

    _mock_openrouter_client(monkeypatch, respond)
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(document_rag_analysis.OpenRouterAPIError) as error:
            asyncio.run(document_rag_analysis._call_openrouter("prompt"))

    assert len(attempts) == document_rag_analysis.OPENROUTER_MAX_ATTEMPTS
    assert error.value.public_status_code == 503
    assert "private connection detail" not in str(error.value)
    assert "private connection detail" not in caplog.text


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({}, "invalid analysis response"),
        (
            {
                "choices": [
                    {
                        "message": {"content": '{"findings": []}'},
                        "finish_reason": "length",
                    }
                ]
            },
            "truncated the analysis response",
        ),
        (
            {
                "choices": [
                    {
                        "message": {"content": None, "refusal": "blocked"},
                        "finish_reason": "content_filter",
                    }
                ]
            },
            "blocked the analysis request",
        ),
    ],
)
def test_openrouter_rejects_malformed_blocked_or_truncated_output(
    monkeypatch, body, message
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    async def respond(_url, _headers, _body):
        return httpx.Response(200, json=body)

    _mock_openrouter_client(monkeypatch, respond)
    with pytest.raises(
        document_rag_analysis.InvalidLLMResponseError,
        match=message,
    ):
        asyncio.run(document_rag_analysis._call_openrouter("prompt"))


def test_openrouter_truncation_logs_token_usage_without_content(
    monkeypatch, caplog
) -> None:
    secret = "test-openrouter-secret"
    monkeypatch.setenv("OPENROUTER_API_KEY", secret)

    async def respond(_url, _headers, _body):
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {"content": '{"findings": [{"description":'},
                        "finish_reason": "length",
                    }
                ],
                "usage": {
                    "prompt_tokens": 710,
                    "completion_tokens": 4096,
                    "total_tokens": 4806,
                },
            },
        )

    _mock_openrouter_client(monkeypatch, respond)
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(
            document_rag_analysis.InvalidLLMResponseError,
            match="truncated the analysis response after 4096 output tokens",
        ):
            asyncio.run(
                document_rag_analysis._call_openrouter("sensitive prompt")
            )

    assert "finish_reason=length" in caplog.text
    assert "requested_max_tokens=4096" in caplog.text
    assert "prompt_tokens=710" in caplog.text
    assert "completion_tokens=4096" in caplog.text
    assert "total_tokens=4806" in caplog.text
    assert secret not in caplog.text
    assert "sensitive prompt" not in caplog.text
    assert "findings" not in caplog.text


@pytest.mark.parametrize(
    ("status_code", "public_status"),
    [(400, 502), (402, 503), (404, 503), (429, 429), (503, 503)],
)
def test_openrouter_maps_errors_and_bounds_transient_retries(
    monkeypatch, status_code, public_status
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    attempts = []

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    async def respond(_url, _headers, _body):
        attempts.append(1)
        return httpx.Response(status_code, json={"error": {"message": "private"}})

    _mock_openrouter_client(monkeypatch, respond)
    with pytest.raises(document_rag_analysis.OpenRouterAPIError) as error:
        asyncio.run(document_rag_analysis._call_openrouter("prompt"))
    expected_attempts = (
        document_rag_analysis.OPENROUTER_MAX_ATTEMPTS
        if status_code in document_rag_analysis.OPENROUTER_RETRYABLE_STATUS_CODES
        else 1
    )
    assert len(attempts) == expected_attempts
    assert error.value.http_status == status_code
    assert error.value.public_status_code == public_status
    assert "private" not in error.value.public_message


@pytest.fixture
def retrieval_mocks(monkeypatch):
    def select_terms(pages, chunks):
        assert pages == DOCUMENT_PAGES
        assert chunks[0]["chunk_id"] == HANDBOOK_CHUNK["chunk_id"]
        return ["qualified faculty"], {"qualified faculty": {3}}

    def search_chunks(query, chunks, embedding, limit):
        assert query == "qualified faculty"
        assert chunks == [RETRIEVED_CHUNK]
        assert embedding == [1.0, 0.0]
        assert limit == document_rag_analysis.RESULTS_PER_QUERY
        return [
            {
                "chunk_id": HANDBOOK_CHUNK["chunk_id"],
                "text": HANDBOOK_CHUNK["text"],
                "source_page": HANDBOOK_CHUNK["source_page"],
                "section_title": HANDBOOK_CHUNK["section_title"],
                "score": 0.82,
            }
        ]

    monkeypatch.setattr(
        handbook_semantic_search,
        "load_embedding_index",
        lambda: [RETRIEVED_CHUNK],
    )
    monkeypatch.setattr(
        document_regulation_matching,
        "select_candidate_terms",
        select_terms,
    )
    monkeypatch.setattr(
        handbook_semantic_search,
        "encode_texts",
        lambda terms: [[1.0, 0.0] for _ in terms],
    )
    monkeypatch.setattr(
        handbook_semantic_search,
        "search_chunks_semantic",
        search_chunks,
    )


@pytest.mark.usefixtures("retrieval_mocks")
def test_analysis_returns_grounded_references_and_page_evidence(
    monkeypatch,
) -> None:
    async def fake_gemini(prompt):
        assert HANDBOOK_CHUNK["chunk_id"] in prompt
        assert '"page_number": 3' in prompt
        return json.dumps({"findings": [VALID_FINDING]})

    monkeypatch.setattr(document_rag_analysis, "_call_openrouter", fake_gemini)
    report = asyncio.run(
        document_rag_analysis.analyze_document(7, DOCUMENT_PAGES)
    )

    assert report["status"] == "preliminary_review"
    assert report["findings"][0]["document_evidence"] == {
        "quote": "qualified faculty",
        "source_page": 3,
    }
    assert report["findings"][0]["handbook_references"] == [
        {"chunk_id": HANDBOOK_CHUNK["chunk_id"], "source_page": 72}
    ]
    assert report["retrieved_references"][0]["source_page"] == 72
    assert "does not verify" in report["message"]


@pytest.mark.usefixtures("retrieval_mocks")
def test_end_to_end_rag_uses_openrouter_json_mode_and_validates_evidence(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    response_text = json.dumps({"findings": [VALID_FINDING]})

    async def respond(url, headers, body):
        assert url == document_rag_analysis.OPENROUTER_API_URL
        assert headers["Authorization"] == "Bearer test-key"
        assert body["model"] == "nvidia/nemotron-3.5-super-vl:free"
        assert (
            body["max_tokens"]
            == document_rag_analysis.OPENROUTER_MAX_GENERATION_TOKENS
        )
        assert body["response_format"] == {"type": "json_object"}
        assert body["stream"] is False
        assert HANDBOOK_CHUNK["chunk_id"] in body["messages"][1]["content"]
        assert '"page_number": 3' in body["messages"][1]["content"]
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {"content": response_text},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 560,
                    "completion_tokens": 428,
                    "total_tokens": 988,
                },
            },
        )

    _mock_openrouter_client(monkeypatch, respond)
    with caplog.at_level("INFO", logger=document_rag_analysis.__name__):
        report = asyncio.run(
            document_rag_analysis.analyze_document(7, DOCUMENT_PAGES)
        )

    assert report["status"] == "preliminary_review"
    assert report["findings"][0]["document_evidence"]["quote"] == "qualified faculty"
    assert report["findings"][0]["handbook_references"] == [
        {"chunk_id": HANDBOOK_CHUNK["chunk_id"], "source_page": 72}
    ]
    assert "finish_reason=stop" in caplog.text
    assert "prompt_tokens=560" in caplog.text
    assert "completion_tokens=428" in caplog.text
    assert "total_tokens=988" in caplog.text


@pytest.mark.usefixtures("retrieval_mocks")
def test_rag_http_endpoint_completes_with_mocked_provider_and_validated_sources(
    monkeypatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    async def extract_pages(document_id, session, application_id=None):
        assert (document_id, application_id) == (7, 42)
        assert session is not None
        return DOCUMENT_PAGES

    async def respond(_url, _headers, body):
        assert body["model"] == document_rag_analysis.DEFAULT_OPENROUTER_MODEL
        assert HANDBOOK_CHUNK["chunk_id"] in body["messages"][1]["content"]
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps({"findings": [VALID_FINDING]})
                        },
                        "finish_reason": "stop",
                    }
                ]
            },
        )

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(document_text_extraction, "extract_document_text", extract_pages)
    _mock_openrouter_client(monkeypatch, respond)
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post(
            "/applications/42/documents/7/rag-review"
        )
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 200
    report = response.json()
    assert report["status"] == "preliminary_review"
    assert report["findings"][0]["document_evidence"]["quote"] == "qualified faculty"
    assert report["findings"][0]["handbook_references"] == [
        {"chunk_id": HANDBOOK_CHUNK["chunk_id"], "source_page": 72}
    ]


@pytest.mark.usefixtures("retrieval_mocks")
def test_no_relevant_retrieval_skips_model(monkeypatch) -> None:
    def unrelated_search(query, chunks, embedding, limit):
        assert query == "qualified faculty"
        assert chunks == [RETRIEVED_CHUNK]
        assert embedding == [1.0, 0.0]
        assert limit == document_rag_analysis.RESULTS_PER_QUERY
        return [
            {
                "chunk_id": HANDBOOK_CHUNK["chunk_id"],
                "text": HANDBOOK_CHUNK["text"],
                "source_page": 72,
                "section_title": "Chapter-II",
                "score": 0.2,
            }
        ]

    monkeypatch.setattr(
        handbook_semantic_search,
        "search_chunks_semantic",
        unrelated_search,
    )

    async def fail_if_called(prompt):
        assert prompt
        pytest.fail("Model must not run without relevant retrieval.")

    monkeypatch.setattr(document_rag_analysis, "_call_openrouter", fail_if_called)
    report = asyncio.run(
        document_rag_analysis.analyze_document(7, DOCUMENT_PAGES)
    )

    assert report["status"] == "insufficient_evidence"
    assert report["findings"] == []
    assert report["retrieved_references"] == []


def test_retrieval_keeps_only_the_three_highest_scoring_passages(
    monkeypatch,
) -> None:
    results = [
        {
            "chunk_id": f"chunk-{index}",
            "text": f"Passage {index}",
            "source_page": index + 1,
            "section_title": "Section",
            "score": score,
        }
        for index, score in enumerate(
            [0.41, 0.95, 0.62, 0.88, 0.57, 0.73, 0.99, 0.52, 0.81]
        )
    ]

    monkeypatch.setattr(
        handbook_semantic_search,
        "load_embedding_index",
        lambda: [RETRIEVED_CHUNK],
    )
    def select_terms(pages, chunks):
        assert pages == DOCUMENT_PAGES
        assert chunks[0]["chunk_id"] == HANDBOOK_CHUNK["chunk_id"]
        assert "embedding" not in chunks[0]
        return (
            ["term one", "term two", "term three"],
            {
                "term one": {3},
                "term two": {3},
                "term three": {3},
            },
        )

    monkeypatch.setattr(
        document_regulation_matching,
        "select_candidate_terms",
        select_terms,
    )
    monkeypatch.setattr(
        handbook_semantic_search,
        "encode_texts",
        lambda terms: [[1.0, 0.0] for _ in terms],
    )
    searches = iter(
        [results[0:3], results[3:6], results[6:9]]
    )

    def search_chunks(query, chunks, embedding, limit):
        assert query in {"term one", "term two", "term three"}
        assert chunks == [RETRIEVED_CHUNK]
        assert embedding == [1.0, 0.0]
        assert limit == document_rag_analysis.RESULTS_PER_QUERY
        return next(searches)

    monkeypatch.setattr(
        handbook_semantic_search,
        "search_chunks_semantic",
        search_chunks,
    )

    references, context = document_rag_analysis._retrieve_references(
        DOCUMENT_PAGES
    )

    assert context == [{"page_number": 3, "text": DOCUMENT_PAGES[0]["text"]}]
    assert [item["chunk_id"] for item in references] == [
        "chunk-6",
        "chunk-1",
        "chunk-3",
    ]


def test_prompt_and_evidence_are_bounded() -> None:
    context = [
        {"page_number": page, "text": "\x00" * 1600}
        for page in range(1, 5)
    ]
    references = [
        {
            "chunk_id": f"chunk-{index}",
            "text": "\x00" * 2000,
            "source_page": index + 1,
            "section_title": "S" * 500,
            "relevance_score": 0.9,
        }
        for index in range(4)
    ]

    prompt, limited_context, limited_references = (
        document_rag_analysis._build_prompt(context, references)
    )

    assert len(prompt) <= document_rag_analysis.MAX_PROMPT_CHARS
    assert len(limited_context) <= document_rag_analysis.MAX_DOCUMENT_PAGES
    assert len(limited_references) <= (
        document_rag_analysis.MAX_RETRIEVED_REFERENCES
    )
    assert all(
        len(page["text"]) <= document_rag_analysis.MAX_PAGE_CONTEXT_CHARS
        for page in limited_context
    )
    assert all(
        len(reference["text"])
        <= document_rag_analysis.MAX_HANDBOOK_PASSAGE_CHARS
        for reference in limited_references
    )
    assert all(reference["chunk_id"] in prompt for reference in limited_references)


def test_empty_extracted_text_returns_insufficient_report() -> None:
    report = asyncio.run(
        document_rag_analysis.analyze_document(
            7, [{"page_number": 1, "text": "  "}]
        )
    )

    assert report["status"] == "no_extractable_text"
    assert report["findings"] == []


def test_handbook_retrieval_timeout_is_reported_without_model_call(
    monkeypatch,
) -> None:
    async def timeout_retrieval(_pages):
        raise document_rag_analysis.HandbookRetrievalTimeoutError(
            "Handbook semantic retrieval timed out. Retry the review later."
        )

    async def fail_if_called(*_args, **_kwargs):
        pytest.fail("Gemini must not run when handbook retrieval times out.")

    monkeypatch.setattr(
        document_rag_analysis,
        "_retrieve_references_with_deadline",
        timeout_retrieval,
    )
    monkeypatch.setattr(document_rag_analysis, "_call_openrouter", fail_if_called)

    with pytest.raises(
        document_rag_analysis.HandbookRetrievalTimeoutError,
        match="Handbook semantic retrieval timed out",
    ):
        asyncio.run(
            document_rag_analysis.analyze_document(7, DOCUMENT_PAGES)
        )


def test_retrieval_timeout_keeps_a_single_worker_and_rejects_queue(
    monkeypatch,
) -> None:
    worker_future = Future()
    slot = threading.BoundedSemaphore(1)

    class ControlledExecutor:
        def submit(self, function, pages):
            assert function is document_rag_analysis._retrieve_references
            assert pages == DOCUMENT_PAGES
            return worker_future

    monkeypatch.setattr(
        document_rag_analysis,
        "_RETRIEVAL_EXECUTOR",
        ControlledExecutor(),
    )
    monkeypatch.setattr(document_rag_analysis, "_RETRIEVAL_SLOT", slot)
    monkeypatch.setattr(
        document_rag_analysis,
        "HANDBOOK_RETRIEVAL_TIMEOUT_SECONDS",
        0.01,
    )

    async def verify_worker_lifecycle():
        with pytest.raises(document_rag_analysis.HandbookRetrievalTimeoutError):
            await document_rag_analysis._retrieve_references_with_deadline(
                DOCUMENT_PAGES
            )
        assert not slot.acquire(blocking=False)
        with pytest.raises(document_rag_analysis.HandbookRetrievalBusyError):
            await document_rag_analysis._retrieve_references_with_deadline(
                DOCUMENT_PAGES
            )
        worker_future.set_result(([], []))
        assert slot.acquire(blocking=False)
        slot.release()

    asyncio.run(verify_worker_lifecycle())


@pytest.mark.parametrize(
    "finding, message",
    [
        (
            {
                **VALID_FINDING,
                "document_evidence": {
                    "quote": "invented evidence",
                    "source_page": 3,
                },
            },
            "document evidence",
        ),
        (
            {
                **VALID_FINDING,
                "handbook_references": [
                    {"chunk_id": "invented-chunk", "source_page": 72}
                ],
            },
            "handbook reference",
        ),
        (
            {
                **VALID_FINDING,
                "handbook_references": [
                    {
                        "chunk_id": HANDBOOK_CHUNK["chunk_id"],
                        "source_page": 99,
                    }
                ],
            },
            "handbook reference",
        ),
    ],
)
def test_model_cannot_introduce_unsupported_sources(
    finding, message
) -> None:
    with pytest.raises(
        document_rag_analysis.InvalidLLMResponseError,
        match=message,
    ):
        document_rag_analysis._validate_model_findings(
            json.dumps({"findings": [finding]}),
            [{"page_number": 3, "text": DOCUMENT_PAGES[0]["text"]}],
            [
                {
                    "chunk_id": HANDBOOK_CHUNK["chunk_id"],
                    "source_page": 72,
                }
            ],
        )


def test_malformed_model_json_is_rejected() -> None:
    with pytest.raises(
        document_rag_analysis.InvalidLLMResponseError,
        match="required finding schema",
    ):
        document_rag_analysis._validate_model_findings("{not json", [], [])


def test_invalid_pydantic_output_is_rejected() -> None:
    with pytest.raises(
        document_rag_analysis.InvalidLLMResponseError,
        match="required finding schema",
    ):
        document_rag_analysis._validate_model_findings(
            json.dumps({"findings": [{"description": "incomplete"}]}),
            [],
            [],
        )


def test_gemini_client_requests_structured_output_without_logging_key(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret-key")
    response_content = json.dumps({"findings": []})

    class FakeModels:
        async def generate_content(self, model, contents, config):
            assert model == document_rag_analysis.DEFAULT_GEMINI_MODEL
            assert contents == "private review prompt"
            assert config.system_instruction == document_rag_analysis.SYSTEM_PROMPT
            assert config.temperature is None
            assert config.max_output_tokens == 256
            assert config.response_mime_type == "application/json"
            assert config.response_schema == document_rag_analysis._clean_gemini_schema(
                document_rag_analysis.RESPONSE_SCHEMA
            )
            assert not _contains_additional_properties(config.response_schema)
            serialized_config = config.model_dump(
                by_alias=True,
                exclude_none=True,
            )
            assert not _contains_additional_properties(
                serialized_config["responseSchema"]
            )
            return type("Response", (), {"text": response_content})()

    class FakeAsyncClient:
        def __init__(self):
            self.models = FakeModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_value, traceback):
            assert (exc_type, exc_value, traceback) == (None, None, None)
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert api_key == "test-secret-key"
            assert http_options.timeout == 10000
            assert http_options.retry_options.attempts == 1
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(
        document_rag_analysis.genai,
        "Client",
        FakeClient,
    )

    with caplog.at_level("INFO", logger=document_rag_analysis.__name__):
        assert asyncio.run(
            document_rag_analysis._call_gemini("private review prompt")
        ) == response_content
    assert "rag_generation_started" in caplog.text
    assert "rag_generation_completed" in caplog.text
    assert "private review prompt" not in caplog.text
    assert "test-secret-key" not in caplog.text


def test_gemini_request_schema_regression_avoids_previous_400(
    monkeypatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret-key")

    class FakeModels:
        async def generate_content(self, model, contents, config):
            assert model == document_rag_analysis.DEFAULT_GEMINI_MODEL
            assert contents == "schema regression prompt"
            serialized_config = config.model_dump(
                by_alias=True,
                exclude_none=True,
            )
            schema = serialized_config["responseSchema"]
            if _contains_additional_properties(schema):
                raise document_rag_analysis.genai.errors.ClientError(
                    400,
                    {
                        "error": {
                            "status": "INVALID_ARGUMENT",
                            "message": (
                                "Unsupported additional_properties in "
                                "generation_config.response_schema"
                            ),
                        }
                    },
                )
            assert schema["required"] == ["findings"]
            finding_schema = schema["properties"]["findings"]["items"]
            assert finding_schema["required"] == [
                "description",
                "document_evidence",
                "handbook_references",
                "relationship_explanation",
                "uncertainty",
                "status",
            ]
            assert finding_schema["properties"]["status"]["enum"] == [
                "potentially_relevant",
                "insufficient_evidence",
            ]
            assert (
                finding_schema["properties"]["handbook_references"]["items"]
                ["properties"]["chunk_id"]["type"]
                == "string"
            )
            assert (
                finding_schema["properties"]["document_evidence"]["properties"]
                ["source_page"]["nullable"]
                is True
            )
            return type("Response", (), {"text": '{"findings": []}'})()

    class FakeAsyncClient:
        models = FakeModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_value, traceback):
            assert (exc_type, exc_value, traceback) == (None, None, None)
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert api_key == "test-secret-key"
            assert http_options.timeout == 10000
            assert http_options.retry_options.attempts == 1
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)

    result = asyncio.run(
        document_rag_analysis._call_gemini("schema regression prompt")
    )

    assert json.loads(result) == {"findings": []}


def test_gemini_response_schema_omits_unsupported_constraint_keys() -> None:
    cleaned = document_rag_analysis._clean_gemini_schema(
        document_rag_analysis.RESPONSE_SCHEMA
    )
    serialized = json.dumps(cleaned)
    unsupported_keywords = [
        "maxItems",
        "maxLength",
        "minItems",
        "minLength",
        "maximum",
        "minimum",
        "additionalProperties",
        "additional_properties",
    ]
    for keyword in unsupported_keywords:
        assert keyword not in serialized, f"Found unsupported keyword: {keyword}"


def test_gemini_sdk_serialized_schema_omits_unsupported_snake_case_keys() -> None:
    from google.genai import types
    from google.genai import _common

    client = document_rag_analysis.genai.Client(api_key="test-secret-key")
    param = types._GenerateContentParameters(
        model=document_rag_analysis.DEFAULT_GEMINI_MODEL,
        contents="test",
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=document_rag_analysis._clean_gemini_schema(
                document_rag_analysis.RESPONSE_SCHEMA
            ),
        ),
    )
    mldev = document_rag_analysis.genai.models._GenerateContentParameters_to_mldev(
        client._api_client, param, None, param
    )
    req_dict = _common.encode_unserializable_types(_common.convert_to_dict(mldev))
    wire_schema = req_dict["generationConfig"]["responseSchema"]
    wire_str = json.dumps(wire_schema)

    forbidden_wire_keys = [
        "max_length",
        "min_length",
        "max_items",
        "min_items",
        "minimum",
        "maximum",
        "additional_properties",
        "additionalProperties",
    ]
    for key in forbidden_wire_keys:
        assert f'"{key}"' not in wire_str, f"Found forbidden wire key: {key}"


def test_gemini_schema_cleaner_removes_both_spellings_recursively() -> None:
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additional_properties": False,
                    "properties": {
                        "nested": {
                            "type": "array",
                            "items": {
                                "additionalProperties": False,
                                "type": "string",
                            },
                        }
                    },
                },
            }
        },
        "required": ["items"],
    }

    cleaned = document_rag_analysis._clean_gemini_schema(schema)

    assert not _contains_additional_properties(cleaned)
    assert cleaned == {
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "nested": {
                            "type": "array",
                            "items": {"type": "string"},
                        }
                    },
                },
            }
        },
        "required": ["items"],
    }


def test_gemini_requires_api_key_before_creating_client(monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    def fail_if_called(*args, **kwargs):
        assert not args and not kwargs
        pytest.fail("Gemini client must not be created without an API key.")

    monkeypatch.setattr(document_rag_analysis.genai, "Client", fail_if_called)

    with pytest.raises(
        document_rag_analysis.GeminiConfigurationError,
        match="GEMINI_API_KEY is not configured",
    ):
        asyncio.run(document_rag_analysis._call_gemini("document text"))


def test_gemini_client_initialization_error_is_safe(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret-key")

    def fail_client(*_args, **_kwargs):
        raise ValueError("private initialization detail test-secret-key")

    monkeypatch.setattr(document_rag_analysis.genai, "Client", fail_client)

    with caplog.at_level("ERROR", logger=document_rag_analysis.__name__):
        with pytest.raises(
            document_rag_analysis.GeminiConfigurationError,
            match="Gemini client configuration is invalid",
        ) as error:
            asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert "test-secret-key" not in str(error.value)
    assert "test-secret-key" not in caplog.text
    assert "private initialization detail" not in caplog.text


def test_gemini_client_enforces_overall_deadline(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    class SlowModels:
        async def generate_content(self, model, contents, config):
            assert model == document_rag_analysis.DEFAULT_GEMINI_MODEL
            assert contents == "bounded prompt"
            assert not _contains_additional_properties(config.response_schema)
            await asyncio.sleep(1)

    class SlowAsyncClient:
        models = SlowModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            assert _args[0] is document_rag_analysis.GeminiTimeoutError
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert api_key == "test-key"
            assert http_options.timeout == 10
            self.aio = SlowAsyncClient()

    monkeypatch.setattr(
        document_rag_analysis.genai,
        "Client",
        FakeClient,
    )
    monkeypatch.setattr(
        document_rag_analysis,
        "GEMINI_TIMEOUT_SECONDS",
        0.01,
    )

    with pytest.raises(document_rag_analysis.GeminiTimeoutError):
        asyncio.run(document_rag_analysis._call_gemini("bounded prompt"))


def test_gemini_model_can_be_overridden_and_transient_failures_retry(
    monkeypatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.0-flash")
    delays = []

    async def record_delay(delay):
        delays.append(delay)

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", record_delay)

    class RetryModels:
        calls = 0

        async def generate_content(self, model, contents, config):
            assert model == "gemini-2.0-flash"
            assert contents == "bounded prompt"
            self.calls += 1
            if self.calls == 1:
                raise document_rag_analysis.genai.errors.ServerError(
                    503,
                    {
                        "error": {
                            "status": "UNAVAILABLE",
                            "message": "Temporary provider outage",
                        }
                    },
                    response=SimpleNamespace(
                        status_code=503,
                        headers={"Retry-After": "30"},
                    ),
                )
            return SimpleNamespace(text='{"findings": []}')

    models = RetryModels()

    class FakeAsyncClient:
        def __init__(self):
            self.models = models

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert api_key == "test-key"
            assert http_options.timeout == 10000
            assert http_options.retry_options.attempts == 1
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)

    assert asyncio.run(
        document_rag_analysis._call_gemini("bounded prompt")
    ) == '{"findings": []}'
    assert models.calls == 2
    assert delays == [document_rag_analysis.GEMINI_MAX_RETRY_DELAY_SECONDS]


def test_invalid_gemini_model_fails_before_client_creation(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "not a valid model")

    def fail_if_called(*args, **kwargs):
        pytest.fail("Invalid model configuration must not create the client.")

    monkeypatch.setattr(document_rag_analysis.genai, "Client", fail_if_called)

    with pytest.raises(
        document_rag_analysis.GeminiConfigurationError,
        match="GEMINI_MODEL is empty or invalid",
    ):
        asyncio.run(document_rag_analysis._call_gemini("prompt"))


@pytest.mark.parametrize(
    ("status_code", "expected_status"),
    [(500, 503), (502, 503), (503, 503), (504, 504)],
)
def test_transient_provider_failures_exhaust_bounded_retries(
    monkeypatch, status_code, expected_status
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    attempts = 0

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    class FailingModels:
        async def generate_content(self, model, contents, config):
            nonlocal attempts
            attempts += 1
            raise document_rag_analysis.genai.errors.ServerError(
                status_code,
                {
                    "error": {
                        "status": "UNAVAILABLE",
                        "message": "Temporary outage",
                    }
                },
                response=SimpleNamespace(status_code=status_code),
            )

    class FakeAsyncClient:
        models = FailingModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert http_options.retry_options.attempts == 1
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)

    with pytest.raises(document_rag_analysis.GeminiAPIError) as error:
        asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert attempts == document_rag_analysis.GEMINI_MAX_ATTEMPTS
    assert error.value.public_status_code == expected_status
    assert "Retry later" in error.value.public_message


def test_network_interruption_retries_without_logging_exception_text(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    attempts = 0

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    class FailingModels:
        async def generate_content(self, model, contents, config):
            nonlocal attempts
            attempts += 1
            raise httpx.ConnectError("network detail must not be logged")

    class FakeAsyncClient:
        models = FailingModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(document_rag_analysis.GeminiAPIError) as error:
            asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert attempts == document_rag_analysis.GEMINI_MAX_ATTEMPTS
    assert error.value.public_status_code == 503
    assert "network detail must not be logged" not in caplog.text


def test_provider_timeouts_retry_within_total_deadline(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(document_rag_analysis, "GEMINI_TIMEOUT_SECONDS", 0.1)
    monkeypatch.setattr(
        document_rag_analysis,
        "GEMINI_ATTEMPT_TIMEOUT_SECONDS",
        0.005,
    )
    attempts = 0

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)
    monkeypatch.setattr(
        document_rag_analysis,
        "_retry_delay",
        lambda attempt, exc: 0.001,
    )

    class SlowModels:
        async def generate_content(self, model, contents, config):
            nonlocal attempts
            attempts += 1
            await asyncio.Event().wait()

    class FakeAsyncClient:
        models = SlowModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert http_options.timeout == 5
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)

    with pytest.raises(document_rag_analysis.GeminiTimeoutError):
        asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert attempts == document_rag_analysis.GEMINI_MAX_ATTEMPTS


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (SimpleNamespace(text=""), "empty analysis response"),
        (
            SimpleNamespace(
                text="",
                candidates=[SimpleNamespace(finish_reason="MAX_TOKENS")],
            ),
            "truncated the analysis response",
        ),
        (
            SimpleNamespace(
                text="",
                prompt_feedback=SimpleNamespace(block_reason="SAFETY"),
            ),
            "blocked the analysis request",
        ),
    ],
)
def test_gemini_rejects_empty_blocked_and_truncated_output(
    monkeypatch, response, message
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    class FakeModels:
        async def generate_content(self, model, contents, config):
            return response

    class FakeAsyncClient:
        models = FakeModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)

    with pytest.raises(
        document_rag_analysis.InvalidLLMResponseError,
        match=message,
    ):
        asyncio.run(document_rag_analysis._call_gemini("prompt"))


@pytest.mark.parametrize(
    (
        "http_status",
        "provider_status",
        "provider_message",
        "reason",
        "expected_status",
        "expected_detail",
    ),
    [
        (
            400,
            "INVALID_ARGUMENT",
            "API key not valid: test-secret-key",
            "API_KEY_INVALID",
            503,
            "Gemini rejected the API key or its permissions. Verify "
            "GEMINI_API_KEY and Gemini API access.",
        ),
        (
            404,
            "NOT_FOUND",
            "models/unknown is not found",
            "MODEL_NOT_FOUND",
            503,
            "The configured Gemini model is unavailable. Verify GEMINI_MODEL "
            "and model access.",
        ),
        (
            429,
            "RESOURCE_EXHAUSTED",
            "Quota exceeded",
            "RATE_LIMIT_EXCEEDED",
            429,
            "Gemini quota or rate limit exceeded. Check API quota and retry later.",
        ),
        (
            400,
            "INVALID_ARGUMENT",
            "Request contains an invalid argument",
            "INVALID_ARGUMENT",
            502,
            "Gemini rejected the request (provider HTTP 400, status "
            "INVALID_ARGUMENT, reason INVALID_ARGUMENT). Check the model and "
            "structured-output configuration.",
        ),
        (
            401,
            "UNAUTHENTICATED",
            "API key is invalid",
            "API_KEY_INVALID",
            503,
            "Gemini rejected the API key or its permissions. Verify "
            "GEMINI_API_KEY and Gemini API access.",
        ),
        (
            403,
            "PERMISSION_DENIED",
            "Gemini API access is forbidden",
            "PERMISSION_DENIED",
            503,
            "Gemini rejected the API key or its permissions. Verify "
            "GEMINI_API_KEY and Gemini API access.",
        ),
        (
            503,
            "UNAVAILABLE",
            "High demand",
            "TEMPORARILY_UNAVAILABLE",
            503,
            "Gemini is temporarily unavailable (HTTP 503). Retry later.",
        ),
    ],
)
def test_gemini_api_errors_log_redacted_details_and_classify_failure(
    monkeypatch,
    caplog,
    http_status,
    provider_status,
    provider_message,
    reason,
    expected_status,
    expected_detail,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret-key")

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(document_rag_analysis.asyncio, "sleep", no_wait)

    class FailingModels:
        async def generate_content(self, model, contents, config):
            assert model == document_rag_analysis.DEFAULT_GEMINI_MODEL
            assert contents == "prompt"
            assert not _contains_additional_properties(config.response_schema)
            raise document_rag_analysis.genai.errors.ClientError(
                http_status,
                {
                    "error": {
                        "message": provider_message,
                        "status": provider_status,
                        "details": [
                            {
                                "reason": reason,
                                "authorization": "Bearer test-secret-key",
                                "api_key": "test-secret-key",
                            }
                        ],
                    }
                },
                response=SimpleNamespace(status_code=http_status),
            )

    class FakeAsyncClient:
        models = FailingModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_value, traceback):
            assert exc_type is document_rag_analysis.GeminiAPIError
            assert isinstance(
                exc_value,
                document_rag_analysis.GeminiAPIError,
            )
            assert traceback is not None
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            assert api_key == "test-secret-key"
            assert http_options.timeout == 10000
            assert http_options.retry_options.attempts == 1
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(
        document_rag_analysis.genai,
        "Client",
        FakeClient,
    )
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(document_rag_analysis.GeminiAPIError) as error:
            asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert error.value.http_status == http_status
    assert error.value.public_status_code == expected_status
    assert error.value.public_message == expected_detail
    assert f"http_status={http_status}" in caplog.text
    assert f"provider_status={provider_status}" in caplog.text
    assert "provider_reason_codes=" in caplog.text
    assert reason in caplog.text
    assert "test-secret-key" not in caplog.text
    assert provider_message not in caplog.text


def test_invalid_schema_error_logs_only_allowlisted_provider_diagnostic(
    monkeypatch, caplog
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret-key")

    class FailingModels:
        async def generate_content(self, model, contents, config):
            assert model == document_rag_analysis.DEFAULT_GEMINI_MODEL
            assert contents == "prompt"
            assert not _contains_additional_properties(config.response_schema)
            raise document_rag_analysis.genai.errors.ClientError(
                400,
                {
                    "error": {
                        "message": "Request contains an invalid argument",
                        "status": "INVALID_ARGUMENT",
                        "details": [
                            {
                                "@type": "type.googleapis.com/google.rpc.BadRequest",
                                "fieldViolations": [
                                    {
                                        "field": (
                                            "generation_config.response_schema."
                                            "properties.findings.items"
                                        ),
                                        "description": (
                                            "Unsupported schema field. "
                                            "prompt=private text "
                                            "api_key=test-secret-key"
                                        ),
                                    }
                                ],
                            }
                        ],
                    }
                },
                response=SimpleNamespace(status_code=400),
            )

    class FakeAsyncClient:
        models = FailingModels()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_value, traceback):
            return None

    class FakeClient:
        def __init__(self, api_key, http_options):
            self.aio = FakeAsyncClient()

    monkeypatch.setattr(document_rag_analysis.genai, "Client", FakeClient)
    with caplog.at_level("WARNING", logger=document_rag_analysis.__name__):
        with pytest.raises(document_rag_analysis.GeminiAPIError) as error:
            asyncio.run(document_rag_analysis._call_gemini("prompt"))

    assert error.value.http_status == 400
    assert error.value.public_status_code == 502
    assert error.value.provider_status == "INVALID_ARGUMENT"
    assert error.value.provider_reason == "STRUCTURED_OUTPUT_FIELD_UNSUPPORTED"
    assert "provider HTTP 400" in error.value.public_message
    assert "status INVALID_ARGUMENT" in error.value.public_message
    assert "reason STRUCTURED_OUTPUT_FIELD_UNSUPPORTED" in error.value.public_message
    assert "http_status=400" in caplog.text
    assert "provider_status=INVALID_ARGUMENT" in caplog.text
    assert "provider_reason=STRUCTURED_OUTPUT_FIELD_UNSUPPORTED" in caplog.text
    assert "private text" not in caplog.text
    assert "test-secret-key" not in caplog.text
    assert "Unsupported schema field" not in caplog.text


@pytest.mark.usefixtures("retrieval_mocks")
def test_rag_logs_timing_and_sizes_without_prompt_content(
    monkeypatch, caplog
) -> None:
    async def fake_gemini(prompt):
        assert "qualified faculty" in prompt
        return json.dumps({"findings": [VALID_FINDING]})

    monkeypatch.setattr(document_rag_analysis, "_call_openrouter", fake_gemini)
    with caplog.at_level("INFO", logger=document_rag_analysis.__name__):
        asyncio.run(document_rag_analysis.analyze_document(7, DOCUMENT_PAGES))

    log_text = caplog.text
    assert "rag_retrieval_completed" in log_text
    assert "rag_prompt_prepared" in log_text
    assert "rag_generation_started" not in log_text
    assert DOCUMENT_PAGES[0]["text"] not in log_text
    assert HANDBOOK_CHUNK["text"] not in log_text


@pytest.mark.parametrize(
    ("error", "status_code", "detail"),
    [
        (
            document_rag_analysis.OpenRouterConfigurationError(
                "OPENROUTER_API_KEY is not configured."
            ),
            503,
            "OPENROUTER_API_KEY is not configured.",
        ),
        (
            document_rag_analysis.OpenRouterAPIError(
                429,
                429,
                "OpenRouter rate limit reached. Retry the review later.",
            ),
            429,
            "OpenRouter rate limit reached. Retry the review later.",
        ),
        (
            document_rag_analysis.OpenRouterAPIError(
                404,
                503,
                "The OpenRouter model is unavailable. Verify OPENROUTER_MODEL "
                "and provider access.",
            ),
            503,
            "The OpenRouter model is unavailable. Verify OPENROUTER_MODEL "
            "and provider access.",
        ),
        (
            document_rag_analysis.OpenRouterAPIError(
                503,
                503,
                "OpenRouter is temporarily unavailable (HTTP 503). Retry later.",
            ),
            503,
            "OpenRouter is temporarily unavailable (HTTP 503). Retry later.",
        ),
        (
            document_rag_analysis.HandbookRetrievalBusyError(),
            503,
            "Handbook retrieval is already running. Retry shortly.",
        ),
        (
            document_rag_analysis.HandbookRetrievalTimeoutError(),
            503,
            "Handbook semantic retrieval timed out. Retry the review later.",
        ),
    ],
)
def test_provider_failures_map_to_safe_api_responses(
    monkeypatch, error, status_code, detail
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")

    async def extract_pages(document_id, session, application_id=None):
        assert (document_id, application_id) == (7, 42)
        assert session is not None
        return DOCUMENT_PAGES

    async def override_get_db():
        yield FakeSession()

    async def failed(document_id, pages):
        assert document_id == 7
        assert pages == DOCUMENT_PAGES
        raise error

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_pages,
    )
    monkeypatch.setattr(
        document_rag_analysis,
        "analyze_document",
        failed,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post(
            "/applications/42/documents/7/rag-review"
        )
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == status_code
    assert response.json() == {"detail": detail}
    assert "test-secret-key" not in response.text


def test_rag_endpoint_hides_document_application_mismatch(monkeypatch) -> None:
    async def mismatch(document_id, session, application_id=None):
        assert document_id == 7
        assert session is not None
        assert application_id == 42
        raise document_text_extraction.DocumentApplicationMismatchError()

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        mismatch,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post(
            "/applications/42/documents/7/rag-review"
        )
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


@pytest.mark.parametrize(
    ("error", "status_code", "detail"),
    [
        (
            document_text_extraction.StoredFileNotFoundError(),
            404,
            "Stored document file was not found.",
        ),
        (
            SQLAlchemyError("private database detail"),
            503,
            "Could not load document metadata.",
        ),
    ],
)
def test_rag_endpoint_handles_missing_file_and_database_failure(
    monkeypatch, error, status_code, detail
) -> None:
    async def failed_extraction(document_id, session, application_id=None):
        assert (document_id, application_id) == (7, 42)
        assert session is not None
        raise error

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        failed_extraction,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post("/applications/42/documents/7/rag-review")
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == status_code
    assert response.json() == {"detail": detail}
    assert "private database detail" not in response.text


def test_rag_endpoint_returns_preliminary_report(monkeypatch) -> None:
    expected = {
        "document_id": 7,
        "status": "preliminary_review",
        "findings": [VALID_FINDING],
        "retrieved_references": [
            {
                "chunk_id": HANDBOOK_CHUNK["chunk_id"],
                "source_page": 72,
                "section_title": "Chapter-II",
                "relevance_score": 0.82,
            }
        ],
        "message": document_rag_analysis.REVIEW_DISCLAIMER,
    }

    async def extract_pages(document_id, session, application_id=None):
        assert document_id == 7
        assert session is not None
        assert application_id == 42
        return DOCUMENT_PAGES

    async def analyze(document_id, pages):
        assert document_id == 7
        assert pages == DOCUMENT_PAGES
        return expected

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_pages,
    )
    monkeypatch.setattr(document_rag_analysis, "analyze_document", analyze)
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post("/applications/42/documents/7/rag-review")
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 200
    assert response.json() == expected


def test_rag_endpoint_returns_gateway_timeout(monkeypatch) -> None:
    async def extract_pages(document_id, session, application_id=None):
        assert (document_id, application_id) == (7, 42)
        assert session is not None
        return DOCUMENT_PAGES

    async def override_get_db():
        yield FakeSession()

    async def timed_out(document_id, pages):
        assert document_id == 7
        assert pages == DOCUMENT_PAGES
        raise document_rag_analysis.OpenRouterTimeoutError()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_pages,
    )
    monkeypatch.setattr(
        document_rag_analysis,
        "analyze_document",
        timed_out,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post("/applications/42/documents/7/rag-review")
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 504
    assert response.json() == {
        "detail": "OpenRouter analysis timed out after 60 seconds."
    }


def test_rag_endpoint_handles_missing_document(monkeypatch) -> None:
    async def missing(document_id, session, application_id=None):
        assert document_id == 7
        assert session is not None
        assert application_id == 42
        raise document_text_extraction.StoredDocumentNotFoundError()

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        missing,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post("/applications/42/documents/7/rag-review")
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


def test_rag_endpoint_returns_empty_text_status(monkeypatch) -> None:
    async def empty_text(document_id, session, application_id=None):
        assert document_id == 7
        assert session is not None
        assert application_id == 42
        raise document_text_extraction.NoExtractableTextError()

    async def override_get_db():
        yield FakeSession()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        empty_text,
    )
    app.dependency_overrides[database.get_db] = override_get_db
    try:
        response = client.post(
            "/applications/42/documents/7/rag-review"
        )
    finally:
        app.dependency_overrides.pop(database.get_db, None)

    assert response.status_code == 200
    assert response.json()["status"] == "no_extractable_text"
    assert response.json()["findings"] == []
