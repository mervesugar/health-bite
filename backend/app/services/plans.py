# backend/app/services/plans.py — FR-4.8.1–4.8.9, BR-5.5.13, NFR-5.2.4, NFR-5.3.12
"""Haftalık plan üretimi.

1. FR-4.8.2: son 30 günün fiş ürünleri malzeme listesi olarak, seçili üyelerin sağlık
   bilgisi yalnızca anonim etiket olarak LLM'e gider (NFR-5.3.12).
2. FR-4.8.3 / NFR-5.2.4: her tarifin malzemeleri uyum motorunda değerlendirilir; bir üye için
   "uygun değil" alan tarif plana EKLENMEZ ve hiçbir tabloya yazılmaz.
3. FR-4.8.4: reddedilen öğün için en çok 3 deneme; sonra "Uygun tarif bulunamadı".
4. FR-4.8.7: fişlerde olmayan malzemeler alışveriş listesine girer.
5. FR-4.8.9: kullanıcının yalnızca en son planı saklanır.
"""
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.compat.engine import Evaluation, HealthItem, Level, Rule, evaluate_profiles
from app.core.config import get_settings
from app.core.i18n import t
from app.core.text import normalize_tr
from app.integrations.anonymizer import build_anonymous_labels
from app.integrations.llm import LLMClient
from app.models.compat import CompatResult, SubjectType
from app.models.plan import (
    PlanMeal,
    Recipe,
    ShoppingItem,
    ShoppingList,
    WeeklyPlan,
    plan_profiles,
)
from app.models.product import Product
from app.models.profile import Profile
from app.models.receipt import Receipt, ReceiptLine, ReceiptStatus
from app.models.user import User
from app.schemas.plan import DayLLM, MealLLM, PlanLLM, RecipeLLM
from app.services.compat_service import (
    LEVEL_TO_DB,
    ingredients_subject,
    load_active_rules,
    load_health_items,
    serialize_reason,
)
from app.services.consent import get_active_health_consent
from app.services.llm_guard import guarded
from app.services.receipts import name_tokens

MAX_ATTEMPTS = 3  # FR-4.8.4
RECEIPT_WINDOW_DAYS = 30  # FR-4.8.2
SLOTS = ("KAHVALTI", "OGLE", "AKSAM")

PLAN_SYSTEM = (
    "Sen bir aile yemek planı yardımcısısın. Türk mutfağına uygun, sade ve ekonomik tarifler "
    "öner. Tanı, tedavi veya ilaç bilgisi verme. Malzemeleri Türkçe, sade adlarla yaz "
    "(ör. \"süt\", \"buğday unu\", \"yumurta\"); her malzeme ayrı bir öğe olsun. "
    "Yalnızca istenen JSON nesnesini döndür."
)


@dataclass
class PlanContext:
    profiles: list[Profile]
    health: dict[int, list[HealthItem]]
    labels: list[str]
    receipt_items: list[str]
    rules: list[Rule]


async def receipt_items(db: AsyncSession, user: User, today: date) -> list[str]:
    """FR-4.8.2: son 30 günün onaylı fişlerindeki ürün adları (eşleşen ürün adı öncelikli)."""
    since = today - timedelta(days=RECEIPT_WINDOW_DAYS)
    rows = (
        await db.execute(
            select(ReceiptLine.read_name, Product.name)
            .join(Receipt, Receipt.id == ReceiptLine.receipt_id)
            .join(Product, Product.id == ReceiptLine.product_id, isouter=True)
            .where(Receipt.user_id == user.id, Receipt.status == ReceiptStatus.ONAYLANDI,
                   Receipt.uploaded_at >= datetime.combine(since, datetime.min.time(), UTC))
        )
    ).all()
    names: list[str] = []
    for read_name, product_name in rows:
        name = (product_name or read_name or "").strip()
        if name and name.casefold() not in {n.casefold() for n in names}:
            names.append(name)
    return names[:60]


async def build_context(
    db: AsyncSession, user: User, profiles: list[Profile], today: date
) -> PlanContext:
    consent = await get_active_health_consent(db, user.id)
    health = await load_health_items(db, profiles) if consent else {p.id: [] for p in profiles}
    pairs = [(item.kind, item.value) for items in health.values() for item in items]
    return PlanContext(
        profiles=profiles,
        health=health,
        labels=build_anonymous_labels(pairs),
        receipt_items=await receipt_items(db, user, today),
        rules=await load_active_rules(db),
    )


def evaluate_recipe(ctx: PlanContext, ingredients: Sequence[str]) -> dict[int, Evaluation]:
    return evaluate_profiles(ingredients_subject(ingredients), ctx.health, ctx.rules)


def is_rejected(evaluations: dict[int, Evaluation]) -> bool:
    """FR-4.8.3: üyelerden biri için "uygun değil" → tarif reddedilir."""
    return any(e.result == Level.UYGUN_DEGIL for e in evaluations.values())


def local_recipes(ctx: PlanContext, slot: str) -> list[RecipeLLM]:
    """FR-4.8.2: sunumda fişle eşleşen malzemeli tariflere öncelik ver."""
    tokens = set(name_tokens(" ".join(ctx.receipt_items)))
    recipes = []
    for index in range(7):
        key = f"plans.{slot}_{index}"
        title, items, steps = t(key).split("|")
        recipes.append(RecipeLLM(tarif_adi=title, malzemeler=items.split(","),
                                 adimlar=steps.split(";")))
    return sorted(recipes, key=lambda r: len(tokens.intersection(
        name_tokens(" ".join(r.malzemeler)))), reverse=True)


def local_plan(ctx: PlanContext) -> PlanLLM:
    """FR-4.8.1: aday tarifler kayıt öncesinde normal uyum denetiminden geçer."""
    menus = {slot: local_recipes(ctx, slot) for slot in SLOTS}
    return PlanLLM(gunler=[
        DayLLM(gun=i + 1, ogunler=[
            MealLLM(ogun=slot, **menus[slot][i].model_dump()) for slot in SLOTS
        ]) for i in range(7)
    ])


def plan_prompt(ctx: PlanContext) -> str:
    items = ", ".join(ctx.receipt_items) if ctx.receipt_items else t("plans.no_items")
    labels = ", ".join(ctx.labels) if ctx.labels else t("chat.no_labels")
    return (
        f"Evdeki/alınan ürünler: {items}.\nAile için dikkat edilecekler: {labels}.\n"
        "7 günlük, her gün kahvaltı (KAHVALTI), öğle (OGLE) ve akşam (AKSAM) öğünlerinden "
        "oluşan plan hazırla. Şu biçimde döndür: "
        '{"gunler": [{"gun": 1, "ogunler": [{"ogun": "KAHVALTI", "tarif_adi": string, '
        '"malzemeler": [string], "adimlar": [string]}, ...]}, ...]}'
    )


def _recipe_prompt(ctx: PlanContext, slot: str, avoid: Sequence[str]) -> str:
    labels = ", ".join(ctx.labels) if ctx.labels else t("chat.no_labels")
    avoided = ", ".join(sorted(set(avoid))) if avoid else "-"
    items = ", ".join(ctx.receipt_items) if ctx.receipt_items else t("plans.no_items")
    return (
        f"Öğün: {slot}. Evdeki ürünler: {items}. Aile için dikkat edilecekler: {labels}. "
        f"Şu malzemeleri KULLANMA: {avoided}. Tek bir tarif döndür: "
        '{"tarif_adi": string, "malzemeler": [string], "adimlar": [string]}'
    )


def avoid_terms(evaluations: dict[int, Evaluation]) -> list[str]:
    return [r.ingredient for e in evaluations.values() for r in e.reasons
            if r.level == Level.UYGUN_DEGIL]


async def regenerate_recipe(
    llm: LLMClient, ctx: PlanContext, user: User, slot: str, avoid: list[str],
    forbidden: list[str], attempts_left: int,
) -> tuple[RecipeLLM | None, dict[int, Evaluation] | None, int]:
    """FR-4.8.4: uygun tarif bulunana kadar en çok attempts_left kez yeni tarif ister."""
    used = 0
    if get_settings().PRESENTATION_MODE:
        for item in local_recipes(ctx, slot):
            if item.tarif_adi in avoid or used >= attempts_left:
                continue
            used += 1
            evaluations = evaluate_recipe(ctx, item.malzemeler)
            if not is_rejected(evaluations):
                return item, evaluations, used
        return None, None, used
    while used < attempts_left:
        used += 1
        recipe = await guarded(llm.complete_json(
            system=PLAN_SYSTEM, user=_recipe_prompt(ctx, slot, avoid), schema=RecipeLLM,
            user_id=user.id, forbidden_values=forbidden, use_cache=False,
        ))
        evaluations = evaluate_recipe(ctx, recipe.malzemeler)
        if not is_rejected(evaluations):
            return recipe, evaluations, used
        avoid = avoid + avoid_terms(evaluations)
    return None, None, used


def _profile_results(ctx: PlanContext, evaluations: dict[int, Evaluation]) -> list[dict]:
    return [
        {"profile_id": p.id, "profile_name": p.name,
         "result": LEVEL_TO_DB[evaluations[p.id].result]
         if evaluations[p.id].result is not None else None}
        for p in ctx.profiles
    ]


async def store_meal(
    db: AsyncSession, ctx: PlanContext, meal: PlanMeal, recipe: RecipeLLM | None,
    evaluations: dict[int, Evaluation] | None, scan_id: str,
) -> None:
    """Yalnızca uyum motorundan geçmiş tarif yazılır (NFR-5.2.4)."""
    if recipe is None or evaluations is None:
        meal.recipe_id = None
        meal.result = None
        meal.profile_results = []
        return
    if is_rejected(evaluations):
        # NFR-5.2.4: reddedilen tarif hiçbir koşulda yazılmaz (savunma hattı).
        raise RuntimeError("reddedilen tarif kaydedilemez")
    stored = Recipe(name=recipe.tarif_adi.strip()[:200],
                    ingredients=[i.strip()[:100] for i in recipe.malzemeler if i.strip()],
                    steps=[s.strip()[:500] for s in recipe.adimlar if s.strip()])
    db.add(stored)
    await db.flush()
    meal.recipe_id = stored.id
    worst = max((e.result for e in evaluations.values() if e.result is not None), default=None)
    meal.result = LEVEL_TO_DB[worst] if worst is not None else None
    meal.profile_results = _profile_results(ctx, evaluations)
    for profile in ctx.profiles:
        evaluation = evaluations[profile.id]
        if evaluation.result is None:
            continue
        db.add(CompatResult(
            profile_id=profile.id, scan_id=scan_id, subject_type=SubjectType.TARIF,
            subject_id=stored.id, subject_name=stored.name,
            result=LEVEL_TO_DB[evaluation.result],
            reasons=[serialize_reason(r) for r in evaluation.reasons],
            rule_versions=evaluation.rule_versions,
        ))


async def delete_user_plans(db: AsyncSession, user_id: int) -> None:
    """FR-4.8.9: yalnızca son plan saklanır; eski planlar, tarifleri ve listeleri silinir."""
    plan_ids = (await db.execute(select(WeeklyPlan.id).where(WeeklyPlan.user_id == user_id))
                ).scalars().all()
    if not plan_ids:
        return
    recipe_ids = (await db.execute(select(PlanMeal.recipe_id).where(
        PlanMeal.plan_id.in_(plan_ids), PlanMeal.recipe_id.is_not(None)))).scalars().all()
    if recipe_ids:
        await db.execute(delete(CompatResult).where(
            CompatResult.subject_type == SubjectType.TARIF,
            CompatResult.subject_id.in_(recipe_ids)))
    list_ids = (await db.execute(select(ShoppingList.id).where(
        ShoppingList.plan_id.in_(plan_ids)))).scalars().all()
    if list_ids:
        await db.execute(delete(ShoppingItem).where(ShoppingItem.list_id.in_(list_ids)))
        await db.execute(delete(ShoppingList).where(ShoppingList.id.in_(list_ids)))
    await db.execute(delete(PlanMeal).where(PlanMeal.plan_id.in_(plan_ids)))
    await db.execute(delete(plan_profiles).where(plan_profiles.c.plan_id.in_(plan_ids)))
    await db.execute(delete(WeeklyPlan).where(WeeklyPlan.id.in_(plan_ids)))
    if recipe_ids:
        await db.execute(delete(Recipe).where(Recipe.id.in_(recipe_ids)))


def missing_ingredients(ingredients: Sequence[str], receipt_names: Sequence[str]) -> list[str]:
    """FR-4.8.7: fiş ürünlerinde geçmeyen malzemeler (aksansız, kısaltma toleranslı)."""
    receipt_tokens = {tok for name in receipt_names for tok in name_tokens(name)}
    missing: list[str] = []
    for ingredient in ingredients:
        tokens = name_tokens(ingredient) or [normalize_tr(ingredient)]
        present = any(
            any(r.startswith(tok[:5]) or tok.startswith(r[:5]) for r in receipt_tokens)
            for tok in tokens
        )
        if not present and ingredient.casefold() not in {m.casefold() for m in missing}:
            missing.append(ingredient)
    return missing


async def build_plan_output(db: AsyncSession, plan: WeeklyPlan) -> dict[str, Any]:
    profile_ids = (await db.execute(select(plan_profiles.c.profile_id).where(
        plan_profiles.c.plan_id == plan.id))).scalars().all()
    meals = (await db.execute(select(PlanMeal).where(PlanMeal.plan_id == plan.id)
                              .order_by(PlanMeal.day_index, PlanMeal.id))).scalars().all()
    recipe_ids = [m.recipe_id for m in meals if m.recipe_id]
    recipes = {r.id: r for r in (await db.execute(
        select(Recipe).where(Recipe.id.in_(recipe_ids)))).scalars().all()} if recipe_ids else {}
    days: list[dict[str, Any]] = []
    for day_index in range(7):
        day_meals = sorted((m for m in meals if m.day_index == day_index),
                           key=lambda m: SLOTS.index(m.slot))
        days.append({
            "day_index": day_index,
            "date": plan.start_date + timedelta(days=day_index),
            "meals": [
                {
                    "id": m.id,
                    "slot": m.slot,
                    "recipe_name": recipes[m.recipe_id].name if m.recipe_id else None,
                    "ingredients": recipes[m.recipe_id].ingredients if m.recipe_id else [],
                    "steps": recipes[m.recipe_id].steps if m.recipe_id else [],
                    "result": m.result,
                    "not_found": m.recipe_id is None,
                    "not_found_message": t("plans.not_found") if m.recipe_id is None else None,
                    "profiles": m.profile_results or [],
                }
                for m in day_meals
            ],
        })
    return {
        "id": plan.id,
        "created_at": plan.created_at,
        "start_date": plan.start_date,
        "profile_ids": list(profile_ids),
        "no_receipt_data": plan.no_receipt_data,
        "draft_note": (t("plans.local_note") if get_settings().PRESENTATION_MODE
                       else t("plans.draft_note")),
        "medical_disclaimer": t("compat.disclaimer"),
        "days": days,
    }


def new_scan_id() -> str:
    return uuid.uuid4().hex
