# backend/app/api/v1/compatibility.py — FR-4.5.1–4.5.11, BR-5.5.2, BR-5.5.4–5.5.9, NFR-5.2.1
"""Uyum değerlendirmesi uçları (/api/v1/compatibility).

POST /evaluate      FR-4.5.1–4.5.8, FR-4.5.11: profil başına sonuç; kural sürümleriyle kaydedilir.
GET  /alternatives  FR-4.5.9–4.5.10: aynı kategoriden tüm seçili üyelere UYGUN en çok 3 ürün.
Rıza yoksa 403 CONSENT_REQUIRED (4.5.2 A6). SISTEM_YONETICISI erişemez (NFR-5.3.6).
"""
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.compat.engine import Level, evaluate_profiles
from app.core.errors import AppException
from app.core.i18n import t
from app.core.security import require_role
from app.db.session import get_db
from app.models.compat import SubjectType
from app.models.product import Product, VerificationStatus
from app.models.user import Role, User
from app.schemas.compat import AlternativesResponse, EvaluateRequest, EvaluateResponse
from app.schemas.product import ProductOut
from app.services.announcements import brand_match_count
from app.services.compat_service import (
    evaluate_subject,
    ingredients_subject,
    load_active_rules,
    load_health_items,
    load_profiles,
    product_subject,
    require_consent,
    result_label,
)

router = APIRouter(prefix="/compatibility", tags=["compatibility"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]

MAX_ALTERNATIVES = 3
_ALTERNATIVE_CANDIDATES = 200


@router.post("/evaluate", response_model=EvaluateResponse)
async def evaluate(
    payload: EvaluateRequest,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EvaluateResponse:
    """FR-4.5.1–4.5.8, FR-4.5.11, BR-5.5.4–5.5.9."""
    product_out = None
    if payload.product_id is not None:
        product = await db.get(Product, payload.product_id)
        if product is None or product.verification_status == VerificationStatus.REDDEDILMIS:
            raise AppException(404, "NOT_FOUND", "errors.not_found", field="product_id")
        subject = product_subject(product)
        subject_type, subject_id, subject_name = SubjectType.URUN, product.id, product.name
        product_out = ProductOut.from_model(product).model_dump()
    else:
        subject = ingredients_subject(payload.ingredients or [])
        subject_type, subject_id, subject_name = SubjectType.YEMEK, None, None

    bundle = await evaluate_subject(
        db,
        current_user,
        subject,
        payload.profile_ids,
        subject_type=subject_type,
        subject_id=subject_id,
        subject_name=subject_name,
    )
    brand = product_out["brand"] if product_out else None
    count = await brand_match_count(db, brand) if brand else 0
    return EvaluateResponse(
        announcement={"count": count, "note": t("announcements.batch_note") if count else None},
        scan_id=bundle.scan_id,
        subject_name=subject_name,
        product=product_out,
        overall=bundle.overall,
        overall_label=result_label(bundle.overall),
        results=bundle.results,
        medical_disclaimer=t("compat.disclaimer"),
    )


@router.get("/alternatives", response_model=AlternativesResponse)
async def alternatives(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
    product_id: int = Query(),
    profile_ids: list[int] = Query(default_factory=list),
) -> AlternativesResponse:
    """FR-4.5.9–4.5.10: aynı OFF kategorisinden seçili tüm üyelere UYGUN en çok 3 ürün."""
    await require_consent(db, current_user)
    product = await db.get(Product, product_id)
    if product is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found", field="product_id")

    return await product_alternatives(db, current_user, product, profile_ids)


async def product_alternatives(
    db: AsyncSession, current_user: User, product: Product, profile_ids: list[int],
) -> AlternativesResponse:
    """FR-4.5.9, FR-4.7.7: ürün ekranı ve sohbet için ortak adaylar."""
    await require_consent(db, current_user)
    profiles = await load_profiles(db, current_user, profile_ids)
    health = await load_health_items(db, profiles)
    health = {pid: items for pid, items in health.items() if items}
    items: list[dict] = []
    if product.category and health:
        rules = await load_active_rules(db)
        candidates = (
            await db.execute(
                select(Product)
                .where(
                    Product.category == product.category,
                    Product.id != product.id,
                    Product.verification_status == VerificationStatus.DOGRULANMIS,
                )
                .order_by(Product.id.asc())
                .limit(_ALTERNATIVE_CANDIDATES)
            )
        ).scalars().all()
        for candidate in candidates:
            evaluations = evaluate_profiles(product_subject(candidate), health, rules)
            if all(e.result == Level.UYGUN for e in evaluations.values()):
                items.append(ProductOut.from_model(candidate).model_dump())
                if len(items) >= MAX_ALTERNATIVES:
                    break
    return AlternativesResponse(
        items=items,
        message=None if items else t("compat.no_alternative"),
        medical_disclaimer=t("compat.disclaimer"),
    )
