# backend/app/schemas/consent.py — FR-4.2.1–4.2.2, FR-4.2.10, BR-5.5.2, LR-6.2.1, LR-6.2.3
"""Sağlık verisi açık rıza istek ve yanıt şemaları."""
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, field_validator

CURRENT_HEALTH_CONSENT_VERSION = "v1.0"


class HealthConsentCreate(BaseModel):
    """FR-4.2.1–4.2.2, NFR-5.3.11: sağlık verisi için açık rıza verme isteği."""

    model_config = ConfigDict(extra="forbid")

    approved: bool
    text_version: str = CURRENT_HEALTH_CONSENT_VERSION


class HealthConsentStatusOut(BaseModel):
    """FR-4.2.1–4.2.2, LR-6.2.1, LR-6.2.3: açık rıza durumu ve metin özeti."""

    consent_type: str
    active: bool
    text_version: str | None
    given_at: datetime | None
    withdrawn_at: datetime | None
    current_version: str
    consent_text_summary: str

    @field_validator("given_at", "withdrawn_at")
    @classmethod
    def _utc_dt(cls, value: datetime | None) -> datetime | None:
        if value is None or value.tzinfo is not None:
            return value
        return value.replace(tzinfo=UTC)


class HealthConsentWithdrawRequest(BaseModel):
    """FR-4.2.10, BR-5.5.2, NFR-5.3.4: açık rızayı geri çekme (parola doğrular)."""

    model_config = ConfigDict(extra="forbid")

    password: str
    confirmed: bool = True


class HealthConsentWithdrawOut(BaseModel):
    """FR-4.2.10: geri çekme ve sağlık kayıtlarının silinme sonucu."""

    message: str
    withdrawn_at: datetime
    deleted_records: int

    @field_validator("withdrawn_at")
    @classmethod
    def _utc_dt(cls, value: datetime) -> datetime:
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)
