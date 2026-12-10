"""Local ONNX embedding retrieval for handbook chunks."""

import hashlib
import json
import logging
import math
import threading
import time
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

from app.services import handbook_search

MODEL_ID = "onnx-community/all-MiniLM-L6-v2-ONNX"
MODEL_REVISION = "aff7a1dc4e8a1ea593e6ea21e95c22ef0a25966f"
MODEL_DIR = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "models"
    / "all-MiniLM-L6-v2-ONNX"
)
INDEX_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "reference"
    / "handbook_embeddings.jsonl"
)
EMBEDDING_DIMENSION = 384
MAX_RESULTS = 100
MAX_SEQUENCE_LENGTH = 512
MODEL_FILES = (
    "model_q4.onnx",
    "model_q4.onnx_data",
    "vocab.txt",
    "tokenizer_config.json",
)
SPECIAL_TOKEN_IDS = {"[PAD]": 0, "[UNK]": 100, "[CLS]": 101, "[SEP]": 102}
_MODEL_LOAD_LOCK = threading.Lock()
_INDEX_LOAD_LOCK = threading.Lock()
LOGGER = logging.getLogger(__name__)


class SemanticSearchDataError(Exception):
    """Raised when the local embedding model or index is unavailable or invalid."""


def _fingerprint_chunks(chunks: list[dict[str, Any]]) -> str:
    serialized = json.dumps(
        chunks, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    return hashlib.sha256(serialized).hexdigest()


def _read_vocab(model_dir: Path) -> dict[str, int]:
    vocab_path = model_dir / "vocab.txt"
    try:
        with vocab_path.open(encoding="utf-8") as vocab_file:
            vocab = {
                token.rstrip("\r\n"): index
                for index, token in enumerate(vocab_file)
            }
    except OSError as exc:
        raise SemanticSearchDataError(
            "Local embedding model files are unavailable. Run "
            "scripts/download_embedding_model.py."
        ) from exc

    if any(vocab.get(token) != token_id for token, token_id in SPECIAL_TOKEN_IDS.items()):
        raise SemanticSearchDataError("The local embedding tokenizer is invalid.")
    try:
        tokenizer_config = json.loads(
            (model_dir / "tokenizer_config.json").read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError) as exc:
        raise SemanticSearchDataError(
            "The local embedding tokenizer configuration is unavailable or invalid."
        ) from exc
    if (
        tokenizer_config.get("tokenizer_class") != "BertTokenizer"
        or tokenizer_config.get("do_lower_case") is not True
    ):
        raise SemanticSearchDataError(
            "The local embedding tokenizer configuration is incompatible."
        )
    return vocab


def _load_model(model_dir: str) -> tuple[ort.InferenceSession, dict[str, int]]:
    with _MODEL_LOAD_LOCK:
        try:
            return _load_cached_model(model_dir)
        except SemanticSearchDataError as exc:
            LOGGER.error(
                "semantic_model_initialization_failed error_type=%s",
                type(exc).__name__,
            )
            raise


@lru_cache(maxsize=2)
def _load_cached_model(
    model_dir: str,
) -> tuple[ort.InferenceSession, dict[str, int]]:
    started = time.perf_counter()
    path = Path(model_dir)
    if any(not (path / filename).is_file() for filename in MODEL_FILES):
        raise SemanticSearchDataError(
            "Local embedding model files are unavailable. Run "
            "scripts/download_embedding_model.py."
        )

    vocab = _read_vocab(path)
    try:
        session = ort.InferenceSession(
            str(path / "model_q4.onnx"),
            providers=["CPUExecutionProvider"],
        )
    except (OSError, RuntimeError, ValueError) as exc:
        raise SemanticSearchDataError(
            "The local embedding model could not be loaded."
        ) from exc

    input_names = {item.name for item in session.get_inputs()}
    output_names = {item.name for item in session.get_outputs()}
    if not {"input_ids", "attention_mask", "token_type_ids"} <= input_names or (
        "last_hidden_state" not in output_names
    ):
        raise SemanticSearchDataError(
            "The local embedding model has an incompatible ONNX interface."
        )
    LOGGER.info(
        "semantic_model_initialized model_id=%s elapsed_seconds=%.3f",
        MODEL_ID,
        time.perf_counter() - started,
    )
    return session, vocab


def _is_whitespace(character: str) -> bool:
    return character in " \t\n\r" or unicodedata.category(character) == "Zs"


def _is_control(character: str) -> bool:
    return character not in "\t\n\r" and unicodedata.category(character) in {"Cc", "Cf"}


def _is_chinese_character(codepoint: int) -> bool:
    return (
        0x4E00 <= codepoint <= 0x9FFF
        or 0x3400 <= codepoint <= 0x4DBF
        or 0x20000 <= codepoint <= 0x2A6DF
        or 0x2A700 <= codepoint <= 0x2B73F
        or 0x2B740 <= codepoint <= 0x2B81F
        or 0x2B820 <= codepoint <= 0x2CEAF
        or 0xF900 <= codepoint <= 0xFAFF
        or 0x2F800 <= codepoint <= 0x2FA1F
    )


def _is_punctuation(character: str) -> bool:
    codepoint = ord(character)
    return (
        33 <= codepoint <= 47
        or 58 <= codepoint <= 64
        or 91 <= codepoint <= 96
        or 123 <= codepoint <= 126
        or unicodedata.category(character).startswith("P")
    )


def _basic_tokens(text: str) -> list[str]:
    cleaned = []
    for character in text:
        codepoint = ord(character)
        if codepoint in (0, 0xFFFD) or _is_control(character):
            continue
        if _is_whitespace(character):
            cleaned.append(" ")
        elif _is_chinese_character(codepoint):
            cleaned.extend((" ", character, " "))
        else:
            cleaned.append(character)

    tokens = []
    for token in "".join(cleaned).strip().split():
        token = unicodedata.normalize("NFD", token.lower())
        token = "".join(
            character
            for character in token
            if unicodedata.category(character) != "Mn"
        )
        current = []
        for character in token:
            if _is_punctuation(character):
                if current:
                    tokens.append("".join(current))
                    current = []
                tokens.append(character)
            else:
                current.append(character)
        if current:
            tokens.append("".join(current))
    return tokens


def _wordpiece(token: str, vocab: dict[str, int]) -> list[int]:
    if len(token) > 100:
        return [SPECIAL_TOKEN_IDS["[UNK]"]]

    pieces = []
    start = 0
    while start < len(token):
        end = len(token)
        piece_id = None
        while start < end:
            piece = token[start:end] if start == 0 else f"##{token[start:end]}"
            if piece in vocab:
                piece_id = vocab[piece]
                break
            end -= 1
        if piece_id is None:
            return [SPECIAL_TOKEN_IDS["[UNK]"]]
        pieces.append(piece_id)
        start = end
    return pieces


def _tokenize(text: str, vocab: dict[str, int]) -> list[int]:
    tokens = []
    for token in _basic_tokens(text):
        tokens.extend(_wordpiece(token, vocab))
    tokens = tokens[: MAX_SEQUENCE_LENGTH - 2]
    return [SPECIAL_TOKEN_IDS["[CLS]"], *tokens, SPECIAL_TOKEN_IDS["[SEP]"]]


def encode_texts(
    texts: list[str],
    model_dir: Path | str = MODEL_DIR,
    batch_size: int = 16,
) -> list[list[float]]:
    if not texts:
        return []
    if batch_size < 1:
        raise ValueError("Batch size must be positive")

    session, vocab = _load_model(str(Path(model_dir).resolve()))
    inference_started = time.perf_counter()
    embeddings: list[list[float]] = []
    try:
        for batch_start in range(0, len(texts), batch_size):
            batch = [
                _tokenize(text, vocab)
                for text in texts[batch_start : batch_start + batch_size]
            ]
            sequence_length = max(len(tokens) for tokens in batch)
            input_ids = np.full((len(batch), sequence_length), 0, dtype=np.int64)
            attention_mask = np.zeros_like(input_ids)
            for row, tokens in enumerate(batch):
                input_ids[row, : len(tokens)] = tokens
                attention_mask[row, : len(tokens)] = 1
            token_type_ids = np.zeros_like(input_ids)
            hidden_states = session.run(
                ["last_hidden_state"],
                {
                    "input_ids": input_ids,
                    "attention_mask": attention_mask,
                    "token_type_ids": token_type_ids,
                },
            )[0]
            mask = attention_mask.astype(np.float32)[:, :, np.newaxis]
            pooled = (hidden_states * mask).sum(axis=1) / mask.sum(axis=1)
            norms = np.linalg.norm(pooled, axis=1, keepdims=True)
            if np.any(norms == 0) or not np.isfinite(pooled).all():
                raise SemanticSearchDataError(
                    "The local embedding model returned an invalid vector."
                )
            normalized = pooled / norms
            embeddings.extend(normalized.astype(np.float32).tolist())
    except SemanticSearchDataError as exc:
        LOGGER.error(
            "semantic_embedding_failed texts=%d error_type=%s",
            len(texts),
            type(exc).__name__,
        )
        raise
    except (RuntimeError, ValueError) as exc:
        LOGGER.error(
            "semantic_embedding_failed texts=%d error_type=%s",
            len(texts),
            type(exc).__name__,
        )
        raise SemanticSearchDataError(
            "Text could not be embedded by the local model."
        ) from exc
    LOGGER.info(
        "semantic_embedding_completed texts=%d batches=%d elapsed_seconds=%.3f",
        len(texts),
        math.ceil(len(texts) / batch_size),
        time.perf_counter() - inference_started,
    )
    return embeddings


def write_embedding_index(
    path: Path,
    chunks: list[dict[str, Any]],
    embeddings: list[list[float]],
) -> None:
    if not chunks or len(chunks) != len(embeddings):
        raise ValueError("Every handbook chunk must have one embedding")
    dimensions = len(embeddings[0])
    if dimensions < 1 or any(len(vector) != dimensions for vector in embeddings):
        raise ValueError("Embedding vectors must have consistent dimensions")
    if any(
        not math.isfinite(value)
        for vector in embeddings
        for value in vector
    ):
        raise ValueError("Embedding vectors must contain only finite numbers")

    manifest = {
        "record_type": "manifest",
        "format_version": 1,
        "model_id": MODEL_ID,
        "model_revision": MODEL_REVISION,
        "embedding_dimension": dimensions,
        "chunk_count": len(chunks),
        "chunks_sha256": _fingerprint_chunks(chunks),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as output_file:
        output_file.write(json.dumps(manifest, ensure_ascii=False) + "\n")
        for chunk, embedding in zip(chunks, embeddings):
            record = {**chunk, "embedding": embedding}
            output_file.write(json.dumps(record, ensure_ascii=False) + "\n")


def load_embedding_index(
    index_path: Path | None = None,
    chunks_path: Path | None = None,
) -> list[dict[str, Any]]:
    resolved_index_path = (index_path or INDEX_PATH).resolve()
    resolved_chunks_path = (chunks_path or handbook_search.CHUNKS_PATH).resolve()
    if index_path is not None or chunks_path is not None:
        return _read_embedding_index(resolved_index_path, resolved_chunks_path)
    with _INDEX_LOAD_LOCK:
        try:
            return _load_default_embedding_index(
                str(resolved_index_path),
                str(resolved_chunks_path),
            )
        except SemanticSearchDataError as exc:
            LOGGER.error(
                "semantic_index_initialization_failed error_type=%s",
                type(exc).__name__,
            )
            raise


@lru_cache(maxsize=1)
def _load_default_embedding_index(
    index_path: str,
    chunks_path: str,
) -> list[dict[str, Any]]:
    return _read_embedding_index(Path(index_path), Path(chunks_path))


def _read_embedding_index(
    index_path: Path,
    chunks_path: Path,
) -> list[dict[str, Any]]:
    started = time.perf_counter()
    try:
        source_chunks = handbook_search.load_chunks(chunks_path)
    except handbook_search.HandbookDataError as exc:
        raise SemanticSearchDataError(
            "Handbook chunk data is unavailable or invalid."
        ) from exc

    try:
        with index_path.open(encoding="utf-8") as index_file:
            lines = index_file.readlines()
    except OSError as exc:
        raise SemanticSearchDataError(
            "Handbook semantic index is unavailable. Run "
            "scripts/build_handbook_embeddings.py."
        ) from exc

    if not lines:
        raise SemanticSearchDataError("Handbook semantic index is empty or invalid.")
    try:
        manifest = json.loads(lines[0])
    except json.JSONDecodeError as exc:
        raise SemanticSearchDataError(
            "Handbook semantic index has an invalid manifest."
        ) from exc
    if (
        not isinstance(manifest, dict)
        or manifest.get("record_type") != "manifest"
        or manifest.get("format_version") != 1
        or manifest.get("model_id") != MODEL_ID
        or manifest.get("model_revision") != MODEL_REVISION
        or not isinstance(manifest.get("embedding_dimension"), int)
        or manifest["embedding_dimension"] < 1
        or manifest.get("chunk_count") != len(source_chunks)
        or manifest.get("chunks_sha256") != _fingerprint_chunks(source_chunks)
        or len(lines) != len(source_chunks) + 1
    ):
        raise SemanticSearchDataError(
            "Handbook semantic index does not match the current chunks or model."
        )

    records = []
    dimensions = manifest["embedding_dimension"]
    for line_number, (line, source_chunk) in enumerate(
        zip(lines[1:], source_chunks), start=2
    ):
        try:
            record = json.loads(line)
        except json.JSONDecodeError as exc:
            raise SemanticSearchDataError(
                f"Invalid semantic-index JSON on line {line_number}."
            ) from exc
        if not isinstance(record, dict):
            raise SemanticSearchDataError(
                f"Invalid semantic-index record on line {line_number}."
            )
        vector = record.pop("embedding", None)
        if record != source_chunk:
            raise SemanticSearchDataError(
                f"Semantic-index source metadata differs on line {line_number}."
            )
        if (
            not isinstance(vector, list)
            or len(vector) != dimensions
            or any(
                isinstance(value, bool)
                or not isinstance(value, (int, float))
                or not math.isfinite(value)
                for value in vector
            )
        ):
            raise SemanticSearchDataError(
                f"Invalid semantic-index vector on line {line_number}."
            )
        records.append({**source_chunk, "embedding": vector})
    LOGGER.info(
        "semantic_index_loaded chunks=%d elapsed_seconds=%.3f",
        len(records),
        time.perf_counter() - started,
    )
    return records


def search_chunks_semantic(
    query: str,
    chunks: list[dict[str, Any]],
    query_embedding: list[float],
    limit: int = 5,
) -> list[dict[str, Any]]:
    if not query.strip():
        raise ValueError("Search query must not be empty")
    if not 1 <= limit <= MAX_RESULTS:
        raise ValueError(f"Limit must be between 1 and {MAX_RESULTS}")
    query_vector = np.asarray(query_embedding, dtype=np.float32)
    query_norm = np.linalg.norm(query_vector)
    if query_vector.ndim != 1 or query_norm == 0 or not np.isfinite(query_vector).all():
        raise ValueError("Query embedding must be a non-zero finite vector")

    results = []
    for chunk in chunks:
        vector = np.asarray(chunk["embedding"], dtype=np.float32)
        if vector.shape != query_vector.shape:
            raise SemanticSearchDataError(
                "Semantic index vector dimensions do not match the query model."
            )
        norm = np.linalg.norm(vector)
        if norm == 0 or not np.isfinite(vector).all():
            raise SemanticSearchDataError("Semantic index contains an invalid vector.")
        score = float(np.dot(vector, query_vector) / (norm * query_norm))
        results.append(
            {
                "chunk_id": chunk["chunk_id"],
                "text": chunk["text"],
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


def search_handbook_semantic(query: str, limit: int = 5) -> list[dict[str, Any]]:
    if not query.strip():
        raise ValueError("Search query must not be empty")
    if not 1 <= limit <= MAX_RESULTS:
        raise ValueError(f"Limit must be between 1 and {MAX_RESULTS}")
    chunks = load_embedding_index()
    query_embedding = encode_texts([query])[0]
    return search_chunks_semantic(query, chunks, query_embedding, limit)
