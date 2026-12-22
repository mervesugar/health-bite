# backend/app/services/compat_service.py — FR-4.5.1–4.5.11, BR-5.5.2, BR-5.5.4–5.5.9, NFR-5.2.7
"""Uyum motoru ile veritabanı arasındaki katman.

- Etkin kuralları (active=True, onaylı) yükler ve motorun Rule biçimine çevirir.
- Profillerin sağlık kayıtlarını uygulama katmanında çözer (NFR-5.3.8).
- Motor sonucunu kural sürümleriyle compat_results'a yazar (FR-4.5.11, NFR-5.2.7).
- Motorun döndürdüğü anahtarları tr.json metinlerine çevirir (LOC-6.3.2).
Motorun kendisi (app/compat/engine.py) I/O içermez.
"""
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.compat.engine import (
    NOTE_NO_RULE,
    NOTE_PHARMACIST,
    NOTE_UNVERIFIED,
    Evaluation,
    HealthItem,
    Level,
    Rule,
    Subject,
    evaluate_profiles,
    parse_terms,
    worst,
)
from app.core.errors import AppException
from app.core.i18n import t
from app.models.compat import CompatResult, CompatRule, RuleKind
from app.models.health_record import HealthRecord, HealthRecordKind
from app.services.label_details import label_details
from app.models.product import Product, VerificationStatus
from app.models.profile import Profile
from app.models.user import User
from app.services.consent import get_active_health_consent
from app.services.health_catalog import codex_allergen_key

LEVEL_TO_DB = {
    Level.UYGUN: "UYGUN",
    Level.DIKKAT: "DIKKAT",
    Level.UYGUN_DEGIL: "UYGUN_DEGIL",
}
DB_TO_LEVEL = {value: key for key, value in LEVEL_TO_DB.items()}

_KIND_LABEL_KEYS = {
    RuleKind.ALERJI: "compat.kind_alerji",
    RuleKind.KRONIK_HASTALIK: "compat.kind_kronik_hastalik",
    RuleKind.ILAC: "compat.kind_ilac",
}
_RESULT_LABEL_KEYS = {
    "UYGUN": "compat.result_uygun",
    "DIKKAT": "compat.result_dikkat",
    "UYGUN_DEGIL": "compat.result_uygun_degil",
}


def result_label(result: str | None) -> str | None:
    """FR-4.5.6: sonucun metin karşılığı (renk/ikon istemcide)."""
    return t(_RESULT_LABEL_KEYS[result]) if result in _RESULT_LABEL_KEYS else None


def rule_to_engine(model: CompatRule) -> Rule:
    allergen_key = codex_allergen_key(model.condition) if model.kind == RuleKind.ALERJI else None
    return Rule(
        rule_key=model.rule_key,
        version=model.version,
        kind=model.kind,
        condition=model.condition,
        terms=parse_terms(model.matched_ingredient),
        level=DB_TO_LEVEL[model.result_level],
        description=model.description,
        source=model.source,
        allergen_key=allergen_key,
    )


async def load_active_rules(db: AsyncSession) -> list[Rule]:
    """BR-5.5.7 / FR-4.11.9: yalnızca onaylı ve etkin kurallar kullanılır."""
    rows = (
        await db.execute(
            select(CompatRule).where(
                CompatRule.active.is_(True), CompatRule.approved_by.is_not(None)
            )
        )
    ).scalars().all()
    return [rule_to_engine(row) for row in rows]


def product_subject(product: Product) -> Subject:
    label = label_details(product)
    return Subject(
        ingredients_text=label.ingredients,
        allergens_confirmed=product.allergens_confirmed,
        allergens=label.allergens,
        traces=label.traces,
        verified=product.verification_status == VerificationStatus.DOGRULANMIS,
    )


def ingredients_subject(ingredients: Sequence[str], verified: bool = True) -> Subject:
    return Subject(ingredients=tuple(i for i in ingredients if i and i.strip()), verified=verified)


async def require_consent(db: AsyncSession, user: User) -> None:
    """4.5.2 A6 / BR-5.5.2: rıza yoksa değerlendirme yapılmaz → 403 CONSENT_REQUIRED."""
    if await get_active_health_consent(db, user.id) is None:
        raise AppException(403, "CONSENT_REQUIRED", "errors.health_consent_required")


async def load_profiles(
    db: AsyncSession, user: User, profile_ids: Sequence[int] | None
) -> list[Profile]:
    """FR-4.5.1: seçim yoksa hesaptaki tüm profiller; başka hesabın profili 403."""
    if profile_ids:
        unique_ids = list(dict.fromkeys(profile_ids))
        rows = (
            await db.execute(select(Profile).where(Profile.id.in_(unique_ids)))
        ).scalars().all()
        by_id = {row.id: row for row in rows}
        profiles: list[Profile] = []
        for profile_id in unique_ids:
            profile = by_id.get(profile_id)
            if profile is None:
                raise AppException(404, "NOT_FOUND", "errors.not_found", field="profile_ids")
            if profile.user_id != user.id:
                raise AppException(403, "FORBIDDEN", "errors.forbidden")
            profiles.append(profile)
        return profiles
    return list(
        (
            await db.execute(
                select(Profile)
                .where(Profile.user_id == user.id)
                .order_by(Profile.is_owner.desc(), Profile.id.asc())
            )
        ).scalars().all()
    )


async def load_health_items(
    db: AsyncSession, profiles: Sequence[Profile]
) -> dict[int, list[HealthItem]]:
    """Sağlık kayıtları burada (uygulama katmanında) çözülür; hiçbir yere yazılmaz."""
    items: dict[int, list[HealthItem]] = {profile.id: [] for profile in profiles}
    if not profiles:
        return items
    rows = (
        await db.execute(
            select(HealthRecord).where(HealthRecord.profile_id.in_(list(items.keys())))
        )
    ).scalars().all()
    for row in rows:
        value = row.value_encrypted
        key = codex_allergen_key(value) if row.kind == HealthRecordKind.ALERJI else None
        items[row.profile_id].append(HealthItem(kind=row.kind, value=value, allergen_key=key))
    return items


def serialize_reason(reason) -> dict[str, Any]:
    return {
        "ingredient": reason.ingredient,
        "rule_kind": reason.rule_kind,
        "rule_kind_label": t(_KIND_LABEL_KEYS.get(reason.rule_kind, "compat.kind_alerji")),
        "rule_key": reason.rule_key,
        "description": reason.description,
        "source": reason.source,
        "version": reason.version,
        "level": LEVEL_TO_DB[reason.level],
        "trace_only": reason.trace_only,
        "pharmacist_advice": t("compat.pharmacist_advice") if reason.pharmacist else None,
    }


def serialize_evaluation(profile: Profile, evaluation: Evaluation) -> dict[str, Any]:
    result = LEVEL_TO_DB[evaluation.result] if evaluation.result is not None else None
    notes: list[str] = []
    if NOTE_UNVERIFIED in evaluation.notes:
        notes.append(t("compat.note_unverified"))
    if NOTE_PHARMACIST in evaluation.notes:
        notes.append(t("compat.pharmacist_advice"))
    if NOTE_NO_RULE in evaluation.notes:
        notes.append(t("health_info.medication_no_rule"))
    return {
        "profile_id": profile.id,
        "profile_name": profile.name,
        "result": result,
        "result_label": result_label(result),
        "needs_health_info": evaluation.needs_health_info,
        "message": t("compat.add_health_info") if evaluation.needs_health_info else None,
        "reasons": [serialize_reason(r) for r in evaluation.reasons],
        "missing_info": [t(f"compat.missing_{m}") for m in evaluation.missing_info],
        "notes": notes,
    }


@dataclass
class EvaluationBundle:
    scan_id: str
    overall: str | None
    results: list[dict[str, Any]]
    evaluations: dict[int, Evaluation]


async def evaluate_subject(
    db: AsyncSession,
    user: User,
    subject: Subject,
    profile_ids: Sequence[int] | None,
    *,
    subject_type: str,
    subject_id: int | None,
    subject_name: str | None,
    persist: bool = True,
    rules: Sequence[Rule] | None = None,
) -> EvaluationBundle:
    """Konuyu seçilen profiller için değerlendirir ve (istenirse) sonuçları kaydeder."""
    await require_consent(db, user)
    profiles = await load_profiles(db, user, profile_ids)
    health = await load_health_items(db, profiles)
    active_rules = list(rules) if rules is not None else await load_active_rules(db)
    evaluations = evaluate_profiles(subject, health, active_rules)
    scan_id = uuid.uuid4().hex

    if persist:
        for profile in profiles:
            evaluation = evaluations[profile.id]
            if evaluation.result is None:
                continue
            # FR-4.5.11 / NFR-5.2.7: sonuç, kural sürümleri ve tarihle kaydedilir.
            db.add(
                CompatResult(
                    profile_id=profile.id,
                    scan_id=scan_id,
                    subject_type=subject_type,
                    subject_id=subject_id,
                    subject_name=(subject_name or "")[:200] or None,
                    result=LEVEL_TO_DB[evaluation.result],
                    reasons=[serialize_reason(r) for r in evaluation.reasons],
                    rule_versions=evaluation.rule_versions,
                )
            )
        await db.commit()

    overall_level = worst(e.result for e in evaluations.values())
    return EvaluationBundle(
        scan_id=scan_id,
        overall=LEVEL_TO_DB[overall_level] if overall_level is not None else None,
        results=[serialize_evaluation(p, evaluations[p.id]) for p in profiles],
        evaluations=evaluations,
    )
