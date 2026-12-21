# backend/app/api/v1/health.py — SI-3.3.2, DB-6.1.10, SI-3.3.8
"""GET /api/v1/health: uygulama ve veritabanı bağlantısını denetler.

Sağlık denetimi, uygulamanın DML yetkili healthbite_app rolüyle veritabanına
bağlanabildiğini (SELECT 1) doğrular (SI-3.3.8). Veritabanı yanıt vermezse 503 döner.
"""
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(db: AsyncSession = Depends(get_db)) -> dict:
    settings = get_settings()
    # CI-3.4.3: tarih-saat ISO 8601 ve UTC.
    await db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "presentation_ai": settings.PRESENTATION_MODE and bool(settings.SUNUM_GROQ_API_KEY.strip()),
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "time": datetime.now(UTC).isoformat(),
    }
