import json
import sys
from pathlib import Path

import pymupdf


def main() -> int:
    reference_dir = Path(__file__).resolve().parents[1] / "data" / "reference"
    pdf_files = sorted(reference_dir.glob("*.pdf"))

    if not pdf_files:
        print(f"No PDF handbook found in {reference_dir}.", file=sys.stderr)
        return 1
    if len(pdf_files) > 1:
        filenames = ", ".join(path.name for path in pdf_files)
        print(
            f"Expected one handbook PDF in {reference_dir}, found: {filenames}",
            file=sys.stderr,
        )
        return 1

    pdf_path = pdf_files[0]
    output_path = reference_dir / "handbook_text.jsonl"

    try:
        with pymupdf.open(pdf_path) as document:
            records = []
            empty_pages = []
            for page_number, page in enumerate(document, start=1):
                try:
                    text = page.get_text("text")
                except Exception as exc:
                    print(
                        f"Could not extract page {page_number} from "
                        f"{pdf_path.name}: {type(exc).__name__}: {exc}",
                        file=sys.stderr,
                    )
                    return 1

                records.append({"page_number": page_number, "text": text})
                if not text.strip():
                    empty_pages.append(page_number)
    except Exception as exc:
        print(
            f"Could not read PDF {pdf_path.name}: {type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return 1

    try:
        with output_path.open("w", encoding="utf-8", newline="\n") as output_file:
            for record in records:
                output_file.write(json.dumps(record, ensure_ascii=False) + "\n")
    except OSError as exc:
        print(
            f"Could not write extracted text to {output_path}: "
            f"{type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return 1

    text_pages = len(records) - len(empty_pages)
    print(f"Handbook: {pdf_path.name}")
    print(f"Total pages: {len(records)}")
    print(f"Pages containing text: {text_pages}")
    print(f"Pages with no extractable text: {len(empty_pages)}")
    if empty_pages:
        print("Pages with no extractable text (1-based): " + ", ".join(map(str, empty_pages)))
    print(f"Output: {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
