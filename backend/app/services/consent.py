# backend/app/services/consent.py — BR-5.5.2, LR-6.2.1
"""Aktif sağlık açık rızası sorgusu (API ve servis katmanları ortak kullanır)."""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.consent import Consent, ConsentType


async def get_active_health_consent(db: AsyncSession, user_id: int) -> Consent | None:
    """Kullanıcının geri çekilmemiş aktif sağlık açık rızasını döner."""
    result = await db.execute(
        select(Consent)
        .where(
            Consent.user_id == user_id,
            Consent.consent_type == ConsentType.SAGLIK_ACIK_RIZA,
            Consent.withdrawn_at.is_(None),
        )
        .order_by(Consent.given_at.desc(), Consent.id.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()
