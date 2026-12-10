# OpenRouter handbook RAG review

The preliminary review endpoint uses the OpenRouter chat completions API and
the local handbook semantic index. The endpoint is:

```text
POST /applications/{application_id}/documents/{document_id}/rag-review
```

`OPENROUTER_API_KEY` is loaded from the backend's existing dotenv configuration
or from the process environment. `OPENROUTER_MODEL` defaults to
`nvidia/nemotron-3.5-super-vl:free`. A process-level environment variable takes
precedence over the `.env` value. For example, in PowerShell before starting
the backend:

```powershell
$env:OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free"
.\.venv\Scripts\python.exe -m uvicorn main:app --reload
```

Do not put real keys in source control. `.env` is ignored by Git; `.env.example`
contains only placeholders and defaults.

The review retrieves up to three relevant handbook passages, limits document
and passage evidence and the serialized prompt, and requests at most 4096 output
tokens in JSON-object mode. Local handbook retrieval is bounded to 12 seconds.
OpenRouter calls use a 45-second per-attempt timeout, at most three attempts,
and a 60-second total provider deadline. Only transient rate-limit, server, and
network failures are retried; invalid requests and configuration errors are not.
The application validates JSON with the existing strict Pydantic response model
and verifies document quotes and handbook source references after generation.

For provider errors, backend diagnostics include OpenRouter's HTTP status, a
safe reason category, and attempt count. Raw provider messages and payloads,
API keys, prompts, and document text are not logged or returned.
Generation diagnostics record only the finish reason and numeric token-usage
counts, which helps distinguish the requested output budget from provider-side
truncation.

The validated handbook index and ONNX session are loaded lazily and cached per
backend process. Candidate matching tokenizes each handbook chunk once per
request. Retrieval runs on one bounded worker; if an operation exceeds its
deadline, another retrieval is not queued until that worker finishes.

Document citations must quote exact text from a supplied document page.
Handbook citations must match a retrieved chunk ID and source page. A response
that fails JSON/Pydantic, evidence, or source validation is rejected; the service
does not manufacture findings. Unsupported claims are not treated as proven
violations or fraud. Results are preliminary review assistance only and require
human review.

Uploads are limited to 10 MiB and 300 PDF pages. Stored PDFs with more than
300 pages or more than one million extractable text characters are rejected.
OCR is not implemented. The API has no authentication or malware scanning.
Health endpoints do not depend on OpenRouter, and automated tests use mocked
provider calls only.
