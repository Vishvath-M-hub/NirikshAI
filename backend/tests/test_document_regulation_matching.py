import json
import math
from collections.abc import Iterator
from pathlib import Path
import time

import pytest
from fastapi.testclient import TestClient

import database
from app.models import Application
from app.services import document_text_extraction, handbook_search
from app.services import document_regulation_matching
from main import app


class FakeSession:
    async def get(self, model, item_id):
        assert model is Application
        return Application(id=item_id, institution_id=42)


@pytest.fixture
def regulation_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    chunks_path = tmp_path / "handbook_chunks.jsonl"
    chunks = [
        {
            "chunk_id": "chapter-approval",
            "text": (
                "Faculty qualifications, supporting documentation, and "
                "infrastructure requirements apply to technical education."
            ),
            "source_page": 17,
            "section_title": "Chapter-I Grant of Approval",
            "chunk_index": 0,
        },
        {
            "chunk_id": "chapter-approval-overlap",
            "text": (
                "Faculty qualifications, supporting documentation, and "
                "infrastructure requirements apply to technical education "
                "programmes."
            ),
            "source_page": 17,
            "section_title": "Chapter-I Grant of Approval",
            "chunk_index": 1,
        },
        {
            "chunk_id": "single-term-match",
            "text": "Faculty qualifications are reviewed by the council.",
            "source_page": 18,
            "section_title": "Chapter-I Grant of Approval",
            "chunk_index": 0,
        },
        {
            "chunk_id": "chapter-unrelated",
            "text": "Accommodation standards for hostels and campus facilities.",
            "source_page": 48,
            "section_title": "Chapter-III",
            "chunk_index": 0,
        },
    ]
    chunks_path.write_text(
        "".join(json.dumps(chunk) + "\n" for chunk in chunks),
        encoding="utf-8",
    )
    monkeypatch.setattr(handbook_search, "CHUNKS_PATH", chunks_path)

    async def extract_document_text(
        document_id, session, application_id=None
    ):
        assert document_id == 7
        assert application_id == 42
        return [
            {
                "page_number": 2,
                "text": (
                    "Faculty qualifications; supporting documentation; "
                    "infrastructure requirements."
                ),
            },
            {"page_number": 3, "text": "Technical education requirements."},
        ]

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_document_text,
    )

    async def override_get_db():
        yield FakeSession()

    app.dependency_overrides[database.get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(database.get_db, None)


def test_check_regulations_returns_ranked_potential_references(
    regulation_client: TestClient,
) -> None:
    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 200
    report = response.json()
    assert report["document_id"] == 7
    assert report["status"] == "matches_found"
    assert report["candidate_terms"]
    assert "do not confirm violations or compliance" in report["message"]
    assert report["matches"]
    match = report["matches"][0]
    assert match["chunk_id"] == "chapter-approval"
    assert match["document_source_pages"] == [2]
    assert match["handbook_source_page"] == 17
    assert match["section_title"] == "Chapter-I Grant of Approval"
    assert len(match["matched_terms"]) >= 2
    assert "supporting documentation" in match["matched_text_excerpt"]
    assert match["relevance_score"] > 0
    assert all(item["chunk_id"] != "chapter-approval-overlap" for item in report["matches"])
    single_term_match = next(
        item for item in report["matches"] if item["chunk_id"] == "single-term-match"
    )
    assert report["matches"].index(match) < report["matches"].index(single_term_match)


def test_check_regulations_returns_clean_no_match_report(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def extract_unmatched_document(
        document_id, session, application_id=None
    ):
        return [{"page_number": 4, "text": "Xylophones zebras."}]

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_unmatched_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 200
    assert response.json()["status"] == "no_matches"
    assert response.json()["matches"] == []


def test_generic_terms_return_insufficient_evidence(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def extract_generic_document(document_id, session, application_id=None):
        return [
            {
                "page_number": 5,
                "text": "The system and systems used by the system.",
            }
        ]

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_generic_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 200
    report = response.json()
    assert report["status"] == "insufficient_evidence"
    assert report["candidate_terms"] == []
    assert report["matches"] == []


def test_candidate_statistics_match_original_chunk_presence_semantics() -> None:
    pages = [
        {
            "page_number": 2,
            "text": (
                "Qualified faculty support technical education. "
                "Qualified faculty are available."
            ),
        },
        {"page_number": 7, "text": "Laboratory infrastructure is adequate."},
    ]
    chunks = [
        {
            "text": "Qualified faculty and technical education requirements.",
            "source_page": 18,
        },
        {
            "text": "Qualified faculty, qualified faculty, and infrastructure.",
            "source_page": 19,
        },
        {"text": "Laboratory infrastructure requirements.", "source_page": 20},
    ]

    optimized = document_regulation_matching._candidate_statistics(pages, chunks)

    frequencies = {}
    source_pages = {}
    for page in pages:
        for tokens in document_regulation_matching._page_terms(page["text"]):
            meaningful = [
                token
                for token in tokens
                if token not in document_regulation_matching.STOP_WORDS
            ]
            for token in meaningful:
                frequencies[token] = frequencies.get(token, 0) + 1
                source_pages.setdefault(token, set()).add(page["page_number"])
            for size in (2, 3):
                for index in range(len(tokens) - size + 1):
                    phrase_tokens = tokens[index : index + size]
                    if any(
                        token in document_regulation_matching.STOP_WORDS
                        for token in phrase_tokens
                    ):
                        continue
                    phrase = " ".join(phrase_tokens)
                    frequencies[phrase] = frequencies.get(phrase, 0) + 1
                    source_pages.setdefault(phrase, set()).add(page["page_number"])

    reference_candidates = []
    for term, frequency in frequencies.items():
        phrase_tokens = term.split()
        chunk_frequency = sum(
            document_regulation_matching._contains_phrase(
                chunk["text"], phrase_tokens
            )
            for chunk in chunks
        )
        if not chunks:
            continue
        common_ratio = chunk_frequency / len(chunks)
        if (
            len(chunks)
            >= document_regulation_matching.MIN_CHUNKS_FOR_COMMON_TERM_FILTER
            and (
                (len(phrase_tokens) == 1
                 and common_ratio > document_regulation_matching.MAX_COMMON_TERM_CHUNK_RATIO)
                or (len(phrase_tokens) > 1 and common_ratio > 0.35)
            )
        ):
            continue
        specificity = (
            math.log((len(chunks) + 1) / (chunk_frequency + 1)) + 1
        ) * (1.5 if len(phrase_tokens) > 1 else 1.0)
        reference_candidates.append(
            {
                "term": term,
                "tokens": phrase_tokens,
                "score": specificity * math.log1p(frequency),
                "specificity": specificity,
            }
        )
    reference_candidates.sort(
        key=lambda candidate: (
            -candidate["score"],
            -len(candidate["tokens"]),
            candidate["term"],
        )
    )
    selected = []
    used_tokens = set()
    for candidate in reference_candidates:
        if used_tokens.intersection(candidate["tokens"]):
            continue
        selected.append(candidate)
        used_tokens.update(candidate["tokens"])
        if len(selected) == document_regulation_matching.MAX_CANDIDATE_TERMS:
            break
    expected = (selected, source_pages)
    assert optimized == expected


def test_candidate_statistics_handles_realistic_chunk_count_quickly() -> None:
    pages = [
        {
            "page_number": page_number,
            "text": (
                "Qualified faculty maintain adequate laboratory infrastructure "
                "and technical education programme records. "
            )
            * 10,
        }
        for page_number in range(1, 16)
    ]
    chunks = [
        {
            "text": (
                "Handbook passage describes faculty qualifications, "
                "infrastructure requirements, and supporting documentation."
            )
        }
        for _ in range(674)
    ]

    started = time.perf_counter()
    candidates, _ = document_regulation_matching._candidate_statistics(pages, chunks)
    elapsed = time.perf_counter() - started

    assert candidates
    assert elapsed < 2.0


def test_single_distinctive_term_match_is_low_confidence(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def extract_one_term_document(document_id, session, application_id=None):
        return [{"page_number": 6, "text": "Faculty qualifications."}]

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_one_term_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 200
    assert response.json()["status"] == "low_confidence"
    assert response.json()["matches"]


def test_check_regulations_handles_missing_document(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def missing_document(document_id, session, application_id=None):
        raise document_text_extraction.StoredDocumentNotFoundError()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        missing_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/999/check-regulations"
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


def test_check_regulations_hides_application_document_mismatch(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def mismatched_document(document_id, session, application_id=None):
        raise document_text_extraction.DocumentApplicationMismatchError()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        mismatched_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found."}


def test_check_regulations_handles_empty_extracted_text(
    regulation_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def extract_empty_document(document_id, session, application_id=None):
        raise document_text_extraction.NoExtractableTextError()

    monkeypatch.setattr(
        document_text_extraction,
        "extract_document_text",
        extract_empty_document,
    )

    response = regulation_client.post(
        "/applications/42/documents/7/check-regulations"
    )

    assert response.status_code == 200
    assert response.json()["status"] == "no_extractable_text"
    assert response.json()["matches"] == []
