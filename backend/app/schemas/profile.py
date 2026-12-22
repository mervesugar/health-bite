# backend/app/schemas/profile.py — FR-4.1.7–4.1.15, FR-4.13.1, LOC-6.3.3
"""Profil ve kilo geçmişi istek/yanıt şemaları ile doğrulama yardımcıları."""
from datetime import UTC, date, datetime, timedelta, timezone, tzinfo
from math import isfinite
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, field_validator

from app.core.errors import AppException
from app.models.profile import Profile

MIN_HEIGHT_CM = 30.0
MAX_HEIGHT_CM = 250.0
MIN_WEIGHT_KG = 2.0
MAX_WEIGHT_KG = 300.0
MAX_PROFILES_PER_USER = 6
ADULT_AGE = 18


def istanbul_tz() -> tzinfo:
    """Europe/Istanbul saat dilimini döner (tzdata yoksa kalıcı UTC+3)."""
    try:
        return ZoneInfo("Europe/Istanbul")
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=3))


def today_istanbul() -> date:
    """LOC-6.3.3: Europe/Istanbul saat dilimine göre bugünün tarihi."""
    return datetime.now(istanbul_tz()).date()


def calculate_age(birth_date: date, today: date | None = None) -> int:
    """FR-4.1.14: verilen tarihte (varsayılan Europe/Istanbul bugünü) tam yaş."""
    ref = today or today_istanbul()
    return ref.year - birth_date.year - ((ref.month, ref.day) < (birth_date.month, birth_date.day))


def calculate_bmi(height_cm: float, weight_kg: float) -> float:
    """FR-4.1.9: VKİ = kilo (kg) / boy (m)², bir ondalık basamak."""
    height_m = height_cm / 100.0
    return round(weight_kg / (height_m * height_m), 1)


def validate_name(value: str | None) -> str:
    if value is None:
        raise AppException(422, "VALIDATION_ERROR", "errors.name_required", field="name")
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 100:
        raise AppException(422, "VALIDATION_ERROR", "errors.name_required", field="name")
    return cleaned


def validate_birth_date(value: date | None) -> date:
    """FR-4.1.8: bugünden sonraki doğum tarihi kabul edilmez."""
    if value is None or value > today_istanbul():
        raise AppException(422, "VALIDATION_ERROR", "errors.birth_date_future", field="birth_date")
    return value


def validate_height_cm(value: float | None) -> float:
    """FR-4.1.8: boy 30–250 cm aralığında olmalıdır."""
    if value is None or not isfinite(value) or not (MIN_HEIGHT_CM <= value <= MAX_HEIGHT_CM):
        raise AppException(422, "VALIDATION_ERROR", "errors.height_range", field="height_cm")
    return float(value)


def validate_weight_kg(value: float | None) -> float:
    """FR-4.1.8: kilo 2–300 kg aralığında olmalıdır."""
    if value is None or not isfinite(value) or not (MIN_WEIGHT_KG <= value <= MAX_WEIGHT_KG):
        raise AppException(422, "VALIDATION_ERROR", "errors.weight_range", field="weight_kg")
    return float(value)


def validate_relation(value: str | None, *, required: bool) -> str | None:
    cleaned = value.strip() if value is not None else ""
    if required and (not cleaned or len(cleaned) > 50):
        raise AppException(422, "VALIDATION_ERROR", "errors.relation_required", field="relation")
    if cleaned and len(cleaned) > 50:
        raise AppException(422, "VALIDATION_ERROR", "errors.relation_required", field="relation")
    return cleaned or None


def validate_declarations(
    *,
    is_owner: bool,
    birth_date: date,
    declaration_given: bool,
    guardian_declaration_given: bool,
) -> None:
    """FR-4.1.14 / A7: aile üyesinde beyan zorunlu; 18 yaş altında veli beyanı zorunlu."""
    if is_owner:
        return
    if not declaration_given:
        raise AppException(
            422, "VALIDATION_ERROR", "errors.declaration_required", field="declaration_given"
        )
    if calculate_age(birth_date) < ADULT_AGE and not guardian_declaration_given:
        raise AppException(
            422,
            "VALIDATION_ERROR",
            "errors.guardian_declaration_required",
            field="guardian_declaration_given",
        )


class ProfileCreate(BaseModel):
    """FR-4.1.7, FR-4.1.12, FR-4.1.14: yeni profil veya aile üyesi oluşturma."""

    name: str
    birth_date: date
    relation: str | None = None
    height_cm: float
    weight_kg: float
    is_owner: bool = False
    declaration_given: bool = False
    guardian_declaration_given: bool = False


class ProfileUpdate(BaseModel):
    """FR-4.1.7, FR-4.1.10, FR-4.1.15: profil güncelleme (kısmi)."""

    name: str | None = None
    birth_date: date | None = None
    relation: str | None = None
    height_cm: float | None = None
    weight_kg: float | None = None
    declaration_given: bool | None = None
    guardian_declaration_given: bool | None = None


class ProfileOut(BaseModel):
    """Profil yanıtı."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    birth_date: date
    age: int
    relation: str | None
    height_cm: float
    weight_kg: float
    bmi: float
    is_owner: bool
    declaration_given: bool
    guardian_declaration_given: bool
    created_at: datetime
    measured_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", "measured_at")
    @classmethod
    def _utc_dt(cls, value: datetime) -> datetime:
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)

    @classmethod
    def from_model(cls, profile: Profile) -> "ProfileOut":
        return cls(
            id=profile.id,
            name=profile.name,
            birth_date=profile.birth_date,
            age=calculate_age(profile.birth_date),
            relation=profile.relation,
            height_cm=profile.height_cm,
            weight_kg=profile.weight_kg,
            bmi=profile.bmi,
            is_owner=profile.is_owner,
            declaration_given=profile.declaration_given,
            guardian_declaration_given=profile.guardian_declaration_given,
            created_at=profile.created_at,
            measured_at=profile.measured_at or profile.updated_at,
            updated_at=profile.updated_at,
        )


class WeightHistoryOut(BaseModel):
    """FR-4.1.10: kilo ve VKİ geçmişi noktası (zaman damgası UTC)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    profile_id: int
    recorded_at: datetime
    weight_kg: float
    bmi: float

    @field_validator("recorded_at")
    @classmethod
    def _utc_dt(cls, value: datetime) -> datetime:
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)
