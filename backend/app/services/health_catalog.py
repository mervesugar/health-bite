# backend/app/services/health_catalog.py — FR-4.2.3–4.2.8, LR-6.2.5, LOC-6.3.6
"""Sağlık bilgisi seçenek listeleri, şablonlar ve compat_rules okuyucu.

FR-4.2.3 / LR-6.2.5: Türk Gıda Kodeksi Gıda Etiketleme ve Tüketicileri
Bilgilendirme Yönetmeliği Ek-1 alerjen listesi (14 alerjen).
FR-4.2.4–4.2.5: kural setinde tanımlı kronik hastalık ve etken maddeler
compat_rules tablosundan okunur (Faz 4'te tablo henüz boş/oluşturulmamış olabilir).
FR-4.2.8: çölyak, laktoz intoleransı ve diyabet için yalnızca öneri dönen
hazır profil şablonları (kaydetmez).
"""
import unicodedata
from dataclasses import dataclass

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.i18n import t
from app.models.health_record import HealthRecordKind, HealthRecordSource

# Türk Gıda Kodeksi Ek-1 (14 alerjen) — görüntüleme metinleri tr.json'dan okunur (LOC-6.3.2).
TURKISH_FOOD_CODEX_ALLERGEN_KEYS: tuple[str, ...] = (
    "gluten_iceren_tahillar",
    "kabuklular",
    "yumurta",
    "balik",
    "yerfistigi",
    "soya",
    "sut",
    "sert_kabuklu_meyveler",
    "kereviz",
    "hardal",
    "susam",
    "kukurt_dioksit_sulfit",
    "aci_bakla",
    "yumusakcalar",
)

_TR_FOLD = str.maketrans({"İ": "i", "I": "ı"})


def normalize_tr(text: str) -> str:
    """LOC-6.3.6: Türkçe büyük/küçük harf ve aksan duyarsız karşılaştırma."""
    folded = text.strip().translate(_TR_FOLD).casefold()
    nfkd = unicodedata.normalize("NFKD", folded)
    without_marks = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    # Noktasız ı -> i eşlemesi arama/eşleştirme tutarlılığı içindir.
    return " ".join(without_marks.replace("ı", "i").split())


@dataclass(frozen=True)
class AllergenOption:
    key: str
    name: str


def get_codex_allergens() -> list[AllergenOption]:
    """LR-6.2.5: Türk Gıda Kodeksi alerjen listesini döner."""
    return [
        AllergenOption(key=key, name=t(f"health_info.allergens.{key}"))
        for key in TURKISH_FOOD_CODEX_ALLERGEN_KEYS
    ]


def resolve_codex_allergen(raw_value: str) -> str | None:
    """Kullanıcı girdisini (anahtar veya ad) kanonik Kodeks alerjen adına çözer."""
    normalized = normalize_tr(raw_value)
    if not normalized:
        return None
    for option in get_codex_allergens():
        if normalized == normalize_tr(option.key) or normalized == normalize_tr(option.name):
            return option.name
    return None


def get_profile_templates() -> list[dict]:
    """FR-4.2.8: çölyak, laktoz intoleransı ve diyabet şablon önerileri (DB'ye yazmaz)."""
    return [
        {
            "key": "colyak",
            "name": t("health_info.templates.colyak_name"),
            "description": t("health_info.templates.colyak_description"),
            "records": [
                {
                    "kind": HealthRecordKind.ALERJI,
                    "value": t("health_info.allergens.gluten_iceren_tahillar"),
                    "source": HealthRecordSource.SABLON,
                },
                {
                    "kind": HealthRecordKind.KRONIK_HASTALIK,
                    "value": t("health_info.templates.colyak_disease"),
                    "source": HealthRecordSource.SABLON,
                },
            ],
        },
        {
            "key": "laktoz_intoleransi",
            "name": t("health_info.templates.laktoz_name"),
            "description": t("health_info.templates.laktoz_description"),
            "records": [
                {
                    "kind": HealthRecordKind.ALERJI,
                    "value": t("health_info.allergens.sut"),
                    "source": HealthRecordSource.SABLON,
                },
                {
                    "kind": HealthRecordKind.KRONIK_HASTALIK,
                    "value": t("health_info.templates.laktoz_disease"),
                    "source": HealthRecordSource.SABLON,
                },
            ],
        },
        {
            "key": "diyabet",
            "name": t("health_info.templates.diyabet_name"),
            "description": t("health_info.templates.diyabet_description"),
            "records": [
                {
                    "kind": HealthRecordKind.KRONIK_HASTALIK,
                    "value": t("health_info.templates.diyabet_disease"),
                    "source": HealthRecordSource.SABLON,
                },
            ],
        },
    ]


@dataclass(frozen=True)
class RuleCatalog:
    chronic_diseases: list[str]
    active_ingredients: list[str]
    active_rule_keys: frozenset[tuple[str, str]]

    def has_rule(self, kind: str, value: str) -> bool:
        return (kind, normalize_tr(value)) in self.active_rule_keys


async def load_rule_catalog(db: AsyncSession) -> RuleCatalog:
    """FR-4.2.4–4.2.6: compat_rules tablosundan etkin hastalık ve etken maddeleri okur.

    Faz 4'te compat_rules tablosu henüz oluşturulmamış veya boş olabilir; bu
    durumda boş seçenek listesi döner ve hata üretmez.
    """
    conn = await db.connection()
    has_table = await conn.run_sync(
        lambda sync_conn: sa.inspect(sync_conn).has_table("compat_rules")
    )
    if not has_table:
        return RuleCatalog(chronic_diseases=[], active_ingredients=[], active_rule_keys=frozenset())

    rows = (
        await db.execute(
            sa.text(
                "SELECT DISTINCT kind, condition FROM compat_rules WHERE active = :active"
            ),
            {"active": True},
        )
    ).all()

    diseases_by_norm: dict[str, str] = {}
    ingredients_by_norm: dict[str, str] = {}
    rule_keys: set[tuple[str, str]] = set()

    for kind, condition in rows:
        if not condition:
            continue
        cleaned = str(condition).strip()
        norm = normalize_tr(cleaned)
        if not norm:
            continue
        rule_keys.add((str(kind), norm))
        if kind == HealthRecordKind.KRONIK_HASTALIK:
            diseases_by_norm.setdefault(norm, cleaned)
        elif kind == HealthRecordKind.ILAC:
            ingredients_by_norm.setdefault(norm, cleaned)

    return RuleCatalog(
        chronic_diseases=sorted(diseases_by_norm.values(), key=normalize_tr),
        active_ingredients=sorted(ingredients_by_norm.values(), key=normalize_tr),
        active_rule_keys=frozenset(rule_keys),
    )
