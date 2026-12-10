# NirikshAI demo backend

This FastAPI service connects the portal to PostgreSQL, stores uploaded PDFs,
and runs preliminary handbook-grounded document reviews. It is intended for
the public demo with synthetic/sample data, not for real institutional records.
The demo accounts are shared and are not suitable for protecting private data.

## Local setup

From the repository root, create a Python environment, install the backend
requirements, and fetch the pinned ONNX model:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python scripts/download_embedding_model.py
Copy-Item .env.example .env
```

Set `DATABASE_URL` in `backend/.env` to a PostgreSQL connection string and set
`OPENROUTER_API_KEY` to a private API key. Do not commit `.env` or paste the key
into chat. Then start the API from the `backend` directory:

```powershell
python -m uvicorn main:app --reload
```

The app creates missing database tables at startup. The login page's **Verify
Demo Users Ready** button seeds the shared demo accounts when
`ENABLE_DEMO_USERS=true`. The frontend runs in mock mode unless
`VITE_USE_MOCK=false`; point `VITE_API_BASE_URL` to this API to use it locally.

## Render deployment

The repository's `render.yaml` defines the static preview, API service, and a
demo PostgreSQL database. The API service asks for `OPENROUTER_API_KEY` during
setup; configure it in Render's environment settings. The frontend is built
with mock mode disabled and points at `https://nirikshai-backend.onrender.com`.
If Render assigns a different service hostname, update that URL in
`render.yaml` and `.github/workflows/deploy-pages.yml`.

The free demo service has ephemeral file storage: uploaded PDFs can disappear
when the API restarts. The backend only marks an application ready for
submission when the six required document categories are present; this is a
completeness check, not an AI compliance decision. All AI findings are
preliminary and require human review.
