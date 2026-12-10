import os
from collections.abc import AsyncIterator

from dotenv import load_dotenv
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

load_dotenv()

database_url = os.getenv("DATABASE_URL")
if database_url and database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql+asyncpg://", 1)
elif database_url and database_url.startswith("postgresql://"):
    database_url = database_url.replace(
        "postgresql://", "postgresql+asyncpg://", 1
    )

engine: AsyncEngine | None = (
    create_async_engine(database_url, pool_pre_ping=True)
    if database_url
    else None
)

async_session_factory: async_sessionmaker[AsyncSession] | None = (
    async_sessionmaker(engine, expire_on_commit=False) if engine else None
)


async def get_db() -> AsyncIterator[AsyncSession]:
    if async_session_factory is None:
        raise HTTPException(
            status_code=503,
            detail="Database connection is not configured.",
        )

    async with async_session_factory() as session:
        yield session
