# backend/app/services/audit.py — FR-4.11.12, NFR-5.3.6
"""Yönetici işlem günlüğü yazıcısı.

FR-4.11.12: her ekleme, düzeltme, onay, ret ve içe aktarma işlemi işlemi yapan hesap ve
UTC zaman damgasıyla kaydedilir. Kayıt, işlemin kendisiyle aynı transaction içinde eklenir;
işlem geri alınırsa günlük satırı da yazılmaz. Ayrıntıya sağlık/fiş verisi girmez.
"""
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditLog
from app.models.user import User


def record(
    db: AsyncSession,
    actor: User,
    action: str,
    object_type: str,
    object_id: int | None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor.id,
        action=action,
        object_type=object_type,
        object_id=object_id,
        details=details or {},
    )
    db.add(entry)
    return entry
