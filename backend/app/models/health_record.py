# backend/app/models/health_record.py — FR-4.2.3–4.2.9, NFR-5.3.8, DB-6.1.2, DB-6.1.5, DB-6.1.9
"""Şifreli sağlık kaydı tablosu (Ek B: SaglikKaydi).

FR-4.2.3–4.2.6: alerji, kronik hastalık ve ilaç kayıtları.
FR-4.2.7: ilaç kaydında doz bilgisi tutulmaz.
NFR-5.3.8 / DB-6.1.5: value_encrypted sütunu AES-256-GCM ile şifreli saklanır,
yalnızca uygulama katmanında çözülür.
DB-6.1.2: profile_id yabancı anahtar + ON DELETE CASCADE ile bağlıdır.
DB-6.1.9: zaman damgaları UTC (timestamptz).
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.crypto import EncryptedString
from app.db.base_class import Base


class HealthRecordKind:
    ALERJI = "ALERJI"
    KRONIK_HASTALIK = "KRONIK_HASTALIK"
    ILAC = "ILAC"

    ALL = (ALERJI, KRONIK_HASTALIK, ILAC)


class HealthRecordSource:
    SABLON = "SABLON"
    ELLE = "ELLE"

    ALL = (SABLON, ELLE)


class HealthRecord(Base):
    __tablename__ = "health_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    kind: Mapped[str] = mapped_column(
        Enum(*HealthRecordKind.ALL, name="health_record_kind", native_enum=False, length=32),
        nullable=False,
    )
    # NFR-5.3.8 / DB-6.1.5: veritabanında BYTEA olarak AES-256-GCM şifreli tutulur.
    value_encrypted: Mapped[str] = mapped_column(EncryptedString(), nullable=False)
    source: Mapped[str] = mapped_column(
        Enum(*HealthRecordSource.ALL, name="health_record_source", native_enum=False, length=16),
        default=HealthRecordSource.ELLE,
        nullable=False,
    )
    # FR-4.2.6: listede olmayan ilaçlarda False; yanıt kullanıcıyı bilgilendirir.
    has_rule: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # DB-6.1.9: UTC saklanır.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
