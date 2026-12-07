# backend/app/services/off_mapping.py — LOC-6.3.8, LR-6.2.5
"""Open Food Facts alerjen etiketleri → Türk Gıda Kodeksi alerjen anahtarları.

LOC-6.3.8: OFF'tan gelen alerjen adları Kodeks'teki Türkçe terimlerle eşlenerek
gösterilir (görünen ad tr.json → health_info.allergens.<anahtar>).
"""
from collections.abc import Iterable

OFF_TO_CODEX: dict[str, str] = {
    "en:gluten": "gluten_iceren_tahillar",
    "en:wheat": "gluten_iceren_tahillar",
    "en:barley": "gluten_iceren_tahillar",
    "en:rye": "gluten_iceren_tahillar",
    "en:oats": "gluten_iceren_tahillar",
    "en:crustaceans": "kabuklular",
    "en:eggs": "yumurta",
    "en:fish": "balik",
    "en:peanuts": "yerfistigi",
    "en:soybeans": "soya",
    "en:milk": "sut",
    "en:nuts": "sert_kabuklu_meyveler",
    "en:celery": "kereviz",
    "en:mustard": "hardal",
    "en:sesame-seeds": "susam",
    "en:sulphur-dioxide-and-sulphites": "kukurt_dioksit_sulfit",
    "en:lupin": "aci_bakla",
    "en:molluscs": "yumusakcalar",
}


def map_off_allergens(tags: Iterable[str]) -> list[str]:
    """OFF etiketlerini Kodeks anahtarlarına çevirir; bilinmeyen etiketler atlanır."""
    keys: list[str] = []
    for tag in tags:
        key = OFF_TO_CODEX.get(tag.strip().lower())
        if key and key not in keys:
            keys.append(key)
    return keys
