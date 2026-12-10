import math
import re
from collections import Counter, defaultdict
from typing import Any

from app.services import handbook_search

MAX_CANDIDATE_TERMS = 6
RESULTS_PER_TERM = 5
MAX_REPORT_MATCHES = 10
MAX_EXCERPT_LENGTH = 500
MAX_COMMON_TERM_CHUNK_RATIO = 0.15
MIN_CHUNKS_FOR_COMMON_TERM_FILTER = 20
NEAR_DUPLICATE_THRESHOLD = 0.85
STOP_WORDS = {
    "about",
    "all",
    "and",
    "are",
    "after",
    "also",
    "any",
    "among",
    "application",
    "applications",
    "been",
    "but",
    "because",
    "before",
    "being",
    "between",
    "could",
    "each",
    "for",
    "has",
    "here",
    "how",
    "document",
    "documents",
    "into",
    "include",
    "includes",
    "including",
    "its",
    "may",
    "not",
    "one",
    "our",
    "out",
    "same",
    "some",
    "than",
    "the",
    "then",
    "them",
    "there",
    "they",
    "this",
    "those",
    "too",
    "use",
    "used",
    "using",
    "was",
    "were",
    "what",
    "when",
    "where",
    "who",
    "why",
    "will",
    "you",
    "from",
    "have",
    "must",
    "shall",
    "should",
    "such",
    "system",
    "systems",
    "that",
    "their",
    "these",
    "through",
    "under",
    "upon",
    "which",
    "with",
    "within",
}
TOKEN_PATTERN = re.compile(r"[a-zA-Z][a-zA-Z0-9-]{2,}")


def _page_terms(text: str) -> list[list[str]]:
    sentences = re.split(r"(?<=[.!?;:])\s+", text.casefold())
    return [
        TOKEN_PATTERN.findall(sentence)
        for sentence in sentences
        if sentence.strip()
    ]


def _normalized_tokens(text: str) -> list[str]:
    return TOKEN_PATTERN.findall(text.casefold())


def _contains_phrase(text: str, phrase_tokens: list[str]) -> bool:
    tokens = _normalized_tokens(text)
    size = len(phrase_tokens)
    return any(
        tokens[index : index + size] == phrase_tokens
        for index in range(len(tokens) - size + 1)
    )


def _candidate_statistics(
    pages: list[dict[str, Any]], chunks: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], dict[str, set[int]]]:
    frequencies: Counter[str] = Counter()
    source_pages: dict[str, set[int]] = defaultdict(set)
    for page in pages:
        page_number = page["page_number"]
        for tokens in _page_terms(page["text"]):
            meaningful = [token for token in tokens if token not in STOP_WORDS]
            frequencies.update(meaningful)
            for token in meaningful:
                source_pages[token].add(page_number)
            for phrase_size in (2, 3):
                for index in range(len(tokens) - phrase_size + 1):
                    phrase_tokens = tokens[index : index + phrase_size]
                    if any(token in STOP_WORDS for token in phrase_tokens):
                        continue
                    phrase = " ".join(phrase_tokens)
                    frequencies[phrase] += 1
                    source_pages[phrase].add(page_number)

    candidate_phrases = {tuple(term.split()) for term in frequencies}
    chunk_term_frequencies: Counter[tuple[str, ...]] = Counter()
    for chunk in chunks:
        tokens = _normalized_tokens(chunk["text"])
        chunk_terms = {
            tuple(tokens[index : index + size])
            for size in (1, 2, 3)
            for index in range(len(tokens) - size + 1)
        }
        chunk_term_frequencies.update(chunk_terms.intersection(candidate_phrases))

    chunk_count = len(chunks)
    candidates = []
    for term, frequency in frequencies.items():
        phrase_tokens = term.split()
        chunk_frequency = chunk_term_frequencies[tuple(phrase_tokens)]
        if not chunk_count:
            continue
        common_ratio = chunk_frequency / chunk_count
        should_filter_common_single = (
            chunk_count >= MIN_CHUNKS_FOR_COMMON_TERM_FILTER
            and len(phrase_tokens) == 1
            and common_ratio > MAX_COMMON_TERM_CHUNK_RATIO
        )
        should_filter_common_phrase = (
            chunk_count >= MIN_CHUNKS_FOR_COMMON_TERM_FILTER
            and len(phrase_tokens) > 1
            and common_ratio > 0.35
        )
        if should_filter_common_single or should_filter_common_phrase:
            continue

        inverse_document_frequency = math.log(
            (chunk_count + 1) / (chunk_frequency + 1)
        ) + 1
        phrase_preference = 1.5 if len(phrase_tokens) > 1 else 1.0
        specificity = inverse_document_frequency * phrase_preference
        score = specificity * math.log1p(frequency)
        candidates.append(
            {
                "term": term,
                "tokens": phrase_tokens,
                "score": score,
                "specificity": specificity,
            }
        )

    candidates.sort(
        key=lambda candidate: (
            -candidate["score"],
            -len(candidate["tokens"]),
            candidate["term"],
        )
    )

    selected = []
    used_tokens: set[str] = set()
    for candidate in candidates:
        if used_tokens.intersection(candidate["tokens"]):
            continue
        selected.append(candidate)
        used_tokens.update(candidate["tokens"])
        if len(selected) == MAX_CANDIDATE_TERMS:
            break
    return selected, source_pages


def select_candidate_terms(
    pages: list[dict[str, Any]],
    chunks: list[dict[str, Any]] | None = None,
) -> tuple[list[str], dict[str, set[int]]]:
    selected, source_pages = _candidate_statistics(pages, chunks or [])
    return [candidate["term"] for candidate in selected], source_pages


def _is_near_duplicate(
    candidate: dict[str, Any], accepted: list[dict[str, Any]]
) -> bool:
    candidate_tokens = set(_normalized_tokens(candidate["matched_text_excerpt"]))
    if not candidate_tokens:
        return False
    for match in accepted:
        if match["handbook_source_page"] != candidate["handbook_source_page"]:
            continue
        match_tokens = set(_normalized_tokens(match["matched_text_excerpt"]))
        union = candidate_tokens | match_tokens
        if (
            union
            and len(candidate_tokens & match_tokens) / len(union)
            >= NEAR_DUPLICATE_THRESHOLD
        ):
            return True
    return False


def find_potential_references(
    document_id: int, pages: list[dict[str, Any]]
) -> dict[str, Any]:
    if not any(page["text"].strip() for page in pages):
        return {
            "document_id": document_id,
            "status": "no_extractable_text",
            "candidate_terms": [],
            "matches": [],
            "message": "The document contains no extractable text to compare.",
        }

    chunks = handbook_search.load_chunks()
    candidates, term_source_pages = _candidate_statistics(pages, chunks)
    candidate_terms = [candidate["term"] for candidate in candidates]
    if not candidates:
        return {
            "document_id": document_id,
            "status": "insufficient_evidence",
            "candidate_terms": [],
            "matches": [],
            "message": (
                "No sufficiently distinctive terms or phrases were found for "
                "a reliable keyword comparison."
            ),
        }

    combined: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        for result in handbook_search.search_chunks(
            candidate["term"], chunks, limit=RESULTS_PER_TERM
        ):
            if not _contains_phrase(result["text"], candidate["tokens"]):
                continue
            chunk_id = result["chunk_id"]
            match = combined.setdefault(
                chunk_id,
                {
                    "chunk_id": chunk_id,
                    "section_title": result["section_title"],
                    "handbook_source_page": result["source_page"],
                    "matched_text_excerpt": result["text"][:MAX_EXCERPT_LENGTH],
                    "relevance_score": 0.0,
                    "matched_terms": [],
                    "document_source_pages": set(),
                    "_distinctive_support": 0.0,
                },
            )
            specificity = candidate["specificity"]
            match["relevance_score"] += result["score"] * specificity
            match["_distinctive_support"] += specificity
            match["matched_terms"].append(candidate["term"])
            match["document_source_pages"].update(
                term_source_pages[candidate["term"]]
            )

    ranked = sorted(
        combined.values(),
        key=lambda match: (
            -match["_distinctive_support"],
            -match["relevance_score"],
            match["handbook_source_page"],
            match["chunk_id"],
        ),
    )
    matches = []
    for match in ranked:
        if _is_near_duplicate(match, matches):
            continue
        match["matched_terms"].sort()
        match["document_source_pages"] = sorted(match["document_source_pages"])
        match["relevance_score"] = round(match["relevance_score"], 3)
        match.pop("_distinctive_support")
        matches.append(match)
        if len(matches) == MAX_REPORT_MATCHES:
            break

    has_multi_term_support = bool(matches) and len(matches[0]["matched_terms"]) >= 2
    status = (
        "matches_found"
        if has_multi_term_support
        else "low_confidence"
        if matches
        else "no_matches"
    )
    message = (
        "Potentially relevant handbook references only; keyword matches do "
        "not confirm violations or compliance."
    )
    if status == "low_confidence":
        message = (
            "Low-confidence keyword references only; matches have limited "
            "distinctive-term support and do not confirm violations or compliance."
        )
    return {
        "document_id": document_id,
        "status": status,
        "candidate_terms": candidate_terms,
        "matches": matches,
        "message": message,
        "scoring": (
            "Scores combine the existing keyword frequency/coverage score, "
            "inverse handbook chunk frequency, and support from distinct "
            "candidate terms."
        ),
    }
