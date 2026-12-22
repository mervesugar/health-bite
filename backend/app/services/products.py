# backend/app/services/products.py — FR-4.4.2–4.4.7, SI-3.3.5, DB-6.1.4, LOC-6.3.6, BR-5.5.9
"""Ürün arama, barkod sorgusu (önce DB, sonra OFF) ve 30 günlük OFF önbelleği."""
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppException
from app.core.text import normalize_tr
from app.integrations.off_client import OffClient, OffProduct, OffUnavailable
from app.models.product import Product, ProductSource, VerificationStatus
from app.services.health_catalog import TURKISH_FOOD_CODEX_ALLERGEN_KEYS, codex_allergen_key
from app.services.off_mapping import map_off_allergens

VALID_GTIN_LENGTHS = (8, 12, 13)


def validate_gtin(raw: str) -> str:
    """FR-4.4.2 / 4.4.2 A6: yalnızca 8, 12 veya 13 haneli numara; aksi 422 + beklenen hane."""
    cleaned = (raw or "").strip()
    if not cleaned.isdigit() or len(cleaned) not in VALID_GTIN_LENGTHS:
        raise AppException(422, "INVALID_BARCODE", "errors.invalid_barcode", field="barcode")
    return cleaned


def _barcode_candidates(gtin: str) -> list[str]:
    # UPC-A (12) ile EAN-13 ("0" + UPC-A) aynı ürünü gösterir.
    if len(gtin) == 12:
        return [gtin, "0" + gtin]
    if len(gtin) == 13 and gtin.startswith("0"):
        return [gtin, gtin[1:]]
    return [gtin]


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


def _is_fresh(product: Product) -> bool:
    """SI-3.3.5: OFF kaydı 30 gün içinde yeniden sorgulanmaz."""
    if product.source != ProductSource.OFF:
        return True
    fetched = _as_utc(product.fetched_at)
    if fetched is None:
        return False
    return datetime.now(UTC) - fetched < timedelta(days=get_settings().OFF_CACHE_DAYS)


def _apply_off(product: Product, off: OffProduct) -> None:
    product.name = off.name
    product.name_normalized = normalize_tr(off.name)[:200]
    product.brand = off.brand
    product.ingredients_text = off.ingredients_text
    product.allergens_confirmed = False
    product.allergens = map_off_allergens(off.allergen_tags)
    product.traces = map_off_allergens(off.trace_tags)
    product.category = off.category
    product.nutrition = off.nutrition
    product.nutri_score = off.nutri_score
    product.fetched_at = datetime.now(UTC)


async def find_by_barcode(db: AsyncSession, gtin: str) -> Product | None:
    result = await db.execute(
        select(Product).where(Product.barcode.in_(_barcode_candidates(gtin)))
    )
    return result.scalars().first()


async def lookup_barcode(db: AsyncSession, gtin: str, off_client: OffClient) -> Product:
    """FR-4.4.3–4.4.4: önce kendi veritabanı, yoksa (veya önbellek eskiyse) OFF.

    4.4.2 A3: iki kaynakta da yoksa 404 PRODUCT_NOT_FOUND (istemci ekleme formunu açar).
    4.4.2 A4: OFF yanıt vermezse 503; DB'deki ürünler çalışmaya devam eder.
    FR-4.11.6: reddedilen ürün tarama sonuçlarında gösterilmez.
    """
    existing = await find_by_barcode(db, gtin)
    if existing is not None:
        if existing.verification_status == VerificationStatus.REDDEDILMIS:
            raise AppException(404, "PRODUCT_NOT_FOUND", "errors.product_not_found")
        if _is_fresh(existing):
            return existing
        try:
            off = await off_client.fetch(existing.barcode or gtin)
        except OffUnavailable:
            # Önbellek eskimiş ama OFF yok: kayıtlı veri gösterilmeye devam eder.
            return existing
        if off is not None:
            _apply_off(existing, off)
            await db.commit()
            await db.refresh(existing)
        return existing

    try:
        off = await off_client.fetch(gtin)
    except OffUnavailable as exc:
        raise AppException(503, "OFF_UNAVAILABLE", "errors.off_unavailable") from exc
    if off is None:
        raise AppException(404, "PRODUCT_NOT_FOUND", "errors.product_not_found")

    # FR-4.4.4 / DB-6.1.7: OFF kaydı kaynak bilgisiyle kaydedilir.
    product = Product(
        barcode=gtin,
        source=ProductSource.OFF,
        verification_status=VerificationStatus.DOGRULANMIS,
        allergens=[],
        traces=[],
    )
    _apply_off(product, off)
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product


def search_filter(query: str):
    """LOC-6.3.6: aksan/büyük-küçük harf duyarsız ad ve marka araması ("sut" → "süt")."""
    terms = normalize_tr(query).split()
    if not terms:
        return false()
    brand = Product.brand
    for source, target in zip("ÇçĞğİıÖöŞşÜü", "ccggiioossuu", strict=True):
        brand = func.replace(brand, source, target)
    brand = func.lower(brand)
    return and_(*(or_(
        Product.name_normalized.contains(term, autoescape=True),
        brand.contains(term, autoescape=True),
    ) for term in terms))


def searchable():
    """FR-4.11.6: reddedilen ürünler arama sonuçlarında yer almaz."""
    return Product.verification_status != VerificationStatus.REDDEDILMIS


def normalize_allergen_keys(raw_values: list[str], field: str = "allergens") -> list[str]:
    """LR-6.2.5: alerjenler yalnızca Türk Gıda Kodeksi Ek-1 anahtarlarıyla saklanır.

    Anahtar ya da Kodeks adı kabul edilir; tanınmayan değer 422 + alan adıyla reddedilir.
    """
    keys: list[str] = []
    for raw in raw_values:
        key = raw if raw in TURKISH_FOOD_CODEX_ALLERGEN_KEYS else codex_allergen_key(raw)
        if key is None:
            raise AppException(422, "VALIDATION_ERROR", "errors.invalid_allergen", field=field)
        if key not in keys:
            keys.append(key)
    return keys
