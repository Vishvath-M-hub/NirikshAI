import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Application,
    ApplicationStatus,
    Base,
    Document,
    DocumentUploadStatus,
    Institution,
)


@pytest.fixture
def session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as test_session:
        yield test_session
    engine.dispose()


def test_model_relationships_and_safe_defaults(session: Session) -> None:
    institution = Institution(name="Example Institute", institution_code="EX-01")
    application = Application(application_type="new_approval")
    document = Document(
        original_filename="application.pdf",
        content_type="application/pdf",
    )
    application.documents.append(document)
    institution.applications.append(application)
    session.add(institution)
    session.commit()

    assert application.institution is institution
    assert document.application is application
    assert institution.applications == [application]
    assert application.documents == [document]
    assert application.status is ApplicationStatus.DRAFT
    assert document.upload_status is DocumentUploadStatus.PENDING
    assert document.uploaded_at is None
    assert document.storage_key is None


def test_duplicate_institution_code_is_rejected(session: Session) -> None:
    session.add_all(
        [
            Institution(name="Institute One", institution_code="DUPLICATE"),
            Institution(name="Institute Two", institution_code="DUPLICATE"),
        ]
    )

    with pytest.raises(IntegrityError):
        session.commit()


def test_invalid_status_and_negative_file_size_are_rejected(
    session: Session,
) -> None:
    institution = Institution(name="Example Institute", institution_code="EX-02")
    session.add(institution)
    session.flush()

    session.add(
        Application(
            institution_id=institution.id,
            application_type="new_approval",
            status="unverified",
        )
    )
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()

    institution = Institution(name="Example Institute", institution_code="EX-03")
    session.add(institution)
    session.flush()
    application = Application(
        institution_id=institution.id,
        application_type="new_approval",
    )
    session.add(application)
    session.flush()
    session.add(
        Document(
            application_id=application.id,
            original_filename="application.pdf",
            content_type="application/pdf",
            file_size=-1,
        )
    )
    with pytest.raises(IntegrityError):
        session.flush()
