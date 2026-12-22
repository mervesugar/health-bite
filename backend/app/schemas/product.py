# backend/app/schemas/product.py — FR-4.4.5–4.4.7, FR-4.4.9, DB-6.1.7, LOC-6.3.8
"""Ürün istek/yanıt şemaları."""
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.core.i18n import t
from app.services.label_details import label_details
from app.models.product import Product, ProductSource, VerificationStatus
from app.services.health_catalog import TURKISH_FOOD_CODEX_ALLERGEN_KEYS


class AllergenOut(BaseModel):
    key: str
    name: str


def allergen_out(keys: list[str] | None) -> list[AllergenOut]:
    """LOC-6.3.8: Kodeks anahtarını Türkçe Kodeks adına çevirir."""
    return [
        AllergenOut(key=key, name=t(f"health_info.allergens.{key}"))
        for key in (keys or [])
        if key in TURKISH_FOOD_CODEX_ALLERGEN_KEYS
    ]


class ProductOut(BaseModel):
    """FR-4.4.5: ad, marka, içerik, alerjen, Nutri-Score ve veri kaynağı."""

    id: int
    barcode: str | None
    name: str
    brand: str | None
    ingredients_text: str | None
    allergens_confirmed: bool = False
    allergens: list[AllergenOut]
    traces: list[AllergenOut]
    category: str | None
    nutrition: dict[str, Any] | None = None
    nutri_score: str | None
    source: str
    # DB-6.1.7 / LR-6.2.7: OFF kaydında "Open Food Facts (ODbL)" kaynak notu.
    source_note: str | None
    verification_status: str
    # BR-5.5.9: doğrulanmamış ürün etiketi.
    unverified_label: str | None
    fetched_at: datetime | None

    @classmethod
    def from_model(cls, product: Product) -> "ProductOut":
        label = label_details(product)
        return cls(
            id=product.id,
            barcode=product.barcode,
            name=product.name,
            brand=product.brand,
            ingredients_text=label.ingredients,
            allergens_confirmed=bool(product.allergens_confirmed),
            allergens=allergen_out(list(label.allergens)),
            traces=allergen_out(list(label.traces)),
            category=product.category,
            nutrition=label.nutrition,
            nutri_score=product.nutri_score,
            source=product.source,
            source_note=label.note or t("products.off_source_note")
            if product.source == ProductSource.OFF
            else None,
            verification_status=product.verification_status,
            unverified_label=t("products.unverified_label")
            if product.verification_status == VerificationStatus.DOGRULANMAMIS
            else None,
            fetched_at=product.fetched_at,
        )


class UserProductCreate(BaseModel):
    """FR-4.4.6: ürün adı, marka ve alerjen onay kutularıyla kullanıcı ürünü."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=200)
    barcode: str | None = None
    allergens: list[str] = Field(default_factory=list, max_length=14)
    ingredients_text: str | None = Field(default=None, max_length=5000)


class DecodeOut(BaseModel):
    """FR-4.4.1: görüntüden çözülen ürün numarası."""

    gtin: str
    symbology: str


class ScanOut(BaseModel):
    """FR-4.4.9: tarama geçmişi satırı (tarih, ürün adı, sonuç)."""

    scan_id: str
    product_id: int | None
    product_name: str | None
    result: str
    result_label: str | None
    scanned_at: datetime
    profiles: list[dict[str, Any]]
