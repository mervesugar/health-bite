# backend/app/models/audit.py — FR-4.11.12, NFR-5.3.6
"""Yönetici işlem günlüğü (Ek B: IslemKaydi).

FR-4.11.12: yönetici panelindeki her ekleme, düzeltme, onay ve ret işlemi işlemi yapan
hesap ve UTC zaman damgasıyla kaydedilir. Günlükte sağlık verisi veya fiş bilgisi
tutulmaz (NFR-5.3.6); yalnızca nesne türü, nesne kimliği ve kısa özet yazılır.
"""
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base
from app.models.product import JSONType


class AuditAction:
    EKLEME = "EKLEME"
    DUZELTME = "DUZELTME"
    ONAY = "ONAY"
    RET = "RET"
    ICE_AKTARMA = "ICE_AKTARMA"

    ALL = (EKLEME, DUZELTME, ONAY, RET, ICE_AKTARMA)


class AuditObject:
    URUN = "URUN"
    KURAL = "KURAL"
    DUYURU_LISTESI = "DUYURU_LISTESI"

    ALL = (URUN, KURAL, DUYURU_LISTESI)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    action: Mapped[str] = mapped_column(
        Enum(*AuditAction.ALL, name="audit_action", native_enum=False, length=16),
        nullable=False,
    )
    object_type: Mapped[str] = mapped_column(
        Enum(*AuditObject.ALL, name="audit_object", native_enum=False, length=16),
        nullable=False,
    )
    object_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Değişen alan adları ve kısa özet (ör. ürün adı, kural anahtarı/sürümü, satır sayısı).
    details: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
