"""Case-insensitive keyword search over extracted handbook chunks.

Results are ranked by total query-term occurrences plus the fraction of distinct
query terms present. This is keyword matching, not semantic search.
"""

import json
import re
from pathlib import Path
from typing import Any


CHUNKS_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "reference"
    / "handbook_chunks.jsonl"
)
MAX_RESULTS = 100


class HandbookDataError(Exception):
    """Raised when the handbook chunk file is unavailable or invalid."""


def load_chunks(path: Path | None = None) -> list[dict[str, Any]]:
    path = path or CHUNKS_PATH
    chunks = []
    chunk_ids = set()
    try:
        with path.open(encoding="utf-8") as chunks_file:
            for line_number, line in enumerate(chunks_file, start=1):
                try:
                    chunk = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise HandbookDataError(
                        f"Invalid JSON in handbook chunks on line {line_number}"
                    ) from exc

                if (
                    not isinstance(chunk, dict)
                    or not isinstance(chunk.get("chunk_id"), str)
                    or not chunk["chunk_id"]
                    or not isinstance(chunk.get("text"), str)
                    or not chunk["text"].strip()
                    or not isinstance(chunk.get("source_page"), int)
                    or isinstance(chunk.get("source_page"), bool)
                    or chunk["source_page"] < 1
                    or not isinstance(chunk.get("section_title"), str)
                ):
                    raise HandbookDataError(
                        f"Invalid handbook chunk on line {line_number}"
                    )
                if chunk["chunk_id"] in chunk_ids:
                    raise HandbookDataError(
                        f"Duplicate handbook chunk ID on line {line_number}"
                    )
                chunk_ids.add(chunk["chunk_id"])
                chunks.append(chunk)
    except OSError as exc:
        raise HandbookDataError("Could not read handbook chunks") from exc

    return chunks


def search_chunks(
    query: str, chunks: list[dict[str, Any]], limit: int = 5
) -> list[dict[str, Any]]:
    terms = list(dict.fromkeys(re.findall(r"\w+", query.casefold())))
    if not terms:
        raise ValueError("Search query must contain at least one keyword")
    if not 1 <= limit <= MAX_RESULTS:
        raise ValueError(f"Limit must be between 1 and {MAX_RESULTS}")

    results = []
    for chunk in chunks:
        text = chunk["text"]
        normalized_text = text.casefold()
        frequencies = {
            term: len(
                re.findall(rf"(?<!\w){re.escape(term)}(?!\w)", normalized_text)
            )
            for term in terms
        }
        matched_terms = sum(count > 0 for count in frequencies.values())
        if not matched_terms:
            continue

        score = sum(frequencies.values()) + matched_terms / len(terms)
        results.append(
            {
                "chunk_id": chunk["chunk_id"],
                "text": text,
                "source_page": chunk["source_page"],
                "section_title": chunk["section_title"],
                "score": score,
            }
        )

    results.sort(
        key=lambda result: (
            -result["score"],
            result["source_page"],
            result["chunk_id"],
        )
    )
    return results[:limit]


def search_handbook(query: str, limit: int = 5) -> list[dict[str, Any]]:
    return search_chunks(query, load_chunks(), limit)
