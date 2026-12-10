# Local handbook semantic search

Semantic retrieval uses the CPU-only, quantized
[`all-MiniLM-L6-v2-ONNX`](https://huggingface.co/onnx-community/all-MiniLM-L6-v2-ONNX)
model. It runs locally through the project's existing `onnxruntime` and `numpy`
dependencies. No API key, external inference service, or extra Python package is
required. The model is Apache-2.0 licensed.

From the project root, download the pinned model once and build the chunk index:

```powershell
.\.venv\Scripts\python.exe scripts\download_embedding_model.py
.\.venv\Scripts\python.exe scripts\build_handbook_embeddings.py
```

The first command downloads approximately 52 MiB of model weights plus a small
tokenizer. The download script verifies the pinned model graph and weight
SHA-256 hashes. Model files are kept under `data\models\` and are not intended
for source control. The second command embeds each source chunk and writes
`data\reference\handbook_embeddings.jsonl`. The index stores each vector with
its original chunk ID, text, source page, section title, and chunk index; its
manifest records the model revision and source-chunk fingerprint. The vector
payload itself is approximately 1 MiB at 384 float32 values per chunk; the
JSONL file is larger because it also retains source text and serialized values.

Start the API as usual, then query the separate semantic route:

```text
GET /handbook/semantic-search?q=institution%20approval&limit=5
```

The first semantic query loads the local model into memory. Existing
`/handbook/search` keyword behavior is unchanged. Similarity scores rank
candidate references only; they are not citations, compliance findings, or
proof that a requirement has been met.
