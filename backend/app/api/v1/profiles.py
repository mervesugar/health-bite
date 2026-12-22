# backend/app/api/v1/profiles.py — FR-4.1.7–4.1.15, BR-5.5.1, NFR-5.3.5, FR-4.13.3
"""Profil ve aile üyesi yönetimi uçları (/api/v1/profiles).

FR-4.1.7 profil kaydet/düzelt · FR-4.1.8 boy 30–250 cm, kilo 2–300 kg,
doğum tarihi ≤ bugün · FR-4.1.9 VKİ = kg / m² (1 ondalık) · FR-4.1.10 kilo
değişince önceki değeri tarihiyle geçmişe ekle · FR-4.1.11 kilo geçmişini
tek tek silme · FR-4.1.12 aile üyesi ekleme · FR-4.1.13 en çok 6 profil
(7.'de 409) · FR-4.1.14 beyan ve 18 yaş altı veli beyanı · FR-4.1.15 silmede
cascade · BR-5.5.1 / FR-4.13.3 / NFR-5.3.5: başka hesabın profiline her istek
403 döner ve içerik sızdırmaz; yalnızca KULLANICI rolü erişir.
"""
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.pagination import PageParams, paginate
from app.core.security import require_role
from app.db.session import get_db
from app.models.profile import Profile, WeightHistory
from app.models.user import Role, User
from app.schemas.profile import (
    MAX_PROFILES_PER_USER,
    ProfileCreate,
    ProfileOut,
    ProfileUpdate,
    WeightHistoryOut,
    calculate_bmi,
    validate_birth_date,
    validate_declarations,
    validate_height_cm,
    validate_name,
    validate_relation,
    validate_weight_kg,
)

router = APIRouter(prefix="/profiles", tags=["profiles"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]


async def _get_owned_profile(
    db: AsyncSession, profile_id: int, current_user: User
) -> Profile:
    """Profili yükler; yoksa 404, başka hesaba aitse içerik sızdırmadan 403 döner."""
    result = await db.execute(select(Profile).where(Profile.id == profile_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    if profile.user_id != current_user.id:
        # FR-4.13.3 / BR-5.5.1 / NFR-5.3.5: içerik sızdırmayan 403.
        raise AppException(403, "FORBIDDEN", "errors.forbidden")
    return profile


# --- FR-4.1.7, FR-4.1.12, BR-5.5.1, CI-3.4.4 ---
@router.get("")
async def list_profiles(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
    params: PageParams = Depends(),
) -> dict[str, Any]:
    """Kullanıcının kendi ve aile üyesi profillerini sayfalı olarak listeler."""
    total_result = await db.execute(
        select(func.count()).select_from(Profile).where(Profile.user_id == current_user.id)
    )
    total = int(total_result.scalar_one())

    offset = (params.page - 1) * params.page_size
    rows_result = await db.execute(
        select(Profile)
        .where(Profile.user_id == current_user.id)
        .order_by(Profile.is_owner.desc(), Profile.id.asc())
        .offset(offset)
        .limit(params.page_size)
    )
    items = [ProfileOut.from_model(p).model_dump() for p in rows_result.scalars().all()]
    return paginate(items, total, params)


# --- FR-4.1.7–4.1.9, FR-4.1.12–4.1.14, BR-5.5.1 ---
@router.post("", status_code=201, response_model=ProfileOut)
async def create_profile(
    payload: ProfileCreate,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProfileOut:
    """Hesap sahibi veya aile üyesi profili oluşturur."""
    name = validate_name(payload.name)
    birth_date = validate_birth_date(payload.birth_date)
    height_cm = validate_height_cm(payload.height_cm)
    weight_kg = validate_weight_kg(payload.weight_kg)
    relation = validate_relation(payload.relation, required=not payload.is_owner)
    validate_declarations(
        is_owner=payload.is_owner,
        birth_date=birth_date,
        declaration_given=payload.declaration_given,
        guardian_declaration_given=payload.guardian_declaration_given,
    )

    # FR-4.1.13 / A6: hesap sahibi dahil en çok 6 profil.
    count_result = await db.execute(
        select(func.count()).select_from(Profile).where(Profile.user_id == current_user.id)
    )
    if int(count_result.scalar_one()) >= MAX_PROFILES_PER_USER:
        raise AppException(409, "PROFILE_LIMIT_EXCEEDED", "errors.profile_limit_exceeded")

    if payload.is_owner:
        owner_exists = await db.execute(
            select(Profile.id).where(
                Profile.user_id == current_user.id, Profile.is_owner.is_(True)
            )
        )
        if owner_exists.scalar_one_or_none() is not None:
            raise AppException(409, "OWNER_PROFILE_EXISTS", "errors.owner_profile_exists")

    profile = Profile(
        user_id=current_user.id,
        name=name,
        birth_date=birth_date,
        relation=relation,
        height_cm=height_cm,
        measured_at=datetime.now(UTC),
        weight_kg=weight_kg,
        bmi=calculate_bmi(height_cm, weight_kg),
        is_owner=payload.is_owner,
        declaration_given=payload.declaration_given,
        guardian_declaration_given=payload.guardian_declaration_given,
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return ProfileOut.from_model(profile)


# --- FR-4.1.7, BR-5.5.1, FR-4.13.3 ---
@router.get("/{profile_id}", response_model=ProfileOut)
async def get_profile(
    profile_id: int,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProfileOut:
    """Kullanıcıya ait tek bir profili döner (başka hesaba aitse 403)."""
    profile = await _get_owned_profile(db, profile_id, current_user)
    return ProfileOut.from_model(profile)


# --- FR-4.1.7–4.1.10, FR-4.1.14–4.1.15, BR-5.5.1, A8 ---
@router.patch("/{profile_id}", response_model=ProfileOut)
async def update_profile(
    profile_id: int,
    payload: ProfileUpdate,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProfileOut:
    """Profili günceller; kilo değişirse önceki değeri tarihiyle geçmişe ekler."""
    profile = await _get_owned_profile(db, profile_id, current_user)
    fields = payload.model_fields_set

    new_name = validate_name(payload.name) if "name" in fields else profile.name
    new_birth_date = (
        validate_birth_date(payload.birth_date) if "birth_date" in fields else profile.birth_date
    )
    new_height = (
        validate_height_cm(payload.height_cm) if "height_cm" in fields else profile.height_cm
    )
    new_weight = (
        validate_weight_kg(payload.weight_kg) if "weight_kg" in fields else profile.weight_kg
    )
    new_relation = (
        validate_relation(payload.relation, required=not profile.is_owner)
        if "relation" in fields
        else profile.relation
    )
    new_declaration = (
        bool(payload.declaration_given)
        if "declaration_given" in fields and payload.declaration_given is not None
        else profile.declaration_given
    )
    if "declaration_given" in fields and payload.declaration_given is None:
        new_declaration = False

    new_guardian_declaration = (
        bool(payload.guardian_declaration_given)
        if "guardian_declaration_given" in fields and payload.guardian_declaration_given is not None
        else profile.guardian_declaration_given
    )
    if "guardian_declaration_given" in fields and payload.guardian_declaration_given is None:
        new_guardian_declaration = False

    validate_declarations(
        is_owner=profile.is_owner,
        birth_date=new_birth_date,
        declaration_given=new_declaration,
        guardian_declaration_given=new_guardian_declaration,
    )

    # FR-4.1.10 / A8: kilo değiştiğinde önceki değer (ve VKİ) tarihiyle geçmişe yazılır.
    if new_weight != profile.weight_kg:
        db.add(
            WeightHistory(
                profile_id=profile.id,
                recorded_at=profile.measured_at or profile.updated_at,
                weight_kg=profile.weight_kg,
                bmi=profile.bmi,
            )
        )

        profile.measured_at = datetime.now(UTC)

    profile.name = new_name
    profile.birth_date = new_birth_date
    profile.relation = new_relation
    profile.height_cm = new_height
    profile.weight_kg = new_weight
    profile.bmi = calculate_bmi(new_height, new_weight)
    profile.declaration_given = new_declaration
    profile.guardian_declaration_given = new_guardian_declaration

    await db.commit()
    await db.refresh(profile)
    return ProfileOut.from_model(profile)


# --- FR-4.1.15, BR-5.5.1, FR-4.13.3 ---
@router.delete("/{profile_id}")
async def delete_profile(
    profile_id: int,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Profili ve ilişkili kilo geçmişini (cascade ile sağlık/uyum kayıtlarını) siler."""
    profile = await _get_owned_profile(db, profile_id, current_user)
    await db.delete(profile)
    await db.commit()
    return {"message": t("profiles.deleted")}


# --- FR-4.1.10, BR-5.5.1, CI-3.4.4 ---
@router.get("/{profile_id}/weights")
async def list_weight_history(
    profile_id: int,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
    params: PageParams = Depends(),
) -> dict[str, Any]:
    """Profilin kilo ve VKİ geçmişini sayfalı (kronolojik) döner."""
    await _get_owned_profile(db, profile_id, current_user)

    total_result = await db.execute(
        select(func.count())
        .select_from(WeightHistory)
        .where(WeightHistory.profile_id == profile_id)
    )
    total = int(total_result.scalar_one())

    offset = (params.page - 1) * params.page_size
    rows_result = await db.execute(
        select(WeightHistory)
        .where(WeightHistory.profile_id == profile_id)
        .order_by(WeightHistory.recorded_at.asc(), WeightHistory.id.asc())
        .offset(offset)
        .limit(params.page_size)
    )
    items = [WeightHistoryOut.model_validate(w).model_dump() for w in rows_result.scalars().all()]
    return paginate(items, total, params)


# --- FR-4.1.11, BR-5.5.1, FR-4.13.3 ---
@router.delete("/{profile_id}/weights/{weight_id}")
async def delete_weight_history_entry(
    profile_id: int,
    weight_id: int,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Tek bir kilo geçmişi kaydını siler."""
    await _get_owned_profile(db, profile_id, current_user)

    result = await db.execute(
        select(WeightHistory).where(
            WeightHistory.id == weight_id, WeightHistory.profile_id == profile_id
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    await db.delete(entry)
    await db.commit()
    return {"message": t("profiles.weight_deleted")}
