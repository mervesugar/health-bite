# backend/app/api/v1/announcements.py — FR-4.10.1–4.10.9, BR-5.5.15, LR-6.2.8, LOC-6.3.6
"""Bakanlık gıda duyuruları (/api/v1/announcements).

GET /                 FR-4.10.2–4.10.6: 20/sayfa, yeniden eskiye; q ≥ 2 karakter aksansız
                      (marka, ürün adı, firma); tarih aralığı / ürün grubu / il süzgeçleri;
                      mine=true → kullanıcının taradığı veya fişlerinde geçen markalar.
GET /brand-matches    FR-4.10.8: marka eşleşme sayısı + "farklı parti olabilir" notu.
GET /{id}             FR-4.10.1: duyuru ayrıntısı ve kaynak bağlantısı (FR-4.10.6).
FR-4.10.7 / BR-5.5.15: duyurular uyum sonucunu değiştirmez; bu modül uyum motorunu çağırmaz.
LR-6.2.8: kayıtlar değiştirilmeden, kaynak ve aktarım tarihiyle döner.
"""
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppException
from app.core.i18n import t
from app.core.pagination import PageParams, paginate
from app.core.security import get_current_user
from app.core.text import normalize_tr
from app.db.session import get_db
from app.models.announcement import Announcement
from app.models.compat import CompatResult, SubjectType
from app.models.product import Product
from app.models.profile import Profile
from app.models.receipt import Receipt, ReceiptLine
from app.models.user import Role, User
from app.services.announcements import brand_match_count, last_import

router = APIRouter(prefix="/announcements", tags=["announcements"])

_User = Annotated[User, Depends(get_current_user)]
_Db = Annotated[AsyncSession, Depends(get_db)]

PAGE_SIZE = 20  # FR-4.10.2


async def user_brands(db: AsyncSession, user: User) -> set[str]:
    """FR-4.10.5: kullanıcının taradığı ürünlerin ve fiş satırlarının markaları (normalize)."""
    if user.role != Role.KULLANICI:
        return set()
    scanned = select(Product.brand).join(
        CompatResult,
        (CompatResult.subject_id == Product.id) & (CompatResult.subject_type == SubjectType.URUN),
    ).join(Profile, Profile.id == CompatResult.profile_id).where(Profile.user_id == user.id)
    receipted = select(Product.brand).join(
        ReceiptLine, ReceiptLine.product_id == Product.id
    ).join(Receipt, Receipt.id == ReceiptLine.receipt_id).where(Receipt.user_id == user.id)
    brands = (await db.execute(scanned.union(receipted))).scalars().all()
    return {normalize_tr(b)[:200] for b in brands if b and b.strip()}


def _out(item: Announcement, brands: set[str], imported_at: Any) -> dict[str, Any]:
    settings = get_settings()
    return {
        "id": item.id,
        "announced_at": item.announced_at,
        "company": item.company,
        "brand": item.brand,
        "product_name": item.product_name,
        "nonconformity": item.nonconformity,
        "nonconformity_type": item.nonconformity_type,
        "batch_no": item.batch_no,
        "province": item.province,
        "district": item.district,
        "product_group": item.product_group,
        "matched_brand": item.brand_normalized in brands,
        "source_url": item.source_url or settings.ANNOUNCEMENTS_SOURCE_URL,
        "imported_at": imported_at,
    }


@router.get("")
async def list_announcements(
    current_user: _User,
    db: _Db,
    q: str | None = Query(default=None, max_length=100),
    mine: bool = False,
    date_from: date | None = None,
    date_to: date | None = None,
    product_group: str | None = Query(default=None, max_length=200),
    province: str | None = Query(default=None, max_length=100),
    page: int = Query(1, ge=1),
) -> dict[str, Any]:
    if q is not None and q.strip() and len(q.strip()) < 2:
        raise AppException(422, "VALIDATION_ERROR", "errors.search_min_2", field="q")
    settings = get_settings()
    batch = await last_import(db)
    brands = await user_brands(db, current_user)

    query = select(Announcement)
    if q and q.strip():
        query = query.where(Announcement.search_text.like(f"%{normalize_tr(q)}%"))
    if date_from:
        query = query.where(Announcement.announced_at >= date_from)
    if date_to:
        query = query.where(Announcement.announced_at <= date_to)
    if product_group and product_group.strip():
        query = query.where(Announcement.product_group.ilike(f"%{product_group.strip()}%"))
    if province and province.strip():
        query = query.where(Announcement.province.ilike(f"%{province.strip()}%"))
    if mine:
        query = query.where(Announcement.brand_normalized.in_(brands or {""}))

    params = PageParams(page=page, page_size=PAGE_SIZE)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        await db.execute(
            query.order_by(Announcement.announced_at.desc(), Announcement.id.desc())
            .offset((page - 1) * PAGE_SIZE)
            .limit(PAGE_SIZE)
        )
    ).scalars().all()
    imported_at = batch.imported_at if batch else None
    body = paginate([_out(a, brands, imported_at) for a in rows], total, params)
    body.update(
        last_import_at=imported_at,
        source_url=settings.ANNOUNCEMENTS_SOURCE_URL,
        source_name=t("announcements.source_name"),
        has_brands=bool(brands),
        is_demo=bool(batch and batch.file_name == "ornek_duyurular.csv" and batch.imported_by is None),
    )
    return body


@router.get("/brand-matches")
async def brand_matches(
    current_user: _User,
    db: _Db,
    brand: str = Query(min_length=1, max_length=200),
) -> dict[str, Any]:
    """FR-4.10.8: uyum sonucu değişmez; yalnızca sayı ve parti notu döner."""
    batch = await last_import(db)
    if batch and batch.file_name == "ornek_duyurular.csv" and batch.imported_by is None:
        return {"count": 0, "note": None}
    count = await brand_match_count(db, brand)
    return {"count": count, "note": t("announcements.batch_note") if count else None}


@router.get("/{announcement_id}")
async def get_announcement(announcement_id: int, current_user: _User, db: _Db) -> dict[str, Any]:
    item = await db.get(Announcement, announcement_id)
    if item is None:
        raise AppException(404, "NOT_FOUND", "errors.announcement_not_found")
    batch = await last_import(db)
    brands = await user_brands(db, current_user)
    return _out(item, brands, batch.imported_at if batch else None)
