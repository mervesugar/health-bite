# backend/app/models/compat.py — FR-4.5.11, FR-4.11.7–4.11.10, DB-6.1.6, NFR-5.2.7, BR-5.5.7
"""Uyum kuralı ve uyum sonucu tabloları (Ek B: UyumKurali, UyumSonucu).

DB-6.1.6: her kural sürüm numarası, kaynak ve etkin/pasif bilgisiyle saklanır; yeni
sürümde eski sürüm silinmez, pasif yapılır. (rule_key, version) benzersizdir.
FR-4.11.9 / NFR-5.2.7: created_by ≠ approved_by (CHECK); onaysız kural etkin olamaz.
FR-4.11.8: kaynak alanı boş olamaz (CHECK).
FR-4.5.11: her sonuç ürün/konu, profil, sonuç, kural sürümleri ve tarihle saklanır.
Tarama geçmişi (FR-4.4.9) ayrı tablo değil, compat_results'tan listelenir.
"""
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base
from app.models.product import JSONType


class ResultLevel:
    """BR-5.5.4: UYGUN < DIKKAT < UYGUN_DEGIL."""

    UYGUN = "UYGUN"
    DIKKAT = "DIKKAT"
    UYGUN_DEGIL = "UYGUN_DEGIL"

    ALL = (UYGUN, DIKKAT, UYGUN_DEGIL)


class RuleKind:
    """FR-4.11.7: alerji, kronik hastalık, ilaç (sağlık kaydı türleriyle aynı değerler)."""

    ALERJI = "ALERJI"
    KRONIK_HASTALIK = "KRONIK_HASTALIK"
    ILAC = "ILAC"

    ALL = (ALERJI, KRONIK_HASTALIK, ILAC)


class RuleStatus:
    ONAY_BEKLIYOR = "ONAY_BEKLIYOR"
    AKTIF = "AKTIF"
    PASIF = "PASIF"

    ALL = (ONAY_BEKLIYOR, AKTIF, PASIF)


class SubjectType:
    URUN = "URUN"
    FIS_SATIRI = "FIS_SATIRI"
    YEMEK = "YEMEK"
    TARIF = "TARIF"

    ALL = (URUN, FIS_SATIRI, YEMEK, TARIF)


class CompatRule(Base):
    __tablename__ = "compat_rules"
    __table_args__ = (
        UniqueConstraint("rule_key", "version", name="uq_compat_rules_key_version"),
        CheckConstraint(
            "approved_by IS NULL OR created_by IS NULL OR created_by <> approved_by",
            name="ck_compat_rules_four_eyes",
        ),
        CheckConstraint("length(trim(source)) > 0", name="ck_compat_rules_source_required"),
        CheckConstraint(
            "active = false OR approved_by IS NOT NULL", name="ck_compat_rules_active_approved"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Bir kuralın tüm sürümlerini birleştiren anahtar (örn. "alerji-sut").
    rule_key: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    kind: Mapped[str] = mapped_column(
        Enum(*RuleKind.ALL, name="compat_rule_kind", native_enum=False, length=32),
        nullable=False,
    )
    # Koşul: alerjen adı, kronik hastalık adı veya ilaç etken maddesi.
    condition: Mapped[str] = mapped_column(String(200), nullable=False)
    # Eşleşen içerik terimleri, virgülle ayrılmış (örn. "süt, laktoz, peynir altı suyu").
    matched_ingredient: Mapped[str] = mapped_column(Text, nullable=False)
    result_level: Mapped[str] = mapped_column(
        Enum(*ResultLevel.ALL, name="compat_result_level", native_enum=False, length=16),
        nullable=False,
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    # FR-4.11.8 / BR-5.5.7: Türk Gıda Kodeksi veya TİTCK KÜB/KT kaynağı zorunlu.
    source: Mapped[str] = mapped_column(String(500), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(
        Enum(*RuleStatus.ALL, name="compat_rule_status", native_enum=False, length=16),
        nullable=False,
        default=RuleStatus.ONAY_BEKLIYOR,
    )
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CompatResult(Base):
    __tablename__ = "compat_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # FR-4.1.15: profil silinince uyum sonuçları da silinir.
    profile_id: Mapped[int] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Aynı değerlendirmede (tek tarama) üretilen profil sonuçlarını gruplar (FR-4.4.9).
    scan_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    subject_type: Mapped[str] = mapped_column(
        Enum(*SubjectType.ALL, name="compat_subject_type", native_enum=False, length=16),
        nullable=False,
    )
    subject_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    # Konu adı (ürün/yemek adı) — tarama geçmişinde ürün silinse de gösterilir.
    subject_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    result: Mapped[str] = mapped_column(
        Enum(*ResultLevel.ALL, name="compat_result_value", native_enum=False, length=16),
        nullable=False,
    )
    reasons: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    # NFR-5.2.7 / FR-4.5.11: sonucu üreten kural sürümleri {rule_key: version}.
    rule_versions: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )


# Not: CompatRule.description gibi kullanıcıya gösterilen kural metinleri yönetici
# panelinden girilen veridir (NFR-5.4.10), kaynak kodda sabit metin değildir.
__all__ = [
    "CompatResult",
    "CompatRule",
    "ResultLevel",
    "RuleKind",
    "RuleStatus",
    "SubjectType",
]
