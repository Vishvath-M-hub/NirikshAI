"""DPDPA 2023 PII masking utility for redacting sensitive personal data before LLM calls."""

import re
from typing import Any

_PII_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    (
        "aadhaar",
        re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b"),
        "[REDACTED_AADHAAR]",
    ),
    (
        "pan",
        re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"),
        "[REDACTED_PAN]",
    ),
    (
        "email",
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        "[REDACTED_EMAIL]",
    ),
    (
        "phone",
        re.compile(r"(?:\+91[\s-]?)?\b[6-9]\d{9}\b"),
        "[REDACTED_PHONE]",
    ),
]


def redact_pii_text(text: str) -> tuple[str, dict[str, int]]:
    """Masks sensitive personal identifiers in text and returns per-category counts."""
    if not text:
        return text, {}
    redacted = text
    counts: dict[str, int] = {}
    for category, pattern, replacement in _PII_PATTERNS:
        redacted, n = pattern.subn(replacement, redacted)
        if n > 0:
            counts[category] = counts.get(category, 0) + n
    return redacted, counts


def redact_document_context(
    document_context: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Returns a copy of document_context with PII masked and a DPDPA summary."""
    masked_pages: list[dict[str, Any]] = []
    total_counts: dict[str, int] = {}

    for page in document_context:
        masked_text, page_counts = redact_pii_text(str(page.get("text", "")))
        for cat, cnt in page_counts.items():
            total_counts[cat] = total_counts.get(cat, 0) + cnt
        masked_pages.append({**page, "text": masked_text})

    total_redactions = sum(total_counts.values())
    return masked_pages, {
        "act": "DPDPA 2023 (India)",
        "pii_masked_before_llm": True,
        "redactions_count": total_redactions,
        "masked_categories": total_counts,
    }
