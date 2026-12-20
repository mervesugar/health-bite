# backend/app/integrations/off_client.py — FR-4.4.3–4.4.4, SI-3.3.4, CI-3.4.11, NFR-5.3.12
"""Open Food Facts istemcisi.

SI-3.3.4: User-Agent "HealthBite/<sürüm>" başlığı gönderilir.
CI-3.4.11: 5 saniye zaman aşımı; aşılırsa OffUnavailable yükseltilir (4.4.2 A4).
NFR-5.3.12: OFF'a yalnızca ürün numarası (GTIN) gider; kullanıcı/profil bilgisi gitmez.
Yalnızca bu modül dış ağa çıkar; testlerde transport sahte olanla değiştirilir.
"""
from dataclasses import dataclass, field
from typing import Any

import httpx2 as httpx

from app.core.config import get_settings
from app.integrations.anonymizer import assert_no_personal_data

OFF_FIELDS = ",".join(
    (
        "product_name",
        "product_name_tr",
        "brands",
        "ingredients_text",
        "ingredients_text_tr",
        "allergens_tags",
        "traces_tags",
        "categories_tags",
        "nutriscore_grade",
    )
)


class OffUnavailable(Exception):
    """OFF zaman aşımı veya ağ/sunucu hatası (4.4.2 A4)."""


@dataclass(frozen=True)
class OffProduct:
    gtin: str
    name: str
    brand: str | None
    ingredients_text: str | None
    allergen_tags: list[str] = field(default_factory=list)
    trace_tags: list[str] = field(default_factory=list)
    category: str | None = None
    nutri_score: str | None = None


def _clean(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    return cleaned or None


def parse_off_payload(gtin: str, payload: dict[str, Any]) -> OffProduct | None:
    """OFF v2 yanıtını OffProduct'a çevirir; ürün yoksa None."""
    if not isinstance(payload, dict):
        raise OffUnavailable("invalid_response")
    if payload.get("status") in (0, "0"):
        return None
    product = payload.get("product")
    if payload.get("status") not in (1, "1", "success") or not isinstance(product, dict):
        raise OffUnavailable("invalid_product")
    for key in ("categories_tags", "allergens_tags", "traces_tags"):
        tags = product.get(key)
        if tags is not None and (
            not isinstance(tags, list) or not all(isinstance(tag, str) for tag in tags)
        ):
            raise OffUnavailable("invalid_tags")
    name = _clean(product.get("product_name_tr")) or _clean(product.get("product_name"))
    if not name:
        return None
    categories = [c for c in product.get("categories_tags") or [] if isinstance(c, str)]
    grade = _clean(product.get("nutriscore_grade"))
    return OffProduct(
        gtin=gtin,
        name=name[:200],
        brand=(_clean(product.get("brands")) or "")[:200] or None,
        ingredients_text=_clean(product.get("ingredients_text_tr"))
        or _clean(product.get("ingredients_text")),
        allergen_tags=[a for a in product.get("allergens_tags") or [] if isinstance(a, str)],
        trace_tags=[a for a in product.get("traces_tags") or [] if isinstance(a, str)],
        # En özel kategori listenin sonundadır (FR-4.5.9 alternatif eşleştirmesi).
        category=categories[-1][:200] if categories else None,
        nutri_score=grade.upper()[:1] if grade and grade.lower() in "abcde" else None,
    )


class OffClient:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        settings = get_settings()
        self._base_url = settings.OFF_BASE_URL.rstrip("/")
        self._timeout = settings.OFF_TIMEOUT_SECONDS
        self._user_agent = f"HealthBite/{settings.APP_VERSION}"
        self._transport = transport

    async def fetch(self, gtin: str) -> OffProduct | None:
        """GTIN ile ürünü sorgular. Bulunamazsa None; erişilemezse OffUnavailable."""
        if not gtin.isdigit():
            raise ValueError("GTIN yalnızca rakam içermeli")
        url = f"{self._base_url}/api/v2/product/{gtin}.json"
        params = {"fields": OFF_FIELDS}
        # NFR-5.3.12: giden istek yalnızca GTIN (yolda, rakam doğrulandı) ve alan listesi içerir.
        assert_no_personal_data(params)
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout,
                headers={"User-Agent": self._user_agent},
                transport=self._transport,
            ) as client:
                response = await client.get(url, params=params)
        except httpx.HTTPError as exc:
            raise OffUnavailable(str(type(exc).__name__)) from exc
        if response.status_code == 404:
            return None
        if response.status_code >= 400:
            raise OffUnavailable(f"HTTP {response.status_code}")
        try:
            payload = response.json()
        except ValueError as exc:
            raise OffUnavailable("invalid_json") from exc
        return parse_off_payload(gtin, payload)


def get_off_client() -> OffClient:
    """FastAPI bağımlılığı; testlerde sahte transport'lu istemciyle ezilir."""
    return OffClient()
