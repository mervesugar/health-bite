# backend/app/schemas/health_info.py — FR-4.2.3–4.2.9, NFR-5.3.8, LR-6.2.5
"""Sağlık bilgisi (alerji, kronik hastalık, ilaç) istek ve yanıt şemaları.

FR-4.2.7: ilaç kaydında doz bilgisi istenmez ve kabul edilmez (extra="forbid").
"""
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

from app.core.i18n import t
from app.models.health_record import HealthRecord, HealthRecordKind

MAX_HEALTH_VALUE_LEN = 200


class AllergenOptionOut(BaseModel):
    """LR-6.2.5: Türk Gıda Kodeksi alerjen seçeneği."""

    key: str
    name: str


class HealthOptionsOut(BaseModel):
    """FR-4.2.3–4.2.5: alerjen, kronik hastalık ve etken madde seçenek listeleri."""

    allergens: list[AllergenOptionOut]
    chronic_diseases: list[str]
    active_ingredients: list[str]


class HealthTemplateRecordOut(BaseModel):
    """FR-4.2.8: şablon öneri satırı."""

    kind: Literal["ALERJI", "KRONIK_HASTALIK", "ILAC"]
    value: str
    source: Literal["SABLON"]


class HealthTemplateOut(BaseModel):
    """FR-4.2.8: hazır profil şablonu (çölyak, laktoz intoleransı, diyabet)."""

    key: str
    name: str
    description: str
    records: list[HealthTemplateRecordOut]


class HealthRecordItemCreate(BaseModel):
    """Tek sağlık kaydı girişi.

    FR-4.2.7: extra="forbid" ile doz/dozaj gibi beklenmeyen alanlar reddedilir.
    """

    model_config = ConfigDict(extra="forbid")

    kind: Literal["ALERJI", "KRONIK_HASTALIK", "ILAC"]
    value: str
    source: Literal["SABLON", "ELLE"] = "ELLE"


class HealthInfoBatchCreate(BaseModel):
    """FR-4.2.3–4.2.8: seçilen profil için sağlık kayıtlarını toplu kaydetme."""

    model_config = ConfigDict(extra="forbid")

    profile_id: int
    records: list[HealthRecordItemCreate]


class HealthRecordOut(BaseModel):
    """Çözülmüş sağlık kaydı yanıtı (DB'de şifreli, uygulama katmanında çözülür)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    profile_id: int
    kind: str
    value: str
    source: str
    has_rule: bool
    notice: str | None = None
    created_at: datetime

    @field_validator("created_at")
    @classmethod
    def _utc_dt(cls, value: datetime) -> datetime:
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)

    @classmethod
    def from_model(cls, record: HealthRecord) -> "HealthRecordOut":
        notice = (
            t("health_info.medication_no_rule")
            if record.kind == HealthRecordKind.ILAC and not record.has_rule
            else None
        )
        return cls(
            id=record.id,
            profile_id=record.profile_id,
            kind=record.kind,
            value=record.value_encrypted,
            source=record.source,
            has_rule=record.has_rule,
            notice=notice,
            created_at=record.created_at,
        )


class HealthInfoBatchOut(BaseModel):
    """Toplu sağlık kaydı ekleme yanıtı."""

    profile_id: int
    items: list[HealthRecordOut]
