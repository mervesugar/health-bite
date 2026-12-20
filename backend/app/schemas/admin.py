# backend/app/schemas/admin.py — FR-4.11.2–4.11.12, NFR-5.3.6
"""Yönetici paneli istek/yanıt şemaları. Hiçbir şema sağlık veya fiş alanı taşımaz
(NFR-5.3.6)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.audit import AuditLog
from app.models.compat import CompatRule
from app.models.product import Product
from app.schemas.product import ProductOut


class AdminProductOut(ProductOut):
    rejection_reason: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_admin(cls, product: Product) -> "AdminProductOut":
        base = ProductOut.from_model(product).model_dump()
        return cls(
            **base,
            rejection_reason=product.rejection_reason,
            created_at=product.created_at,
            updated_at=product.updated_at,
        )


class AdminProductIn(BaseModel):
    """FR-4.11.2: barkod, ad, marka, içerik listesi, alerjenler ve kategori."""

    model_config = ConfigDict(extra="forbid")

    barcode: str | None = Field(default=None, max_length=14)
    name: str = Field(min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=200)
    ingredients_text: str | None = Field(default=None, max_length=5000)
    allergens_confirmed: bool = False
    allergens: list[str] = Field(default_factory=list, max_length=14)
    traces: list[str] = Field(default_factory=list, max_length=14)
    category: str | None = Field(default=None, max_length=200)
    nutri_score: Literal["A", "B", "C", "D", "E"] | None = None


class AdminProductPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    barcode: str | None = Field(default=None, max_length=14)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=200)
    ingredients_text: str | None = Field(default=None, max_length=5000)
    allergens_confirmed: bool = False
    allergens: list[str] | None = Field(default=None, max_length=14)
    traces: list[str] | None = Field(default=None, max_length=14)
    category: str | None = Field(default=None, max_length=200)
    nutri_score: Literal["A", "B", "C", "D", "E"] | None = None


class RejectIn(BaseModel):
    """FR-4.11.6: ret gerekçesi zorunlu."""

    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=3, max_length=500)


class RuleIn(BaseModel):
    """FR-4.11.7: tür, koşul, eşleşen içerik, sonuç düzeyi, açıklama ve kaynak."""

    model_config = ConfigDict(extra="forbid")

    rule_key: str | None = Field(default=None, max_length=100, pattern=r"^[a-z0-9-]+$")
    kind: Literal["ALERJI", "KRONIK_HASTALIK", "ILAC"]
    condition: str = Field(min_length=1, max_length=200)
    matched_ingredient: str = Field(min_length=1, max_length=2000)
    result_level: Literal["UYGUN", "DIKKAT", "UYGUN_DEGIL"]
    description: str = Field(min_length=1, max_length=2000)
    # FR-4.11.8: boş kaynak servis katmanında alan adıyla reddedilir.
    source: str = Field(default="", max_length=500)


class RulePreviewIn(RuleIn):
    sample: str = Field(min_length=1, max_length=4000)


class RuleOut(BaseModel):
    id: int
    rule_key: str
    kind: str
    condition: str
    matched_ingredient: str
    result_level: str
    description: str
    source: str
    version: int
    status: str
    active: bool
    created_by: int | None
    approved_by: int | None
    approved_at: datetime | None
    created_at: datetime
    # Panel "kendi kuralını onaylayamaz" düğme durumunu bundan hesaplar (FR-4.11.9).
    created_by_me: bool

    @classmethod
    def from_model(cls, rule: CompatRule, current_user_id: int) -> "RuleOut":
        return cls(
            id=rule.id,
            rule_key=rule.rule_key,
            kind=rule.kind,
            condition=rule.condition,
            matched_ingredient=rule.matched_ingredient,
            result_level=rule.result_level,
            description=rule.description,
            source=rule.source,
            version=rule.version,
            status=rule.status,
            active=rule.active,
            created_by=rule.created_by,
            approved_by=rule.approved_by,
            approved_at=rule.approved_at,
            created_at=rule.created_at,
            created_by_me=rule.created_by == current_user_id,
        )


class AuditLogOut(BaseModel):
    id: int
    actor_id: int | None
    actor_email: str | None
    action: str
    object_type: str
    object_id: int | None
    details: dict
    created_at: datetime

    @classmethod
    def from_model(cls, entry: AuditLog, actor_email: str | None) -> "AuditLogOut":
        return cls(
            id=entry.id,
            actor_id=entry.actor_id,
            actor_email=actor_email,
            action=entry.action,
            object_type=entry.object_type,
            object_id=entry.object_id,
            details=entry.details or {},
            created_at=entry.created_at,
        )


class ImportOut(BaseModel):
    id: int
    row_count: int
    file_name: str | None
    imported_at: datetime
    message: str


class SystemStatusOut(BaseModel):
    """NFR-5.1.8: veritabanı boyutu 700 MB'ı aşınca uyarı."""

    db_size_bytes: int | None
    db_size_limit_bytes: int
    db_size_warning: bool
    message: str | None
