# backend/app/models/consent.py — FR-4.1.3, LR-6.2.2, Ek B "AcikRiza"
"""Rıza kayıtları.

FR-4.1.3 / LR-6.2.2: kayıt sırasında Aydınlatma Metni okunduğu onaylanmadan
hesap oluşturulmaz; onay tarih ve metin sürümüyle saklanır. SAGLIK_ACIK_RIZA
türü Faz 4'te kullanılır (BR-5.5.2); bu fazda yalnızca AYDINLATMA yazılır.
"""
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base


class ConsentType:
    AYDINLATMA = "AYDINLATMA"
    SAGLIK_ACIK_RIZA = "SAGLIK_ACIK_RIZA"

    ALL = (AYDINLATMA, SAGLIK_ACIK_RIZA)


class Consent(Base):
    __tablename__ = "consents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    consent_type: Mapped[str] = mapped_column(
        Enum(*ConsentType.ALL, name="consent_type", native_enum=False, length=32),
        nullable=False,
    )
    # Onaylanan metnin sürümü (örn. "v1.0"); rıza kaydı sürümle birlikte tutulur.
    text_version: Mapped[str] = mapped_column(String(32), nullable=False)
    given_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
