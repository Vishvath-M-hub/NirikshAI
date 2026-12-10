import argparse
import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import database
from app.models import Base
from sqlalchemy.exc import SQLAlchemyError


async def initialize_database() -> None:
    if database.engine is None:
        raise RuntimeError("DATABASE_URL is not configured.")

    async with database.engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create missing application workflow tables."
    )
    parser.add_argument(
        "--confirm-create-tables",
        action="store_true",
        help="Explicitly authorize creating missing tables in the configured database.",
    )
    parser.add_argument(
        "--allow-production",
        action="store_true",
        help="Allow this explicitly confirmed create-only setup in production.",
    )
    args = parser.parse_args()

    if not args.confirm_create_tables:
        parser.error(
            "No schema changes made. Pass --confirm-create-tables to continue."
        )
    if (
        os.getenv("APP_ENV", "").casefold() in {"prod", "production"}
        and not args.allow_production
    ):
        print(
            "Refusing automatic schema creation when APP_ENV is production; "
            "use a reviewed production migration.",
            file=sys.stderr,
        )
        return 1

    try:
        asyncio.run(initialize_database())
    except (RuntimeError, SQLAlchemyError) as exc:
        print(
            f"Database initialization failed ({type(exc).__name__}).",
            file=sys.stderr,
        )
        return 1

    print("Missing workflow tables created; existing tables were left unchanged.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
