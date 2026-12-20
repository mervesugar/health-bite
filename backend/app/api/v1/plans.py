# backend/app/api/v1/plans.py — FR-4.8.1–4.8.9, BR-5.5.13, NFR-5.2.4, NFR-5.3.10
"""Haftalık plan ve alışveriş listesi (/api/v1/plans) — yalnızca KULLANICI.

POST /                         FR-4.8.1–4.8.4, 4.8.7: plan üretir (10/dk, LLM 30 sn).
GET  /latest                   FR-4.8.9: son plan (yoksa null).
POST /meals/{id}/regenerate    FR-4.8.5: tek öğünü yeniler (en çok 3 deneme).
GET/POST /shopping-list, PATCH/DELETE /shopping-list/{id}   FR-4.8.7–4.8.8.
BR-5.5.13 / NFR-5.2.4: plandaki her tarif uyum motorundan geçmiştir; reddedilen tarif
hiçbir yanıtta yer almaz. Yanıtta "Bu plan bir taslaktır" ibaresi bulunur.
"""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppException
from app.core.i18n import t
from app.core.rate_limit import rate_limit_ocr_llm
from app.core.security import require_role
from app.db.session import get_db
from app.integrations.llm import LLMClient, get_llm_client
from app.models.plan import PlanMeal, Recipe, ShoppingItem, ShoppingList, WeeklyPlan, plan_profiles
from app.models.user import Role, User
from app.schemas.plan import (
    PlanCreateRequest,
    PlanLLM,
    ShoppingItemCreate,
    ShoppingItemPatch,
)
from app.schemas.profile import today_istanbul
from app.services.compat_service import load_profiles, require_consent
from app.services.llm_guard import guarded
from app.services.plans import (
    MAX_ATTEMPTS,
    PLAN_SYSTEM,
    SLOTS,
    avoid_terms,
    build_context,
    build_plan_output,
    delete_user_plans,
    evaluate_recipe,
    is_rejected,
    local_plan,
    missing_ingredients,
    new_scan_id,
    plan_prompt,
    regenerate_recipe,
    store_meal,
)

router = APIRouter(prefix="/plans", tags=["plans"])

_User = Annotated[User, Depends(require_role(Role.KULLANICI))]
_Db = Annotated[AsyncSession, Depends(get_db)]
_Llm = Annotated[LLMClient, Depends(get_llm_client)]


async def _latest_plan(db: AsyncSession, user: User) -> WeeklyPlan | None:
    return (await db.execute(
        select(WeeklyPlan).where(WeeklyPlan.user_id == user.id)
        .order_by(WeeklyPlan.created_at.desc(), WeeklyPlan.id.desc()).limit(1)
    )).scalar_one_or_none()


async def _plan_profiles(db: AsyncSession, user: User, plan: WeeklyPlan):
    ids = (await db.execute(select(plan_profiles.c.profile_id).where(
        plan_profiles.c.plan_id == plan.id))).scalars().all()
    return await load_profiles(db, user, list(ids) or None)


async def _user_list(db: AsyncSession, user: User) -> ShoppingList:
    current = (await db.execute(
        select(ShoppingList).where(ShoppingList.user_id == user.id)
        .order_by(ShoppingList.created_at.desc(), ShoppingList.id.desc()).limit(1)
    )).scalar_one_or_none()
    if current is None:
        current = ShoppingList(user_id=user.id)
        db.add(current)
        await db.flush()
    return current


async def _add_items(db: AsyncSession, shopping: ShoppingList, names: list[str]) -> None:
    existing = {n.casefold() for n in (await db.execute(
        select(ShoppingItem.name).where(ShoppingItem.list_id == shopping.id))).scalars().all()}
    for name in names:
        if name.casefold() not in existing:
            db.add(ShoppingItem(list_id=shopping.id, name=name[:200]))
            existing.add(name.casefold())


@router.get("/latest")
async def latest(current_user: _User, db: _Db) -> Any:
    plan = await _latest_plan(db, current_user)
    return jsonable_encoder(await build_plan_output(db, plan)) if plan else None


@router.post("", status_code=201)
@rate_limit_ocr_llm()
async def create_plan(
    request: Request, payload: PlanCreateRequest, current_user: _User, db: _Db, llm: _Llm
) -> dict[str, Any]:
    profiles = await load_profiles(db, current_user, payload.profile_ids or None)
    if not profiles:
        raise AppException(422, "VALIDATION_ERROR", "errors.profile_required", field="profile_ids")
    today = today_istanbul()
    ctx = await build_context(db, current_user, profiles, today)
    without_health = [p.name for p in profiles if not ctx.health.get(p.id)]
    if without_health and not payload.confirm_without_health:
        # 4.8.2 A: sağlık bilgisi olmayan üye için kullanıcı onayı istenir.
        raise AppException(409, "HEALTH_INFO_MISSING", "errors.plan_health_missing",
                           message_kwargs={"names": ", ".join(without_health)},
                           extra={"profiles_without_health": without_health})

    forbidden = [current_user.email, *[p.name for p in profiles]]
    if get_settings().PRESENTATION_MODE:
        await require_consent(db, current_user)
        draft = local_plan(ctx)
    else:
        draft = await guarded(llm.complete_json(
            system=PLAN_SYSTEM, user=plan_prompt(ctx), schema=PlanLLM, user_id=current_user.id,
            forbidden_values=forbidden, use_cache=False,
        ))

    await delete_user_plans(db, current_user.id)
    plan = WeeklyPlan(user_id=current_user.id, start_date=today,
                      no_receipt_data=not ctx.receipt_items)
    db.add(plan)
    await db.flush()
    await db.execute(insert(plan_profiles), [{"plan_id": plan.id, "profile_id": p.id}
                                             for p in profiles])
    scan_id = new_scan_id()
    all_ingredients: list[str] = []
    for day in sorted(draft.gunler, key=lambda d: d.gun):
        for item in sorted(day.ogunler, key=lambda m: SLOTS.index(m.ogun)):
            meal = PlanMeal(plan_id=plan.id, day_index=day.gun - 1, slot=item.ogun, attempts=1)
            evaluations = evaluate_recipe(ctx, item.malzemeler)
            recipe = item
            if is_rejected(evaluations):
                # FR-4.8.4: ilk tarif reddedildi; en çok 2 yeni deneme (toplam 3).
                recipe, evaluations, used = await regenerate_recipe(
                    llm, ctx, current_user, item.ogun, avoid_terms(evaluations), forbidden,
                    MAX_ATTEMPTS - 1,
                )
                meal.attempts += used
            db.add(meal)
            await db.flush()
            await store_meal(db, ctx, meal, recipe, evaluations, scan_id)
            if recipe is not None:
                all_ingredients.extend(recipe.malzemeler)

    shopping = ShoppingList(user_id=current_user.id, plan_id=plan.id)
    db.add(shopping)
    await db.flush()
    await _add_items(db, shopping, missing_ingredients(all_ingredients, ctx.receipt_items))
    await db.commit()
    await db.refresh(plan)
    return jsonable_encoder(await build_plan_output(db, plan))


@router.post("/meals/{meal_id}/regenerate")
@rate_limit_ocr_llm()
async def regenerate_meal(
    request: Request, meal_id: int, current_user: _User, db: _Db, llm: _Llm
) -> dict[str, Any]:
    meal = await db.get(PlanMeal, meal_id)
    plan = await db.get(WeeklyPlan, meal.plan_id) if meal else None
    if meal is None or plan is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    if plan.user_id != current_user.id:
        raise AppException(403, "FORBIDDEN", "errors.forbidden")
    if get_settings().PRESENTATION_MODE:
        await require_consent(db, current_user)
    profiles = await _plan_profiles(db, current_user, plan)
    ctx = await build_context(db, current_user, profiles, plan.start_date)
    old_recipe_id = meal.recipe_id
    avoid: list[str] = []
    if old_recipe_id:
        old = await db.get(Recipe, old_recipe_id)
        avoid = [old.name] if old else []
    forbidden = [current_user.email, *[p.name for p in profiles]]
    recipe, evaluations, used = await regenerate_recipe(
        llm, ctx, current_user, meal.slot, avoid, forbidden, MAX_ATTEMPTS)
    meal.attempts = used
    await store_meal(db, ctx, meal, recipe, evaluations, new_scan_id())
    if old_recipe_id:
        old = await db.get(Recipe, old_recipe_id)
        if old is not None:
            await db.delete(old)
    if recipe is not None:
        shopping = (await db.execute(select(ShoppingList).where(
            ShoppingList.plan_id == plan.id))).scalar_one_or_none()
        if shopping is not None:
            await _add_items(db, shopping, missing_ingredients(recipe.malzemeler,
                                                               ctx.receipt_items))
    await db.commit()
    return jsonable_encoder(await build_plan_output(db, plan))


def _item_out(item: ShoppingItem) -> dict[str, Any]:
    return {"id": item.id, "name": item.name, "checked": item.checked}


async def _own_item(db: AsyncSession, user: User, item_id: int) -> ShoppingItem:
    item = await db.get(ShoppingItem, item_id)
    shopping = await db.get(ShoppingList, item.list_id) if item else None
    if item is None or shopping is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    if shopping.user_id != user.id:
        raise AppException(403, "FORBIDDEN", "errors.forbidden")
    return item


@router.get("/shopping-list")
async def shopping_list(current_user: _User, db: _Db) -> dict[str, Any]:
    shopping = await _user_list(db, current_user)
    await db.commit()
    items = (await db.execute(select(ShoppingItem).where(ShoppingItem.list_id == shopping.id)
                              .order_by(ShoppingItem.checked, ShoppingItem.id))).scalars().all()
    return {"items": [_item_out(i) for i in items]}


@router.post("/shopping-list", status_code=201)
async def add_item(payload: ShoppingItemCreate, current_user: _User, db: _Db) -> dict[str, Any]:
    name = payload.name.strip()
    if not name:
        raise AppException(422, "VALIDATION_ERROR", "errors.required", field="name")
    shopping = await _user_list(db, current_user)
    item = ShoppingItem(list_id=shopping.id, name=name[:200])
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return _item_out(item)


@router.patch("/shopping-list/{item_id}")
async def update_item(
    item_id: int, payload: ShoppingItemPatch, current_user: _User, db: _Db
) -> dict[str, Any]:
    item = await _own_item(db, current_user, item_id)
    item.checked = payload.checked
    await db.commit()
    await db.refresh(item)
    return _item_out(item)


@router.delete("/shopping-list/{item_id}")
async def delete_item(item_id: int, current_user: _User, db: _Db) -> dict[str, str]:
    item = await _own_item(db, current_user, item_id)
    await db.delete(item)
    await db.commit()
    return {"message": t("plans.item_deleted")}
