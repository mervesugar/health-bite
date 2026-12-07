# backend/app/seed/compat_rules.py — LR-6.2.5, LR-6.2.6, BR-5.5.7, NFR-5.2.7, DB-6.1.11
"""Başlangıç uyum kuralları (sentetik, iki farklı seed yöneticisi tarafından onaylı).

- Türk Gıda Kodeksi alerjen listesindeki her alerjen için bir kural (LR-6.2.5).
- Örnek çölyak, laktoz intoleransı, diyabet ve hipertansiyon kuralları.
- 2 örnek ilaç–gıda kuralı (kaynak: TİTCK onaylı KÜB/KT — LR-6.2.6).
Kurallar yönetici panelinden güncellenir (NFR-5.4.10); bu betik yalnızca eksik kural
anahtarlarını ekler, var olanlara dokunmaz (idempotent).
Seed yöneticileri giriş yapamaz (parola özeti geçersizdir); yalnızca "dört göz" ilkesini
(created_by ≠ approved_by) sağlayan kayıt sahipleri olarak bulunur.
Kural açıklama/kaynak metinleri app/i18n/tr.json → seed bölümünden okunur.
"""
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.compat.synonyms import ALLERGEN_TERMS
from app.core.i18n import t
from app.models.compat import CompatRule, ResultLevel, RuleKind, RuleStatus
from app.models.user import Role, User
from app.services.health_catalog import TURKISH_FOOD_CODEX_ALLERGEN_KEYS

SEED_ADMIN_EMAILS = ("seed-yonetici-1@healthbite.local", "seed-yonetici-2@healthbite.local")
# Argon2 biçiminde olmayan özet: verify_password her zaman False döner (giriş yapılamaz).
_DISABLED_HASH = "!seed-hesabi-giris-yapamaz"


def _seed_rule_specs() -> list[dict]:
    specs: list[dict] = []
    for key in TURKISH_FOOD_CODEX_ALLERGEN_KEYS:
        specs.append(
            {
                "rule_key": f"alerji-{key}",
                "kind": RuleKind.ALERJI,
                "condition": t(f"health_info.allergens.{key}"),
                "matched_ingredient": ", ".join(ALLERGEN_TERMS[key]),
                "result_level": ResultLevel.UYGUN_DEGIL,
                "description": t("seed.allergen_description"),
                "source": t("seed.source_codex"),
            }
        )
    specs.extend(
        [
            {
                "rule_key": "hastalik-colyak",
                "kind": RuleKind.KRONIK_HASTALIK,
                "condition": t("health_info.templates.colyak_disease"),
                "matched_ingredient": ", ".join(ALLERGEN_TERMS["gluten_iceren_tahillar"]),
                "result_level": ResultLevel.UYGUN_DEGIL,
                "description": t("seed.celiac_description"),
                "source": t("seed.source_codex"),
            },
            {
                "rule_key": "hastalik-laktoz-intoleransi",
                "kind": RuleKind.KRONIK_HASTALIK,
                "condition": t("health_info.templates.laktoz_disease"),
                "matched_ingredient": (
                    "laktoz, süt, süt tozu, peynir altı suyu, krema, lactose, milk"
                ),
                "result_level": ResultLevel.UYGUN_DEGIL,
                "description": t("seed.lactose_description"),
                "source": t("seed.source_codex"),
            },
            {
                "rule_key": "hastalik-diyabet",
                "kind": RuleKind.KRONIK_HASTALIK,
                "condition": t("health_info.templates.diyabet_disease"),
                "matched_ingredient": (
                    "şeker, glikoz şurubu, glukoz şurubu, fruktoz şurubu, früktoz, "
                    "mısır şurubu, invert şeker, dekstroz, sakkaroz, sugar"
                ),
                "result_level": ResultLevel.DIKKAT,
                "description": t("seed.diabetes_description"),
                "source": t("seed.source_codex"),
            },
            {
                "rule_key": "hastalik-hipertansiyon",
                "kind": RuleKind.KRONIK_HASTALIK,
                "condition": t("seed.hypertension"),
                "matched_ingredient": "tuz, sodyum, monosodyum glutamat, salt",
                "result_level": ResultLevel.DIKKAT,
                "description": t("seed.hypertension_description"),
                "source": t("seed.source_codex"),
            },
            {
                "rule_key": "ilac-varfarin",
                "kind": RuleKind.ILAC,
                "condition": t("seed.warfarin"),
                "matched_ingredient": "ıspanak, brokoli, lahana, pazı, roka, k vitamini, greyfurt",
                "result_level": ResultLevel.DIKKAT,
                "description": t("seed.warfarin_description"),
                "source": t("seed.source_titck"),
            },
            {
                "rule_key": "ilac-atorvastatin",
                "kind": RuleKind.ILAC,
                "condition": t("seed.atorvastatin"),
                "matched_ingredient": "greyfurt, grapefruit",
                "result_level": ResultLevel.DIKKAT,
                "description": t("seed.atorvastatin_description"),
                "source": t("seed.source_titck"),
            },
        ]
    )
    return specs


async def ensure_seed_admins(db: AsyncSession) -> tuple[User, User]:
    admins: list[User] = []
    for email in SEED_ADMIN_EMAILS:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            user = User(email=email, password_hash=_DISABLED_HASH, role=Role.SISTEM_YONETICISI)
            db.add(user)
            await db.flush()
        admins.append(user)
    return admins[0], admins[1]


async def seed_compat_rules(db: AsyncSession) -> int:
    """Eksik seed kurallarını ekler; eklenen kural sayısını döner."""
    creator, approver = await ensure_seed_admins(db)
    existing = set((await db.execute(select(CompatRule.rule_key))).scalars().all())
    now = datetime.now(UTC)
    added = 0
    for spec in _seed_rule_specs():
        if spec["rule_key"] in existing:
            continue
        db.add(
            CompatRule(
                **spec,
                version=1,
                status=RuleStatus.AKTIF,
                active=True,
                created_by=creator.id,
                approved_by=approver.id,
                approved_at=now,
            )
        )
        added += 1
    await db.commit()
    return added
