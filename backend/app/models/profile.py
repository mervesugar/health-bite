# backend/app/models/profile.py — FR-4.1.7–4.1.15, BR-5.5.1, DB-6.1.2, DB-6.1.9
"""Profil ve kilo geçmişi tabloları.

FR-4.1.7–4.1.15: kullanıcı kendi profilini ve en çok 5 aile üyesini (toplam en
çok 6 profil) yönetebilir; boy 30–250 cm, kilo 2–300 kg, doğum tarihi ≤ bugün;
VKİ = kg / m² (1 ondalık); kilo değişince önceki değer tarihiyle geçmişe yazılır.
BR-5.5.1: kullanıcı yalnızca kendi hesabındaki profilleri yönetir.
DB-6.1.2: referans bütünlüğü FK + CASCADE ile korunur; profil silindiğinde
bağlı kilo geçmişi (ve ileriki fazlardaki sağlık kayıtları/uyum sonuçları) silinir.
DB-6.1.9: zaman damgaları UTC (timestamptz).
"""
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base_class import Base


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint("height_cm >= 30 AND height_cm <= 250", name="ck_profiles_height_range"),
        CheckConstraint("weight_kg >= 2 AND weight_kg <= 300", name="ck_profiles_weight_range"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    birth_date: Mapped[date] = mapped_column(Date, nullable=False)
    relation: Mapped[str | None] = mapped_column(String(50), nullable=True)
    height_cm: Mapped[float] = mapped_column(Float, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    # FR-4.1.9: kg / (m^2), 1 ondalık basamak.
    bmi: Mapped[float] = mapped_column(Float, nullable=False)
    is_owner: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # FR-4.1.14: aile üyesi eklenirken bilgi/onay beyanı; 18 yaş altında veli beyanı.
    declaration_given: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    guardian_declaration_given: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    # DB-6.1.9: UTC saklanır.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    measured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    # FR-4.1.15: profil silindiğinde ilişkili kayıtlar (kilo geçmişi; Faz 4/7'de
    # sağlık kayıtları ve uyum sonuçları) cascade ile silinir.
    weight_history: Mapped[list["WeightHistory"]] = relationship(
        "WeightHistory",
        back_populates="profile",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="WeightHistory.recorded_at.asc(), WeightHistory.id.asc()",
    )


class WeightHistory(Base):
    """FR-4.1.10–4.1.11: önceki kilo ve VKİ kayıtları."""

    __tablename__ = "weight_history"
    __table_args__ = (
        CheckConstraint(
            "weight_kg >= 2 AND weight_kg <= 300", name="ck_weight_history_weight_range"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_id: Mapped[int] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # DB-6.1.9: UTC saklanır.
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    bmi: Mapped[float] = mapped_column(Float, nullable=False)

    profile: Mapped[Profile] = relationship("Profile", back_populates="weight_history")
