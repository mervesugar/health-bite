# backend/app/services/derived_data.py — NFR-5.3.14, FR-4.9.4–4.9.5, FR-4.9.8, BR-5.5.18
"""Sağlık verisinden türetilen sonuçların temizlenmesi.

Sağlık verisi silindiğinde veya açık rıza geri çekildiğinde, o veriden üretilmiş uyum
sonuçları da silinir: compat_results satırları, fiş satırlarının sonuç düzeyi ve plan
öğünlerindeki üye sonuçları. Fiş tutarları ve tarifler (sağlık verisi içermez) korunur.
"""
from collections.abc import Sequence

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.compat import CompatResult
from app.models.plan import PlanMeal, WeeklyPlan
from app.models.receipt import Receipt, ReceiptLine

_ORDER = {"UYGUN": 0, "DIKKAT": 1, "UYGUN_DEGIL": 2}


async def purge_derived_results(
    db: AsyncSession, user_id: int, profile_ids: Sequence[int]
) -> None:
    ids = list(profile_ids)
    if not ids:
        return
    await db.execute(delete(CompatResult).where(CompatResult.profile_id.in_(ids)))
    # Fiş satırı sonucu üyeler arası en kötü sonuçtur; üye bazında ayrıştırılamadığından
    # kullanıcının tüm fiş satırı sonuçları temizlenir (tutarlar korunur).
    receipt_ids = select(Receipt.id).where(Receipt.user_id == user_id)
    await db.execute(
        update(ReceiptLine).where(ReceiptLine.receipt_id.in_(receipt_ids)).values(result=None)
    )
    meals = (
        await db.execute(
            select(PlanMeal).join(WeeklyPlan, WeeklyPlan.id == PlanMeal.plan_id)
            .where(WeeklyPlan.user_id == user_id)
        )
    ).scalars().all()
    removed = set(ids)
    for meal in meals:
        kept = [item for item in (meal.profile_results or [])
                if item.get("profile_id") not in removed]
        meal.profile_results = kept
        levels = [item["result"] for item in kept if item.get("result")]
        meal.result = max(levels, key=_ORDER.__getitem__) if levels else None
