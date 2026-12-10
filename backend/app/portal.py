import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

import database
from app.models import (
    Application,
    ApplicationStatus,
    DemoSession,
    DemoUser,
    Document,
    DocumentUploadStatus,
    Institution,
    ReviewHistory,
)

router = APIRouter()

REQUIRED_DOCUMENTS = (
    (
        "affiliation_letter",
        "University / Board Affiliation Letter",
        "Affiliation Letter",
        "APH Ch. 2, Sec. 2.4",
    ),
    (
        "land_certificate",
        "Land & Building Certificate",
        "Land Certificate",
        "APH Ch. 3, Sec. 3.1",
    ),
    (
        "faculty_statement",
        "Faculty Roster & Qualification Statement",
        "Faculty Details",
        "APH Ch. 4, Sec. 4.2",
    ),
    (
        "laboratory_report",
        "Laboratory Infrastructure Report",
        "Lab Infrastructure",
        "APH Ch. 3, Sec. 3.3",
    ),
    (
        "fire_safety_noc",
        "Fire & Building Safety NOC",
        "Fire Safety NOC",
        "APH Ch. 3, Sec. 3.5",
    ),
    (
        "financial_proof",
        "Endowment & Financial Solvency Proof",
        "Financial Proof",
        "APH Ch. 2, Sec. 2.8",
    ),
)


def _hash_password(password: str, salt: bytes | None = None) -> str:
    if salt is None:
        salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return f"{salt.hex()}:{digest.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, digest_hex = stored_hash.split(":", 1)
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), 310_000
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def _token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def current_user(
    token: str | None = Header(default=None, alias="X-Auth-Token"),
    session: AsyncSession = Depends(database.get_db),
) -> DemoUser:
    if not token:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    token_row = await session.scalar(
        select(DemoSession).where(
            DemoSession.token_hash == _token_digest(token),
            DemoSession.expires_at > datetime.now(timezone.utc),
        )
    )
    if token_row is None:
        raise HTTPException(status_code=401, detail="Your session has expired. Sign in again.")
    user = await session.get(DemoUser, token_row.user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="Your session is no longer valid.")
    return user


def _require_role(user: DemoUser, *roles: str) -> None:
    if user.role not in roles:
        raise HTTPException(status_code=403, detail="You are not allowed to perform this action.")


def require_application_access(application: Application, user: DemoUser) -> None:
    if user.role == "institution" and application.institution_id != user.institution_id:
        raise HTTPException(status_code=404, detail="Application not found.")


async def _load_application(
    session: AsyncSession, application_id: int
) -> Application:
    application = await session.scalar(
        select(Application)
        .options(
            selectinload(Application.institution),
            selectinload(Application.documents),
        )
        .where(Application.id == application_id)
    )
    if application is None:
        raise HTTPException(status_code=404, detail="Application not found.")
    return application


def _serialize_document(document: Document) -> dict[str, Any]:
    review_label = (
        "Preliminary review complete"
        if document.review_report is not None
        else "Pending review"
    )
    return {
        "id": document.id,
        "application_id": document.application_id,
        "document_id": document.id,
        "name": document.original_filename,
        "original_filename": document.original_filename,
        "category": document.category,
        "content_type": document.content_type,
        "file_size": document.file_size,
        "sizeKb": max(1, round(document.file_size / 1024)),
        "upload_status": document.upload_status.value,
        "status": document.upload_status.value,
        "uploaded_at": document.uploaded_at.isoformat() if document.uploaded_at else None,
        "uploadedOn": document.uploaded_at.date().isoformat() if document.uploaded_at else None,
        "aiReport": document.review_report,
        "aiVerdict": None,
        "aiVerdictLabel": review_label,
    }


def _serialize_application(application: Application) -> dict[str, Any]:
    details = application.details or {}
    workflow = application.workflow_data or {}
    institution_name = (
        details.get("institutionName")
        or details.get("institution_name")
        or application.institution.name
    )
    institution_code = (
        details.get("institutionCode")
        or details.get("institution_code")
        or application.institution.institution_code
    )
    submitted_at = application.submitted_at
    return {
        **details,
        **workflow,
        "id": application.id,
        "institution": institution_name,
        "institution_name": institution_name,
        "institutionName": institution_name,
        "institution_code": institution_code,
        "institutionCode": institution_code,
        "application_type": application.application_type,
        "applicationType": application.application_type,
        "status": application.status.value,
        "created_at": application.created_at.isoformat(),
        "submitted_at": submitted_at.isoformat() if submitted_at else None,
        "submittedAt": submitted_at.date().isoformat() if submitted_at else None,
        "events": application.events or [],
        "documents": [_serialize_document(document) for document in application.documents],
        "documentCount": len(application.documents),
        "crossDocReport": application.cross_doc_report,
    }


def category_for_filename(filename: str) -> str:
    value = filename.lower().replace("-", " ").replace("_", " ")
    category_terms = (
        ("affiliation_letter", ("affiliation", "university", "registrar")),
        ("land_certificate", ("land", "building", "survey", "acres")),
        ("faculty_statement", ("faculty", "roster", "cadre", "phd")),
        ("laboratory_report", ("laboratory", "lab", "equipment")),
        ("fire_safety_noc", ("fire", "safety noc")),
        ("financial_proof", ("endowment", "financial", "solvency", "deposit")),
    )
    for category, terms in category_terms:
        if any(term in value for term in terms):
            return category
    return "supporting_document"


@router.post("/auth/register-demo-users")
async def register_demo_users(
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, str]:
    if os.getenv("ENABLE_DEMO_USERS", "false").casefold() != "true":
        raise HTTPException(status_code=404, detail="Demo account seeding is disabled.")

    institution = await session.scalar(
        select(Institution).where(
            Institution.institution_code == "1-234567189"
        )
    )
    if institution is None:
        institution = Institution(
            name="Silver Fern Institute of Technology",
            institution_code="1-234567189",
        )
        session.add(institution)
        await session.flush()

    accounts = (
        ("institution1", "inst@2026", "institution", institution.id),
        ("official1", "aicte@2026", "aicte_official", None),
        ("processor1", "proc@2026", "processing_official", None),
    )
    for username, password, role, institution_id in accounts:
        user = await session.scalar(
            select(DemoUser).where(DemoUser.username == username)
        )
        if user is None:
            session.add(
                DemoUser(
                    username=username,
                    password_hash=_hash_password(password),
                    role=role,
                    institution_id=institution_id,
                )
            )
    await session.commit()
    return {"message": "Demo users are ready to sign in."}


@router.post("/auth/login")
async def login(
    payload: dict[str, Any],
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    username = payload.get("username")
    password = payload.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        raise HTTPException(status_code=422, detail="Username and password are required.")

    user = await session.scalar(
        select(DemoUser).where(DemoUser.username == username.strip())
    )
    if user is None or not _verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    token = secrets.token_urlsafe(32)
    session.add(
        DemoSession(
            token_hash=_token_digest(token),
            user_id=user.id,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=12),
        )
    )
    await session.commit()
    return {
        "token": token,
        "role": user.role,
        "username": user.username,
        "user_id": user.id,
        "institution_id": user.institution_id,
    }


@router.get("/applications")
async def list_applications(
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> list[dict[str, Any]]:
    query = (
        select(Application)
        .options(
            selectinload(Application.institution),
            selectinload(Application.documents),
        )
        .order_by(Application.created_at.desc())
    )
    if user.role == "institution":
        query = query.where(Application.institution_id == user.institution_id)
    applications = (await session.scalars(query)).all()
    return [_serialize_application(application) for application in applications]


@router.post("/applications", status_code=201)
async def create_application(
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    _require_role(user, "institution")
    institution = await session.get(Institution, user.institution_id)
    if institution is None:
        raise HTTPException(status_code=409, detail="The demo institution is not configured.")

    application_type = str(payload.get("application_type") or "New Institution").strip()
    if not application_type:
        raise HTTPException(status_code=422, detail="Application type is required.")
    details = {
        key: value
        for key, value in payload.items()
        if key not in {"application_type", "status"}
    }
    details["institutionName"] = str(
        payload.get("institution_name") or institution.name
    ).strip()
    details["institutionCode"] = str(
        payload.get("institution_code") or institution.institution_code
    ).strip()
    now = datetime.now(timezone.utc)
    application = Application(
        institution_id=institution.id,
        application_type=application_type,
        status=ApplicationStatus.DRAFT,
        details=details,
        workflow_data={},
        events=[{"date": now.isoformat(), "label": "Application created by Institution"}],
    )
    session.add(application)
    await session.commit()
    return _serialize_application(await _load_application(session, application.id))


@router.get("/applications/{application_id}")
async def get_application(
    application_id: int,
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    return _serialize_application(application)


@router.post("/applications/{application_id}/cross-document-verification")
async def verify_application_documents(
    application_id: int,
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    uploaded_by_category: dict[str, Document] = {}
    for document in application.documents:
        uploaded_by_category.setdefault(document.category, document)

    checklist = []
    missing = []
    for category, label, short_label, handbook_reference in REQUIRED_DOCUMENTS:
        document = uploaded_by_category.get(category)
        status = "uploaded" if document else "missing"
        if document is None:
            missing.append(label)
        checklist.append(
            {
                "key": category,
                "label": label,
                "shortLabel": short_label,
                "handbookRef": handbook_reference,
                "status": status,
                "documentName": document.original_filename if document else None,
                "verdictLabel": "Uploaded - human review required" if document else "Missing Document",
            }
        )

    ready = not missing
    checked_at = datetime.now(timezone.utc).isoformat()
    report = {
        "application_id": application.id,
        "status": "complete_for_submission" if ready else "missing_documents",
        "ready_for_aicte": ready,
        "gate_status": "ready_for_submission" if ready else "blocked_missing_documents",
        "documents_analyzed": [
            {
                "id": document.id,
                "name": document.original_filename,
                "category": document.category,
                "reviewed": document.review_report is not None,
            }
            for document in application.documents
        ],
        "required_checklist": checklist,
        "missing_documents": missing,
        "missing_fields": [],
        "fraud_alerts": [],
        "discrepancies": [],
        "mismatches": [],
        "final_summary": (
            "All required document categories are present. This is a completeness check only; "
            "AI findings are preliminary and officials must review the documents."
            if ready
            else f"Upload the missing required documents before submission: {', '.join(missing)}."
        ),
        "checked_at": checked_at,
        "disclaimer": "Completeness check only. AI review findings are preliminary and require human review.",
    }
    application.cross_doc_report = report
    if application.status in {
        ApplicationStatus.DRAFT,
        ApplicationStatus.ISSUES_FOUND,
        ApplicationStatus.READY_FOR_SUBMISSION,
    }:
        application.status = (
            ApplicationStatus.READY_FOR_SUBMISSION
            if ready
            else ApplicationStatus.ISSUES_FOUND
        )
    application.events = [
        {
            "date": checked_at,
            "label": "Required document completeness check completed",
        },
        *(application.events or []),
    ]
    await session.commit()
    return report


@router.delete("/applications/{application_id}/documents/{document_id}", status_code=204)
async def delete_application_document(
    application_id: int,
    document_id: int,
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> None:
    _require_role(user, "institution")
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    document = await session.scalar(
        select(Document).where(
            Document.id == document_id,
            Document.application_id == application_id,
        )
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    now = datetime.now(timezone.utc).isoformat()
    application.events = [
        {"date": now, "label": f'Removed document "{document.original_filename}"'},
        *(application.events or []),
    ]
    application.cross_doc_report = None
    await session.delete(document)
    await session.commit()
    if document.storage_key:
        from app.services.document_upload import remove_stored_pdf

        remove_stored_pdf(document.storage_key)


@router.patch("/applications/{application_id}/submit")
async def submit_application(
    application_id: int,
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    _require_role(user, "institution")
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    report = application.cross_doc_report or {}
    if report.get("ready_for_aicte") is not True:
        raise HTTPException(status_code=409, detail="Complete the required document checklist before submission.")
    now = datetime.now(timezone.utc)
    application.status = ApplicationStatus.SUBMITTED
    application.submitted_at = now
    application.events = [
        {"date": now.isoformat(), "label": "Submitted to AICTE Officials for human review"},
        *(application.events or []),
    ]
    await session.commit()
    return _serialize_application(await _load_application(session, application.id))


async def _update_workflow(
    application_id: int,
    user: DemoUser,
    session: AsyncSession,
    *,
    allowed_roles: tuple[str, ...],
    status: ApplicationStatus,
    label: str,
    updates: dict[str, Any],
) -> dict[str, Any]:
    _require_role(user, *allowed_roles)
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    now = datetime.now(timezone.utc).isoformat()
    application.status = status
    application.workflow_data = {**(application.workflow_data or {}), **updates}
    application.events = [{"date": now, "label": label}, *(application.events or [])]
    await session.commit()
    return _serialize_application(await _load_application(session, application_id))


@router.patch("/applications/{application_id}/forward-processing")
async def forward_application(
    application_id: int,
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    cell = str(payload.get("processing_cell") or "").strip()
    if not cell:
        raise HTTPException(status_code=422, detail="Processing cell is required.")
    note = str(payload.get("notes") or "")
    return await _update_workflow(
        application_id,
        user,
        session,
        allowed_roles=("aicte_official",),
        status=ApplicationStatus.WITH_PROCESSING_OFFICIAL,
        label=f"Forwarded to {cell}",
        updates={
            "processingCell": cell,
            "processingOfficer": payload.get("processing_officer") or "processor1",
            "aicteForwardingNotes": note,
            "forwardedAt": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.patch("/applications/{application_id}/return-aicte")
async def return_application_to_aicte(
    application_id: int,
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    return await _update_workflow(
        application_id,
        user,
        session,
        allowed_roles=("processing_official",),
        status=ApplicationStatus.RETURNED_TO_AICTE,
        label="Processing Official completed verification and returned the application to AICTE",
        updates={
            "processingRecommendation": payload.get("recommendation"),
            "processingNotes": payload.get("notes"),
            "returnedAt": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.patch("/applications/{application_id}/approve")
async def approve_application(
    application_id: int,
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    return await _update_workflow(
        application_id,
        user,
        session,
        allowed_roles=("aicte_official",),
        status=ApplicationStatus.APPROVED,
        label="Final Decision: Approved by AICTE Official",
        updates={"approvalNotes": payload.get("reason", "")},
    )


@router.patch("/applications/{application_id}/reject")
async def reject_application(
    application_id: int,
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    reason = str(payload.get("reason") or "").strip()
    if not reason:
        raise HTTPException(status_code=422, detail="A rejection reason is required.")
    return await _update_workflow(
        application_id,
        user,
        session,
        allowed_roles=("aicte_official",),
        status=ApplicationStatus.REJECTED,
        label="Final Decision: Rejected by AICTE Official",
        updates={"rejection_reason": reason},
    )


@router.patch("/applications/{application_id}/request-corrections")
async def request_application_corrections(
    application_id: int,
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    notes = str(payload.get("notes") or "").strip()
    if not notes:
        raise HTTPException(status_code=422, detail="Correction notes are required.")
    return await _update_workflow(
        application_id,
        user,
        session,
        allowed_roles=("aicte_official",),
        status=ApplicationStatus.CORRECTIONS_REQUESTED,
        label="AICTE Official requested corrections from Institution",
        updates={"correction_notes": notes},
    )


@router.get("/review-history")
async def get_review_history(
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> list[dict[str, Any]]:
    rows = await session.scalars(
        select(ReviewHistory)
        .where(ReviewHistory.user_id == user.id)
        .order_by(ReviewHistory.run_time.desc())
        .limit(100)
    )
    return [
        {
            "id": f"run-{row.id}",
            "runTime": row.run_time.isoformat(),
            "applicationId": str(row.application_id),
            "documentId": str(row.document_id),
            "institutionName": row.institution_name,
            "documentName": row.document_name,
            "outcome": row.outcome,
            "verdictLabel": row.verdict_label,
            "findingsCounts": row.findings_counts,
        }
        for row in rows
    ]


@router.post("/review-history", status_code=201)
async def create_review_history(
    payload: dict[str, Any],
    user: DemoUser = Depends(current_user),
    session: AsyncSession = Depends(database.get_db),
) -> dict[str, Any]:
    try:
        application_id = int(payload["applicationId"])
        document_id = int(payload["documentId"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=422, detail="Application and document IDs are required.") from None
    application = await _load_application(session, application_id)
    require_application_access(application, user)
    document = next(
        (item for item in application.documents if item.id == document_id), None
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    entry = ReviewHistory(
        user_id=user.id,
        application_id=application_id,
        document_id=document_id,
        institution_name=application.institution.name,
        document_name=str(payload.get("documentName") or document.original_filename),
        outcome=str(payload.get("outcome") or "Completed"),
        verdict_label=str(payload.get("verdictLabel") or ""),
        findings_counts=payload.get("findingsCounts"),
    )
    session.add(entry)
    await session.commit()
    return {"id": f"run-{entry.id}", "runTime": entry.run_time.isoformat()}
