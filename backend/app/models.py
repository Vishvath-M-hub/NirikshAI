from datetime import datetime
from enum import Enum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SqlEnum,
    ForeignKey,
    Integer,
    JSON,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class ApplicationStatus(str, Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    UNDER_REVIEW = "under_review"
    ISSUES_FOUND = "issues_found"
    READY_FOR_SUBMISSION = "ready_for_submission"
    CORRECTIONS_REQUESTED = "corrections_requested"
    WITH_PROCESSING_OFFICIAL = "with_processing_official"
    RETURNED_TO_AICTE = "returned_to_aicte"
    APPROVED = "approved"
    REJECTED = "rejected"


class DocumentUploadStatus(str, Enum):
    PENDING = "pending"
    STORED = "stored"
    FAILED = "failed"


class Institution(Base):
    __tablename__ = "institutions"
    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_institutions_name"),
        CheckConstraint(
            "length(trim(institution_code)) > 0",
            name="ck_institutions_code",
        ),
        UniqueConstraint("institution_code", name="uq_institutions_code"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    institution_code: Mapped[str] = mapped_column(String(50), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    applications: Mapped[list["Application"]] = relationship(
        back_populates="institution",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (
        CheckConstraint(
            "length(trim(application_type)) > 0",
            name="ck_applications_type",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    application_type: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[ApplicationStatus] = mapped_column(
        SqlEnum(
            ApplicationStatus,
            native_enum=False,
            create_constraint=True,
            values_callable=lambda statuses: [status.value for status in statuses],
            length=30,
            name="application_status",
        ),
        nullable=False,
        default=ApplicationStatus.DRAFT,
        server_default=text("'draft'"),
    )
    details: Mapped[dict[str, object]] = mapped_column(
        JSON, nullable=False, default=dict
    )
    workflow_data: Mapped[dict[str, object]] = mapped_column(
        JSON, nullable=False, default=dict
    )
    events: Mapped[list[dict[str, object]]] = mapped_column(
        JSON, nullable=False, default=list
    )
    cross_doc_report: Mapped[dict[str, object] | None] = mapped_column(
        JSON, nullable=True
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    institution: Mapped[Institution] = relationship(back_populates="applications")
    documents: Mapped[list["Document"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint(
            "length(trim(original_filename)) > 0",
            name="ck_documents_original_filename",
        ),
        CheckConstraint(
            "file_size >= 0",
            name="ck_documents_file_size",
        ),
        CheckConstraint(
            "length(trim(content_type)) > 0",
            name="ck_documents_content_type",
        ),
        CheckConstraint(
            "storage_key IS NULL OR length(trim(storage_key)) > 0",
            name="ck_documents_storage_key",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    content_type: Mapped[str] = mapped_column(String(255), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    category: Mapped[str] = mapped_column(
        String(80), nullable=False, default="supporting_document"
    )
    review_report: Mapped[dict[str, object] | None] = mapped_column(
        JSON, nullable=True
    )
    upload_status: Mapped[DocumentUploadStatus] = mapped_column(
        SqlEnum(
            DocumentUploadStatus,
            native_enum=False,
            create_constraint=True,
            values_callable=lambda statuses: [status.value for status in statuses],
            length=20,
            name="document_upload_status",
        ),
        nullable=False,
        default=DocumentUploadStatus.PENDING,
        server_default=text("'pending'"),
    )
    uploaded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    application: Mapped[Application] = relationship(back_populates="documents")


class DemoUser(Base):
    __tablename__ = "demo_users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('institution', 'aicte_official', 'processing_official')",
            name="ck_demo_users_role",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(40), nullable=False)
    institution_id: Mapped[int | None] = mapped_column(
        ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True
    )


class DemoSession(Base):
    __tablename__ = "demo_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("demo_users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ReviewHistory(Base):
    __tablename__ = "review_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("demo_users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    document_id: Mapped[int] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    document_name: Mapped[str] = mapped_column(String(255), nullable=False)
    institution_name: Mapped[str] = mapped_column(String(255), nullable=False)
    outcome: Mapped[str] = mapped_column(String(80), nullable=False)
    verdict_label: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    findings_counts: Mapped[dict[str, object] | None] = mapped_column(
        JSON, nullable=True
    )
    run_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
