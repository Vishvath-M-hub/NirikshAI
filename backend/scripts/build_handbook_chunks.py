import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any


CHUNK_SIZE = 1200
CHUNK_OVERLAP = 200
UNKNOWN_SECTION = "Unknown section"
SENTENCE_END = re.compile(r"""[.!?]["')\]]*\s+""")
WORD_BOUNDARY = re.compile(r"\s+")


def load_jsonl_pages(path: Path) -> list[dict[str, Any]]:
    pages = []
    try:
        with path.open(encoding="utf-8") as input_file:
            for line_number, line in enumerate(input_file, start=1):
                try:
                    page = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(
                        f"Invalid JSON on line {line_number} of {path.name}: {exc}"
                    ) from exc
                if (
                    not isinstance(page, dict)
                    or not isinstance(page.get("page_number"), int)
                    or isinstance(page.get("page_number"), bool)
                    or page["page_number"] < 1
                    or not isinstance(page.get("text"), str)
                ):
                    raise ValueError(
                        f"Invalid page record on line {line_number} of {path.name}"
                    )
                pages.append(page)
    except OSError as exc:
        raise ValueError(f"Could not read {path}: {type(exc).__name__}: {exc}") from exc

    page_numbers = [page["page_number"] for page in pages]
    if not pages or page_numbers != list(range(1, len(pages) + 1)):
        raise ValueError(
            f"{path.name} must contain contiguous 1-based page_number values"
        )
    return pages


def load_index_entries(path: Path) -> list[dict[str, Any]]:
    try:
        with path.open(encoding="utf-8") as input_file:
            index = json.load(input_file)
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Could not read valid JSON from {path}: {exc}") from exc

    if not isinstance(index, dict) or not isinstance(index.get("entries"), list):
        raise ValueError(f"{path.name} must contain an entries array")

    entries = []
    for entry in index["entries"]:
        if not isinstance(entry, dict) or not isinstance(entry.get("title"), str):
            continue
        page_number = entry.get("pdf_page_number")
        page_index = entry.get("pdf_page_index")
        if (
            not isinstance(page_number, int)
            or isinstance(page_number, bool)
            or page_number < 1
            or page_index != page_number - 1
            or not entry["title"].strip()
        ):
            continue
        entries.append(
            {
                "page_number": page_number,
                "title": entry["title"].strip(),
            }
        )

    entries.sort(key=lambda entry: entry["page_number"])
    if len({entry["page_number"] for entry in entries}) != len(entries):
        raise ValueError(f"{path.name} contains ambiguous duplicate page references")
    return entries


def section_for_page(
    page: dict[str, Any], index_entries: list[dict[str, Any]]
) -> str:
    if re.search(r"(?im)^\s*INDEX\s*$", page["text"]):
        return UNKNOWN_SECTION

    matching_entries = [
        entry
        for entry in index_entries
        if entry["page_number"] <= page["page_number"]
    ]
    if not matching_entries:
        return UNKNOWN_SECTION
    return matching_entries[-1]["title"]


def sentence_boundaries(text: str) -> list[int]:
    boundaries = [match.end() for match in SENTENCE_END.finditer(text)]
    if not boundaries or boundaries[-1] != len(text):
        boundaries.append(len(text))
    return boundaries


def split_long_sentence(text: str, start: int, end: int) -> int:
    target = min(start + CHUNK_SIZE, end)
    if target == end:
        return end
    boundaries = [
        match.end()
        for match in WORD_BOUNDARY.finditer(text, start, target)
    ]
    if boundaries:
        return boundaries[-1]
    next_boundary = WORD_BOUNDARY.search(text, target, end)
    return next_boundary.end() if next_boundary else end


def split_page_text(text: str) -> list[str]:
    if not text.strip():
        return []

    boundaries = sentence_boundaries(text)
    chunks = []
    start = 0
    while start < len(text):
        if len(text) - start <= CHUNK_SIZE:
            end = len(text)
        else:
            available_boundaries = [
                boundary
                for boundary in boundaries
                if start < boundary <= start + CHUNK_SIZE
            ]
            end = max(available_boundaries) if available_boundaries else None
            next_sentence_end = next(
                (
                    boundary
                    for boundary in boundaries
                    if boundary > start + CHUNK_SIZE
                ),
                len(text),
            )
            if (
                end is None
                or end - start < CHUNK_SIZE - CHUNK_OVERLAP
            ) and next_sentence_end - start <= CHUNK_SIZE * 2:
                end = next_sentence_end
            elif end is None:
                end = split_long_sentence(text, start, next_sentence_end)

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break

        if end - start <= CHUNK_OVERLAP:
            next_start = end
        else:
            next_start = max(start + 1, end - CHUNK_OVERLAP)
            sentence_starts = [
                boundary
                for boundary in boundaries
                if next_start <= boundary < end
            ]
            if sentence_starts:
                next_start = sentence_starts[0]
            else:
                whitespace = WORD_BOUNDARY.search(text, next_start, end)
                if whitespace:
                    next_start = whitespace.end()
        start = next_start
    return chunks


def make_chunk_id(page_number: int, chunk_index: int, text: str) -> str:
    stable_content = f"{page_number}\0{chunk_index}\0{text}".encode("utf-8")
    digest = hashlib.sha256(stable_content).hexdigest()[:12]
    return f"page-{page_number:04d}-chunk-{chunk_index:04d}-{digest}"


def build_chunks(
    pages: list[dict[str, Any]], index_entries: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    chunks = []
    for page in pages:
        page_number = page["page_number"]
        section_title = section_for_page(page, index_entries)
        for chunk_index, text in enumerate(split_page_text(page["text"])):
            chunks.append(
                {
                    "chunk_id": make_chunk_id(page_number, chunk_index, text),
                    "text": text,
                    "source_page": page_number,
                    "section_title": section_title,
                    "chunk_index": chunk_index,
                }
            )
    return chunks


def validate_chunks(chunks: list[dict[str, Any]], source_pages: set[int]) -> None:
    if not chunks:
        raise ValueError("No non-empty chunks were generated")

    chunk_ids = set()
    for chunk in chunks:
        if not isinstance(chunk, dict) or not chunk.get("text", "").strip():
            raise ValueError("Generated output contains an empty or invalid chunk")
        chunk_id = chunk.get("chunk_id")
        if not isinstance(chunk_id, str) or chunk_id in chunk_ids:
            raise ValueError("Generated output contains a missing or duplicate chunk ID")
        chunk_ids.add(chunk_id)
        if chunk.get("source_page") not in source_pages:
            raise ValueError(
                f"Generated chunk references unknown source page "
                f"{chunk.get('source_page')}"
            )
        if not isinstance(chunk.get("section_title"), str) or not isinstance(
            chunk.get("chunk_index"), int
        ):
            raise ValueError("Generated chunk has invalid section or index metadata")


def main() -> int:
    reference_dir = Path(__file__).resolve().parents[1] / "data" / "reference"
    text_path = reference_dir / "handbook_text.jsonl"
    index_path = reference_dir / "handbook_index.json"
    output_path = reference_dir / "handbook_chunks.jsonl"

    try:
        pages = load_jsonl_pages(text_path)
        index_entries = load_index_entries(index_path)
        chunks = build_chunks(pages, index_entries)
        source_pages = {page["page_number"] for page in pages}
        validate_chunks(chunks, source_pages)

        with output_path.open("w", encoding="utf-8", newline="\n") as output_file:
            for chunk in chunks:
                output_file.write(json.dumps(chunk, ensure_ascii=False) + "\n")

        validated_chunks = load_chunks(output_path)
        validate_chunks(validated_chunks, source_pages)
    except (OSError, ValueError) as exc:
        print(f"Could not build or validate handbook chunks: {exc}", file=sys.stderr)
        return 1

    sizes = [len(chunk["text"]) for chunk in validated_chunks]
    print(f"Output: {output_path}")
    print(f"Chunks: {len(validated_chunks)}")
    print(
        f"Chunk size (characters): min={min(sizes)}, "
        f"average={sum(sizes) / len(sizes):.0f}, max={max(sizes)}"
    )
    print(
        "Validation: passed (non-empty, valid JSONL, unique IDs, "
        "valid source-page references)"
    )
    return 0


def load_chunks(path: Path) -> list[dict[str, Any]]:
    chunks = []
    try:
        with path.open(encoding="utf-8") as input_file:
            for line_number, line in enumerate(input_file, start=1):
                try:
                    chunk = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(
                        f"Invalid JSONL output on line {line_number}: {exc}"
                    ) from exc
                if not isinstance(chunk, dict):
                    raise ValueError(f"Invalid chunk on output line {line_number}")
                chunks.append(chunk)
    except OSError as exc:
        raise ValueError(f"Could not read generated output: {exc}") from exc
    return chunks


if __name__ == "__main__":
    raise SystemExit(main())
