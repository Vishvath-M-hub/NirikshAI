from contextlib import asynccontextmanager
import logging
import os
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Application,
    Base,
    DemoUser,
    Document,
    DocumentUploadStatus,
    Institution,
    ReviewHistory,
)
from app.portal import (
    category_for_filename,
    current_user,
    require_application_access,
    router as portal_router,
)
from app.services import document_upload
from app.services import document_text_extraction
from app.services import document_regulation_matching
from app.services import document_rag_analysis
from app.services import handbook_search
from app.services import handbook_semantic_search
from app.services.handbook_search import (
    HandbookDataError,
    MAX_RESULTS,
    search_handbook,
)
import database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if database.engine is not None:
        async with database.engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(
    title="AICTE Application Verification & Compliance Platform",
    lifespan=lifespan,
)
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Auth-Token"],
)


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


app.include_router(portal_router)


@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Welcome to the AICTE verification backend."}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "healthy"}


@app.get("/handbook/search")
async def handbook_search(
    q: str = Query(min_length=1, max_length=300),
    limit: int = Query(default=5, ge=1, le=MAX_RESULTS),
) -> dict[str, object]:
    query = q.strip()
    if not query:
        raise HTTPException(
            status_code=422,
            detail="Search query must contain at least one keyword.",
        )
    try:
        results = search_handbook(query, limit)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except HandbookDataError:
        raise HTTPException(
            status_code=503,
            detail="Handbook search data is unavailable.",
        ) from None
    return {"query": query, "results": results}


@app.get("/handbook/semantic-search")
async def handbook_semantic_search_endpoint(
    q: str = Query(min_length=1, max_length=300),
    limit: int = Query(default=5, ge=1, le=handbook_semantic_search.MAX_RESULTS),
) -> dict[str, object]:
    query = q.strip()
    if not query:
        raise HTTPException(
            status_code=422,
            detail="Search query must not be empty.",
        )
    try:
        results = handbook_semantic_search.search_handbook_semantic(query, limit)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except handbook_semantic_search.SemanticSearchDataError:
        raise HTTPException(
            status_code=503,
            detail="Handbook semantic search is unavailable.",
        ) from None
    return {"query": query, "results": results}


@app.post("/applications/{application_id}/documents", status_code=201)
async def upload_application_document(
    application_id: int,
    file: UploadFile = File(...),
    category: str | None = Form(default=None),
    session: AsyncSession = Depends(database.get_db),
    user: DemoUser = Depends(current_user),
) -> dict[str, object]:
    try:
        application = await session.get(Application, application_id)
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Could not load application metadata.",
        ) from None
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    require_application_access(application, user)
    if user.role != "institution":
        raise HTTPException(
            status_code=403,
            detail="Only institution demo users can upload documents.",
        )

    try:
        contents = await document_upload.read_validated_pdf(file)
    except document_upload.UploadValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    finally:
        await file.close()

    try:
        storage_key = document_upload.store_pdf(contents)
    except document_upload.UploadStorageError:
        raise HTTPException(
            status_code=500,
            detail="Could not store the uploaded document.",
        ) from None

    document = Document(
        application_id=application_id,
        original_filename=file.filename,
        storage_key=storage_key,
        content_type=document_upload.PDF_CONTENT_TYPE,
        file_size=len(contents),
        category=category if category in {
            "affiliation_letter",
            "land_certificate",
            "faculty_statement",
            "laboratory_report",
            "fire_safety_noc",
            "financial_proof",
        } else category_for_filename(file.filename or ""),
        upload_status=DocumentUploadStatus.STORED,
        uploaded_at=datetime.now(timezone.utc),
    )
    try:
        session.add(document)
        await session.flush()
        application.cross_doc_report = None
        application.events = [
            {
                "date": document.uploaded_at.isoformat(),
                "label": f'Uploaded "{document.original_filename}"',
            },
            *(application.events or []),
        ]
        await session.commit()
    except SQLAlchemyError:
        try:
            await session.rollback()
        except SQLAlchemyError:
            logging.getLogger(__name__).exception(
                "Could not roll back document metadata after upload failure."
            )
        try:
            document_upload.remove_stored_pdf(storage_key)
        except OSError:
            logging.getLogger(__name__).exception(
                "Could not remove document after database failure."
            )
        raise HTTPException(
            status_code=503,
            detail="Could not save document metadata.",
        ) from None

    return {
        "id": document.id,
        "application_id": document.application_id,
        "original_filename": document.original_filename,
        "storage_key": document.storage_key,
        "content_type": document.content_type,
        "file_size": document.file_size,
        "category": document.category,
        "upload_status": document.upload_status.value,
        "uploaded_at": document.uploaded_at,
    }


@app.post(
    "/applications/{application_id}/documents/{document_id}/extract-text"
)
async def extract_application_document_text(
    application_id: int,
    document_id: int,
    session: AsyncSession = Depends(database.get_db),
    user: DemoUser = Depends(current_user),
) -> dict[str, object]:
    application = await session.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    require_application_access(application, user)
    try:
        pages = await document_text_extraction.extract_document_text(
            document_id,
            session,
            application_id=application_id,
        )
    except document_text_extraction.StoredDocumentNotFoundError:
        raise HTTPException(status_code=404, detail="Document not found.") from None
    except document_text_extraction.DocumentApplicationMismatchError:
        raise HTTPException(status_code=404, detail="Document not found.") from None
    except document_text_extraction.StoredFileNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="Stored document file was not found.",
        ) from None
    except document_text_extraction.NoExtractableTextError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except document_text_extraction.DocumentTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from None
    except (
        document_text_extraction.InvalidStoredPdfError,
        document_text_extraction.UnsafeStorageKeyError,
    ) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except document_text_extraction.DocumentTextExtractionError:
        raise HTTPException(
            status_code=500,
            detail="Could not access the stored document.",
        ) from None
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Could not load document metadata.",
        ) from None

    return {
        "document_id": document_id,
        "application_id": application_id,
        "pages": pages,
    }


@app.post(
    "/applications/{application_id}/documents/{document_id}/check-regulations"
)
async def check_document_regulations(
    application_id: int,
    document_id: int,
    session: AsyncSession = Depends(database.get_db),
    user: DemoUser = Depends(current_user),
) -> dict[str, object]:
    application = await session.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    require_application_access(application, user)
    try:
        pages = await document_text_extraction.extract_document_text(
            document_id,
            session,
            application_id=application_id,
        )
    except (
        document_text_extraction.StoredDocumentNotFoundError,
        document_text_extraction.DocumentApplicationMismatchError,
    ):
        raise HTTPException(status_code=404, detail="Document not found.") from None
    except document_text_extraction.StoredFileNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="Stored document file was not found.",
        ) from None
    except document_text_extraction.NoExtractableTextError:
        return {
            "document_id": document_id,
            "status": "no_extractable_text",
            "candidate_terms": [],
            "matches": [],
            "message": "The document contains no extractable text to compare.",
        }
    except document_text_extraction.DocumentTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from None
    except (
        document_text_extraction.InvalidStoredPdfError,
        document_text_extraction.UnsafeStorageKeyError,
    ) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except document_text_extraction.DocumentTextExtractionError:
        raise HTTPException(
            status_code=500,
            detail="Could not access the stored document.",
        ) from None
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Could not load document metadata.",
        ) from None

    try:
        return document_regulation_matching.find_potential_references(
            document_id, pages
        )
    except handbook_search.HandbookDataError:
        raise HTTPException(
            status_code=503,
            detail="Handbook search data is unavailable.",
        ) from None


@app.post(
    "/applications/{application_id}/documents/{document_id}/rag-review"
)
async def review_document_with_handbook(
    application_id: int,
    document_id: int,
    session: AsyncSession = Depends(database.get_db),
    user: DemoUser = Depends(current_user),
) -> dict[str, object]:
    application = await session.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    require_application_access(application, user)
    try:
        pages = await document_text_extraction.extract_document_text(
            document_id,
            session,
            application_id=application_id,
        )
    except (
        document_text_extraction.StoredDocumentNotFoundError,
        document_text_extraction.DocumentApplicationMismatchError,
    ):
        raise HTTPException(status_code=404, detail="Document not found.") from None
    except document_text_extraction.StoredFileNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="Stored document file was not found.",
        ) from None
    except document_text_extraction.NoExtractableTextError:
        return document_rag_analysis.empty_text_report(document_id)
    except document_text_extraction.DocumentTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from None
    except (
        document_text_extraction.InvalidStoredPdfError,
        document_text_extraction.UnsafeStorageKeyError,
    ) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except document_text_extraction.DocumentTextExtractionError:
        raise HTTPException(
            status_code=500,
            detail="Could not access the stored document.",
        ) from None
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Could not load document metadata.",
        ) from None

    try:
        report = await document_rag_analysis.analyze_document(document_id, pages)
        document = await session.get(Document, document_id)
        if document is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        document.review_report = report
        institution = await session.get(Institution, application.institution_id)
        if institution is None:
            raise HTTPException(status_code=404, detail="Institution not found.")
        summary = {
            "totalFindings": len(report.get("findings", [])),
            "needsReview": sum(
                finding.get("status") == "potentially_relevant"
                for finding in report.get("findings", [])
            ),
            "insufficientEvidence": sum(
                finding.get("status") == "insufficient_evidence"
                for finding in report.get("findings", [])
            ),
        }
        session.add(
            ReviewHistory(
                user_id=user.id,
                application_id=application_id,
                document_id=document_id,
                institution_name=institution.name,
                document_name=document.original_filename,
                outcome="Completed",
                verdict_label="Preliminary review",
                findings_counts=summary,
            )
        )
        await session.commit()
        return report
    except document_rag_analysis.HandbookRetrievalBusyError:
        raise HTTPException(
            status_code=503,
            detail="Handbook retrieval is already running. Retry shortly.",
        ) from None
    except document_rag_analysis.HandbookRetrievalTimeoutError:
        raise HTTPException(
            status_code=503,
            detail=(
                "Handbook semantic retrieval timed out. Retry the review later."
            ),
        ) from None
    except handbook_semantic_search.SemanticSearchDataError:
        raise HTTPException(
            status_code=503,
            detail="Handbook semantic search is unavailable.",
        ) from None
    except document_rag_analysis.OpenRouterConfigurationError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from None
    except document_rag_analysis.OpenRouterAPIError as exc:
        raise HTTPException(
            status_code=exc.public_status_code,
            detail=exc.public_message,
        ) from None
    except document_rag_analysis.OpenRouterTimeoutError:
        raise HTTPException(
            status_code=504,
            detail=(
                "OpenRouter analysis timed out after "
                f"{document_rag_analysis.OPENROUTER_TIMEOUT_SECONDS} seconds."
            ),
        ) from None
    except document_rag_analysis.InvalidLLMResponseError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc),
        ) from None
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


@app.get("/db-health")
async def db_health() -> dict[str, str]:
    if database.engine is None:
        raise HTTPException(
            status_code=503,
            detail="Database connection unavailable.",
        )

    try:
        async with database.engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Database connection unavailable.",
        ) from None

    return {"status": "healthy", "database": "connected"}
