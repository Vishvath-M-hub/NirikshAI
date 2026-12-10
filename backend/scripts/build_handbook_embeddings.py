"""Embed each handbook chunk and persist vectors for semantic retrieval."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services import handbook_search
from app.services import handbook_semantic_search


def main() -> int:
    chunks_path = handbook_search.CHUNKS_PATH
    output_path = handbook_semantic_search.INDEX_PATH
    temporary_path = output_path.with_name(output_path.name + ".tmp")

    try:
        chunks = handbook_search.load_chunks(chunks_path)
        embeddings = handbook_semantic_search.encode_texts(
            [chunk["text"] for chunk in chunks]
        )
        handbook_semantic_search.write_embedding_index(
            temporary_path, chunks, embeddings
        )
        indexed_chunks = handbook_semantic_search.load_embedding_index(
            temporary_path, chunks_path
        )
        temporary_path.replace(output_path)
    except (
        OSError,
        ValueError,
        handbook_search.HandbookDataError,
        handbook_semantic_search.SemanticSearchDataError,
    ) as exc:
        if temporary_path.exists():
            temporary_path.unlink()
        print(f"Could not build or validate handbook embedding index: {exc}", file=sys.stderr)
        return 1

    print(f"Output: {output_path}")
    print(f"Chunks embedded: {len(indexed_chunks)}")
    print(f"Vector dimensions: {len(indexed_chunks[0]['embedding'])}")
    print(
        "Validation: passed (valid JSONL, unique source IDs, exact source "
        "metadata, matching chunk fingerprint, finite vectors)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
