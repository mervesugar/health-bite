# backend/app/db/session.py — SI-3.3.8, DB-6.1.9, DB-6.1.10
"""SQLAlchemy 2 async oturumu. Uygulama, DML yetkili healthbite_app rolüyle bağlanır.

SI-3.3.8 / DB-6.1.10: bağlantı URL'sindeki rolün şema değiştirme yetkisi yoktur;
DDL yalnızca Alembic'in DATABASE_MIGRATION_URL (migrator rolü) üzerinden yapılır.
CI-3.4.3 / DB-6.1.9: zaman damgaları UTC saklanır (timestamptz).
"""
from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

settings = get_settings()

engine = create_async_engine(settings.DATABASE_URL, pool_pre_ping=True, echo=False)

AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI bağımlılığı: istek başına bir oturum."""
    async with AsyncSessionLocal() as session:
        yield session
