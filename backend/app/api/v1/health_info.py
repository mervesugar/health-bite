# backend/app/api/v1/health_info.py — FR-4.2.1–4.2.9, BR-5.5.1–5.5.2, NFR-5.3.6, NFR-5.3.8
"""Sağlık bilgisi ve ilaç kaydı uçları (/api/v1/health-info).

FR-4.2.1 / BR-5.5.2: tüm /health-info uçları aktif SAGLIK_ACIK_RIZA gerektirir;
yoksa 403 + code=CONSENT_REQUIRED döner.
NFR-5.3.6: SISTEM_YONETICISI rolü erişemez (403 FORBIDDEN).
NFR-5.3.11: 18 yaş altı profilde veli beyanı yoksa kayıt yapılmaz (422).
NFR-5.3.8: veriler AES-256-GCM ile şifreli saklanır, uygulama katmanında çözülür.
LR-6.2.5: Türk Gıda Kodeksi alerjen listesi.
FR-4.2.7: ilaçta doz bilgisi istenmez ve kabul edilmez.
"""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.consents import require_health_consent
from app.core.errors import AppException
from app.core.i18n import t
from app.core.pagination import PageParams, paginate
from app.core.security import require_role
from app.db.session import get_db
from app.models.consent import Consent
from app.models.health_record import HealthRecord, HealthRecordKind
from app.models.profile import Profile
from app.models.user import Role, User
from app.schemas.health_info import (
    MAX_HEALTH_VALUE_LEN,
    AllergenOptionOut,
    HealthInfoBatchCreate,
    HealthInfoBatchOut,
    HealthOptionsOut,
    HealthRecordOut,
    HealthTemplateOut,
)
from app.schemas.profile import ADULT_AGE, calculate_age
from app.services.health_catalog import (
    get_codex_allergens,
    get_profile_templates,
    load_rule_catalog,
    normalize_tr,
    resolve_codex_allergen,
)

router = APIRouter(prefix="/health-info", tags=["health_info"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]
_RequireConsent = Annotated[Consent, Depends(require_health_consent)]


async def _get_owned_profile(
    db: AsyncSession, profile_id: int, current_user: User
) -> Profile:
    """Profili yükler; yoksa 404, başka hesaba aitse içerik sızdırmadan 403 döner."""
    result = await db.execute(select(Profile).where(Profile.id == profile_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    if profile.user_id != current_user.id:
        raise AppException(403, "FORBIDDEN", "errors.forbidden")
    return profile


# --- FR-4.2.3, FR-4.2.4, FR-4.2.5, LR-6.2.5 ---
@router.get("/options", response_model=HealthOptionsOut)
async def get_health_options(
    current_user: _RequireKullanici,
    _consent: _RequireConsent,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthOptionsOut:
    """Alerjen (Türk Gıda Kodeksi), kronik hastalık ve etken madde listelerini döner."""
    catalog = await load_rule_catalog(db)
    allergens = [AllergenOptionOut(key=a.key, name=a.name) for a in get_codex_allergens()]
    return HealthOptionsOut(
        allergens=allergens,
        chronic_diseases=catalog.chronic_diseases,
        active_ingredients=catalog.active_ingredients,
    )


# --- FR-4.2.8 ---
@router.get("/templates", response_model=list[HealthTemplateOut])
async def list_health_templates(
    current_user: _RequireKullanici,
    _consent: _RequireConsent,
) -> list[HealthTemplateOut]:
    """Çölyak, laktoz intoleransı ve diyabet şablon önerilerini döner (kaydetmez)."""
    return [HealthTemplateOut.model_validate(item) for item in get_profile_templates()]


# --- FR-4.2.3–4.2.6, BR-5.5.1, CI-3.4.4, NFR-5.3.6 ---
@router.get("")
async def list_health_records(
    current_user: _RequireKullanici,
    _consent: _RequireConsent,
    db: Annotated[AsyncSession, Depends(get_db)],
    profile_id: int | None = Query(default=None),
    params: PageParams = Depends(),
) -> dict[str, Any]:
    """Kullanıcının (veya seçilen profilinin) şifresi çözülmüş sağlık kayıtlarını listeler."""
    if profile_id is not None:
        await _get_owned_profile(db, profile_id, current_user)
        base_filter = HealthRecord.profile_id == profile_id
        total_stmt = select(func.count()).select_from(HealthRecord).where(base_filter)
        rows_stmt = select(HealthRecord).where(base_filter)
    else:
        owned_filter = Profile.user_id == current_user.id
        total_stmt = (
            select(func.count())
            .select_from(HealthRecord)
            .join(Profile, HealthRecord.profile_id == Profile.id)
            .where(owned_filter)
        )
        rows_stmt = (
            select(HealthRecord)
            .join(Profile, HealthRecord.profile_id == Profile.id)
            .where(owned_filter)
        )

    total = int((await db.execute(total_stmt)).scalar_one())
    offset = (params.page - 1) * params.page_size
    rows_result = await db.execute(
        rows_stmt.order_by(HealthRecord.id.asc()).offset(offset).limit(params.page_size)
    )
    items = [
        HealthRecordOut.from_model(record).model_dump() for record in rows_result.scalars().all()
    ]
    return paginate(items, total, params)


# --- FR-4.2.1–4.2.8, BR-5.5.2, NFR-5.3.8, NFR-5.3.11 ---
@router.post("", status_code=201, response_model=HealthInfoBatchOut)
async def create_health_records(
    payload: HealthInfoBatchCreate,
    current_user: _RequireKullanici,
    _consent: _RequireConsent,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthInfoBatchOut:
    """Seçilen profil için alerji, kronik hastalık ve ilaç kayıtlarını şifreli kaydeder."""
    if not payload.records:
        # 4.2.2 A4: hiçbir seçim yapmadan kaydetmeye çalışılırsa kayıt yapılmaz.
        raise AppException(
            422, "VALIDATION_ERROR", "errors.health_selection_required", field="records"
        )

    profile = await _get_owned_profile(db, payload.profile_id, current_user)

    # BR-5.5.2 / NFR-5.3.11: 18 yaş altı profil için veli beyanı yoksa kaydetmez.
    if calculate_age(profile.birth_date) < ADULT_AGE and not profile.guardian_declaration_given:
        raise AppException(
            422,
            "GUARDIAN_DECLARATION_REQUIRED",
            "errors.guardian_declaration_required",
            field="guardian_declaration_given",
        )

    catalog = await load_rule_catalog(db)

    existing_rows = (
        await db.execute(select(HealthRecord).where(HealthRecord.profile_id == profile.id))
    ).scalars().all()
    existing_keys = {
        (row.kind, normalize_tr(row.value_encrypted)) for row in existing_rows
    }

    seen_in_batch: set[tuple[str, str]] = set()
    to_create: list[HealthRecord] = []

    for item in payload.records:
        raw_value = item.value.strip()
        if not raw_value or len(raw_value) > MAX_HEALTH_VALUE_LEN:
            raise AppException(
                422, "VALIDATION_ERROR", "errors.health_value_required", field="records"
            )

        if item.kind == HealthRecordKind.ALERJI:
            resolved = resolve_codex_allergen(raw_value)
            if resolved is None:
                raise AppException(
                    422, "VALIDATION_ERROR", "errors.invalid_allergen", field="records"
                )
            value_to_store = resolved
        else:
            value_to_store = raw_value

        dedup_key = (item.kind, normalize_tr(value_to_store))
        if dedup_key in existing_keys:
            raise AppException(
                409, "HEALTH_RECORD_EXISTS", "errors.health_record_exists", field="records"
            )
        if dedup_key in seen_in_batch:
            continue
        seen_in_batch.add(dedup_key)

        has_rule = catalog.has_rule(item.kind, value_to_store)
        to_create.append(
            HealthRecord(
                profile_id=profile.id,
                kind=item.kind,
                value_encrypted=value_to_store,
                source=item.source,
                has_rule=has_rule,
            )
        )

    for record in to_create:
        db.add(record)
    await db.commit()
    for record in to_create:
        await db.refresh(record)

    return HealthInfoBatchOut(
        profile_id=profile.id,
        items=[HealthRecordOut.from_model(record) for record in to_create],
    )


# --- FR-4.2.9, BR-5.5.1, FR-4.13.3 ---
@router.delete("/{record_id}")
async def delete_health_record(
    record_id: int,
    current_user: _RequireKullanici,
    _consent: _RequireConsent,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Kayıtlı tek bir alerji, kronik hastalık veya ilaç kaydını siler."""
    row = (
        await db.execute(
            select(HealthRecord, Profile.user_id)
            .join(Profile, HealthRecord.profile_id == Profile.id)
            .where(HealthRecord.id == record_id)
        )
    ).first()
    if row is None:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    record, owner_user_id = row
    if owner_user_id != current_user.id:
        raise AppException(403, "FORBIDDEN", "errors.forbidden")

    await db.delete(record)
    await db.commit()
    return {"message": t("health_info.deleted")}
