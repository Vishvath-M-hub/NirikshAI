import json
import re
import sys
from pathlib import Path
from typing import Any

import pymupdf


HANDBOOK_TITLE = "Approval Process Handbook 2024-2027"
PRINTED_PAGE_PATTERN = re.compile(r"(?:\d+|[ivxlcdm]+)", re.IGNORECASE)


def load_extracted_pages(path: Path) -> list[dict[str, Any]]:
    pages = []
    try:
        with path.open(encoding="utf-8") as input_file:
            for line_number, line in enumerate(input_file, start=1):
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(
                        f"Invalid JSON on line {line_number} of {path.name}: {exc}"
                    ) from exc
                if (
                    not isinstance(record, dict)
                    or not isinstance(record.get("page_number"), int)
                    or not isinstance(record.get("text"), str)
                ):
                    raise ValueError(
                        f"Invalid page record on line {line_number} of {path.name}"
                    )
                pages.append(record)
    except OSError as exc:
        raise ValueError(f"Could not read {path}: {type(exc).__name__}: {exc}") from exc

    if not pages or [page["page_number"] for page in pages] != list(
        range(1, len(pages) + 1)
    ):
        raise ValueError(
            f"{path.name} must contain contiguous 1-based page_number values"
        )
    return pages


def parse_printed_index(text: str) -> list[dict[str, Any]]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    index_positions = [
        position
        for position, line in enumerate(lines)
        if line.casefold() == "index"
    ]
    if len(index_positions) != 1:
        raise ValueError("Expected one standalone INDEX heading in extracted text")

    start = index_positions[0] + 1
    header_end = None
    for position in range(start, len(lines) - 2):
        if (
            lines[position].casefold() == "particulars"
            and lines[position + 1].casefold() == "page"
            and lines[position + 2].casefold() == "no."
        ):
            header_end = position + 3
            break
    if header_end is None:
        raise ValueError("Could not identify the printed INDEX table headers")

    entries = []
    position = header_end
    expected_serial = 1
    while position + 2 < len(lines) and lines[position] == str(expected_serial):
        title = lines[position + 1]
        printed_page_number = lines[position + 2]
        if (
            not title
            or not PRINTED_PAGE_PATTERN.fullmatch(printed_page_number)
        ):
            raise ValueError(
                f"Malformed printed INDEX entry {expected_serial} on its source page"
            )
        entries.append(
            {
                "title": title,
                "level": 1,
                "parent": None,
                "printed_page_number": printed_page_number,
            }
        )
        expected_serial += 1
        position += 3

    if not entries:
        raise ValueError("The printed INDEX table contains no parseable entries")
    return entries


def find_index_page(pages: list[dict[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    candidates = []
    for page in pages:
        if re.search(r"(?im)^\s*INDEX\s*$", page["text"]):
            try:
                entries = parse_printed_index(page["text"])
            except ValueError:
                continue
            candidates.append((page, entries))
    if len(candidates) != 1:
        raise ValueError(
            f"Expected one complete printed INDEX page, found {len(candidates)}"
        )
    return candidates[0]


def find_target_page(
    entry: dict[str, Any], pages: list[dict[str, Any]]
) -> int | None:
    printed_page_number = entry["printed_page_number"]
    candidates = []
    if printed_page_number.isdigit():
        for page in pages:
            lines = [line.strip() for line in page["text"].splitlines() if line.strip()]
            if (
                len(lines) > 1
                and lines[0] == HANDBOOK_TITLE
                and lines[1] == printed_page_number
            ):
                candidates.append(page["page_number"])
    else:
        expected = printed_page_number.casefold()
        for page in pages:
            lines = [line.strip() for line in page["text"].splitlines() if line.strip()]
            if any(line.casefold() == expected for line in lines[-3:]):
                candidates.append(page["page_number"])
    if len(candidates) > 1:
        title_tokens = re.findall(r"[a-z0-9]+", entry["title"].casefold())
        matching_headings = []
        for page in pages:
            if page["page_number"] not in candidates:
                continue
            first_lines = " ".join(
                line.strip()
                for line in page["text"].splitlines()[:12]
                if line.strip()
            )
            page_tokens = re.findall(r"[a-z0-9]+", first_lines.casefold())
            for start in range(len(page_tokens) - len(title_tokens) + 1):
                if page_tokens[start : start + len(title_tokens)] == title_tokens:
                    matching_headings.append(page["page_number"])
                    break
        if len(matching_headings) == 1:
            candidates = matching_headings
    if len(candidates) != 1:
        return None
    return candidates[0] - 1


def usable_embedded_toc(
    toc: list[list[Any]], page_count: int
) -> list[dict[str, Any]]:
    entries = []
    hierarchy: list[str] = []
    for item in toc:
        if (
            len(item) < 3
            or not isinstance(item[0], int)
            or item[0] < 1
            or not isinstance(item[1], str)
            or not item[1].strip()
            or not isinstance(item[2], int)
            or item[2] < 1
            or item[2] > page_count
        ):
            return []

        level, title, pdf_page_number = item[:3]
        hierarchy = hierarchy[: level - 1]
        parent = hierarchy[level - 2] if level > 1 and len(hierarchy) >= level - 1 else None
        hierarchy.append(title.strip())
        entries.append(
            {
                "title": title.strip(),
                "level": level,
                "parent": parent,
                "printed_page_number": None,
                "pdf_page_index": pdf_page_number - 1,
                "pdf_page_number": pdf_page_number,
                "page_reference_source": "embedded_toc",
                "source_pdf_page_index": None,
                "source_pdf_page_number": None,
            }
        )
    return entries


def validate_output(data: dict[str, Any]) -> None:
    if data["schema_version"] != 1 or not data["entries"]:
        raise ValueError("Generated index has no entries or an unsupported schema")
    for entry in data["entries"]:
        if not entry["title"] or entry["level"] < 1:
            raise ValueError("Generated index contains an invalid TOC entry")
        page_index = entry["pdf_page_index"]
        page_number = entry["pdf_page_number"]
        if (page_index is None) != (page_number is None):
            raise ValueError("PDF page index and 1-based page number must agree")
        if page_index is not None and page_number != page_index + 1:
            raise ValueError("PDF page index and 1-based page number are inconsistent")
        if entry["page_reference_source"] == "printed_index":
            if not PRINTED_PAGE_PATTERN.fullmatch(entry["printed_page_number"]):
                raise ValueError("Generated index contains an invalid printed page number")


def main() -> int:
    reference_dir = Path(__file__).resolve().parents[1] / "data" / "reference"
    pdf_path = reference_dir / "AICTE_Handbook.pdf"
    text_path = reference_dir / "handbook_text.jsonl"
    output_path = reference_dir / "handbook_index.json"

    if not pdf_path.is_file():
        print(f"Handbook PDF not found: {pdf_path}", file=sys.stderr)
        return 1

    try:
        pages = load_extracted_pages(text_path)
        with pymupdf.open(pdf_path) as document:
            reported_page_count = document.page_count
            embedded_toc = usable_embedded_toc(
                document.get_toc(), reported_page_count
            )
            embedded_toc_entry_count = len(embedded_toc)
            is_repaired = document.is_repaired
    except Exception as exc:
        print(
            f"Could not inspect handbook PDF or extracted text: "
            f"{type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return 1

    source_page = None
    if embedded_toc:
        entries = embedded_toc
        toc_source = "embedded_pdf_toc"
    else:
        try:
            source_page, printed_entries = find_index_page(pages)
        except ValueError as exc:
            print(f"No usable embedded TOC or printed INDEX: {exc}", file=sys.stderr)
            return 1

        entries = []
        for entry in printed_entries:
            pdf_page_index = find_target_page(entry, pages)
            entries.append(
                {
                    **entry,
                    "pdf_page_index": pdf_page_index,
                    "pdf_page_number": (
                        pdf_page_index + 1 if pdf_page_index is not None else None
                    ),
                    "page_reference_source": (
                        "printed_index"
                        if pdf_page_index is not None
                        else "printed_index_unmapped"
                    ),
                    "source_pdf_page_index": source_page["page_number"] - 1,
                    "source_pdf_page_number": source_page["page_number"],
                }
            )
        toc_source = "printed_index"

    data = {
        "schema_version": 1,
        "source_pdf": pdf_path.name,
        "source_text": text_path.name,
        "toc_source": toc_source,
        "embedded_toc_entry_count": embedded_toc_entry_count,
        "pdf_page_count_reported_by_pymupdf": reported_page_count,
        "extracted_text_page_count": len(pages),
        "pdf_repaired_by_pymupdf": is_repaired,
        "entries": entries,
        "limitations": [],
    }
    if reported_page_count != len(pages):
        data["limitations"].append(
            "PyMuPDF reports a different PDF page count than handbook_text.jsonl; "
            "PDF page indexes are derived from the extracted text page_number values."
        )
    if not embedded_toc:
        data["limitations"].append(
            "No usable embedded PDF TOC was available; entries come from the "
            "explicitly labeled printed INDEX. Its entries are all one level."
        )
    if any(entry["pdf_page_index"] is None for entry in entries):
        data["limitations"].append(
            "Some printed page references could not be mapped uniquely to an "
            "extracted PDF page and are left unresolved."
        )

    try:
        validate_output(data)
        with output_path.open("w", encoding="utf-8", newline="\n") as output_file:
            json.dump(data, output_file, ensure_ascii=False, indent=2)
            output_file.write("\n")
        with output_path.open(encoding="utf-8") as output_file:
            validate_output(json.load(output_file))
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(
            f"Could not write or validate {output_path}: "
            f"{type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return 1

    print(f"Output: {output_path}")
    print(f"TOC source: {toc_source}")
    print(f"Entries: {len(entries)}")
    print(f"PyMuPDF page count: {reported_page_count}")
    print(f"Extracted text page count: {len(pages)}")
    print(
        "Mapped printed page references: "
        f"{sum(entry['pdf_page_index'] is not None for entry in entries)}/{len(entries)}"
    )
    for limitation in data["limitations"]:
        print(f"Limitation: {limitation}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
