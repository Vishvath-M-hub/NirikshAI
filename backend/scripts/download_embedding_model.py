"""Download the pinned local MiniLM ONNX model and tokenizer files."""

import argparse
import hashlib
import shutil
import sys
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


MODEL_ID = "onnx-community/all-MiniLM-L6-v2-ONNX"
MODEL_REVISION = "aff7a1dc4e8a1ea593e6ea21e95c22ef0a25966f"
MODEL_URL = f"https://huggingface.co/{MODEL_ID}/resolve/{MODEL_REVISION}"
DEFAULT_OUTPUT_DIR = (
    Path(__file__).resolve().parents[1]
    / "data"
    / "models"
    / "all-MiniLM-L6-v2-ONNX"
)
FILES = {
    "onnx/model_q4.onnx": (
        "model_q4.onnx",
        "e4dcb918111189b7686147e309379832fce83d4ecbf17c395961749b5788c786",
    ),
    "onnx/model_q4.onnx_data": (
        "model_q4.onnx_data",
        "56fb7a55115e900196115a74e399beb45c2f41ae00b99525d46fb52935c4ee2a",
    ),
    "vocab.txt": ("vocab.txt", None),
    "tokenizer_config.json": ("tokenizer_config.json", None),
}


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as input_file:
        for block in iter(lambda: input_file.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _download_file(relative_path: str, destination: Path, expected_hash: str | None) -> None:
    if destination.is_file() and (
        expected_hash is None or _sha256(destination) == expected_hash
    ):
        return

    temporary_path = destination.with_name(destination.name + ".download")
    try:
        with urlopen(f"{MODEL_URL}/{relative_path}", timeout=60) as response:
            with temporary_path.open("wb") as output_file:
                shutil.copyfileobj(response, output_file)
        if expected_hash is not None and _sha256(temporary_path) != expected_hash:
            raise ValueError(f"SHA-256 verification failed for {relative_path}")
        temporary_path.replace(destination)
    except (OSError, URLError, ValueError):
        if temporary_path.exists():
            temporary_path.unlink()
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Directory for the local model files.",
    )
    args = parser.parse_args()

    try:
        args.output_dir.mkdir(parents=True, exist_ok=True)
        for relative_path, (filename, expected_hash) in FILES.items():
            _download_file(
                relative_path,
                args.output_dir / filename,
                expected_hash,
            )
    except (OSError, URLError, ValueError) as exc:
        print(f"Could not download or verify embedding model: {exc}", file=sys.stderr)
        return 1

    total_size = sum(
        (args.output_dir / filename).stat().st_size
        for filename, _ in FILES.values()
    )
    print(f"Model: {MODEL_ID} ({MODEL_REVISION})")
    print(f"Files: {len(FILES)}")
    print(f"Total size: {total_size / (1024 * 1024):.1f} MiB")
    print(f"Location: {args.output_dir}")
    print("Validation: model graph and weight SHA-256 checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
