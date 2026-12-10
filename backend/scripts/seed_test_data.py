import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import database
from app.models import Application, ApplicationStatus, Institution
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError


TEST_INSTITUTION_NAME = "SIH26261 Test Institution - Document Upload"
TEST_INSTITUTION_CODE = "SIH26261-TEST-DOC-UPLOAD"
TEST_APPLICATION_TYPE = "seed_test_document_upload"


async def seed_test_data() -> tuple[int, int]:
    if database.engine is None or database.async_session_factory is None:
        raise RuntimeError("DATABASE_URL is not configured.")
    if database.engine.url.get_backend_name() != "postgresql":
        raise RuntimeError("Test data seeding requires a PostgreSQL database.")

    async with database.async_session_factory() as session:
        async with session.begin():
            institution = await session.scalar(
                select(Institution).where(
                    Institution.institution_code == TEST_INSTITUTION_CODE
                )
            )
            if institution is None:
                institution = Institution(
                    name=TEST_INSTITUTION_NAME,
                    institution_code=TEST_INSTITUTION_CODE,
                )
                session.add(institution)
                await session.flush()

            application = await session.scalar(
                select(Application).where(
                    Application.institution_id == institution.id,
                    Application.application_type == TEST_APPLICATION_TYPE,
                )
            )
            if application is None:
                application = Application(
                    institution_id=institution.id,
                    application_type=TEST_APPLICATION_TYPE,
                    status=ApplicationStatus.DRAFT,
                )
                session.add(application)
                await session.flush()

            ids = (institution.id, application.id)

    return ids


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Insert or reuse SIH26261 document-upload test records."
    )
    parser.add_argument(
        "--confirm",
        action="store_true",
        help="Confirm writing the test institution and application to PostgreSQL.",
    )
    args = parser.parse_args()
    if not args.confirm:
        parser.error("No records written. Pass --confirm to continue.")

    try:
        institution_id, application_id = asyncio.run(seed_test_data())
    except (RuntimeError, SQLAlchemyError) as exc:
        print(
            f"Could not seed test data ({type(exc).__name__}).",
            file=sys.stderr,
        )
        return 1

    print(f"Institution ID: {institution_id}")
    print(f"Application ID: {application_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
