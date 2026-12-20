# backend/tests/test_compat_engine.py — BR-5.5.4–5.5.9, NFR-5.2.2, NFR-5.2.3, NFR-5.1.5, FR-4.5.7
"""Faz 7: saf uyum motoru tablo testleri, hypothesis özellik testi ve performans testi."""
import time

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.compat.engine import (
    MISSING_INGREDIENTS,
    NOTE_NO_RULE,
    NOTE_PHARMACIST,
    NOTE_UNVERIFIED,
    HealthItem,
    Level,
    Rule,
    Subject,
    evaluate,
    evaluate_profiles,
    parse_terms,
    worst,
)
from app.compat.synonyms import ALLERGEN_TERMS

MILK_RULE = Rule(
    rule_key="alerji-sut", version=3, kind="ALERJI", condition="Süt",
    terms=parse_terms(", ".join(ALLERGEN_TERMS["sut"])), level=Level.UYGUN_DEGIL,
    description="Süt içerir", source="Kodeks", allergen_key="sut",
)
GLUTEN_RULE = Rule(
    rule_key="alerji-gluten", version=1, kind="ALERJI", condition="Gluten",
    terms=parse_terms(", ".join(ALLERGEN_TERMS["gluten_iceren_tahillar"])),
    level=Level.UYGUN_DEGIL, description="Gluten", source="Kodeks",
    allergen_key="gluten_iceren_tahillar",
)
NUT_RULE = Rule(
    rule_key="alerji-findik", version=1, kind="ALERJI", condition="Sert kabuklu",
    terms=parse_terms(", ".join(ALLERGEN_TERMS["sert_kabuklu_meyveler"])),
    level=Level.UYGUN_DEGIL, description="Kuruyemiş", source="Kodeks",
    allergen_key="sert_kabuklu_meyveler",
)
DIABETES_RULE = Rule(
    rule_key="hastalik-diyabet", version=2, kind="KRONIK_HASTALIK", condition="Diyabet",
    terms=parse_terms("şeker, glikoz şurubu"), level=Level.DIKKAT,
    description="Şeker", source="Kodeks",
)
CELIAC_RULE = Rule(
    rule_key="hastalik-colyak", version=1, kind="KRONIK_HASTALIK", condition="Çölyak",
    terms=GLUTEN_RULE.terms, level=Level.UYGUN_DEGIL, description="Çölyak", source="Kodeks",
)
WARFARIN_RULE = Rule(
    rule_key="ilac-varfarin", version=1, kind="ILAC", condition="Varfarin",
    # Kural UYGUN_DEGIL girilse bile ilaç–gıda sonucu DIKKAT olmalı (BR-5.5.6).
    terms=parse_terms("ıspanak, brokoli"), level=Level.UYGUN_DEGIL,
    description="K vitamini", source="TİTCK KÜB",
)
RULES = [MILK_RULE, GLUTEN_RULE, NUT_RULE, DIABETES_RULE, CELIAC_RULE, WARFARIN_RULE]

MILK = HealthItem("ALERJI", "Süt", allergen_key="sut")
GLUTEN = HealthItem("ALERJI", "Gluten", allergen_key="gluten_iceren_tahillar")
NUTS = HealthItem("ALERJI", "Sert kabuklu", allergen_key="sert_kabuklu_meyveler")
DIABETES = HealthItem("KRONIK_HASTALIK", "diyabet")
CELIAC = HealthItem("KRONIK_HASTALIK", "ÇÖLYAK")
WARFARIN = HealthItem("ILAC", "varfarin")


@pytest.mark.parametrize(
    ("case", "subject", "items", "expected"),
    [
        # BR-5.5.5: alerjen içerikte → UYGUN_DEGIL
        (
            "br555-icerik",
            Subject(ingredients_text="Su, süt tozu, kakao"),
            [MILK],
            Level.UYGUN_DEGIL,
        ),
        (
            "br555-alerjen-listesi",
            Subject(ingredients_text="kakao", allergens=("sut",)),
            [MILK],
            Level.UYGUN_DEGIL,
        ),
        (
            "br555-ek-almis",
            Subject(ingredients_text="Buğdayı öğütülmüş"),
            [GLUTEN],
            Level.UYGUN_DEGIL,
        ),
        (
            "br555-buyuk-harf",
            Subject(ingredients_text="BUĞDAY UNU, TUZ"),
            [GLUTEN],
            Level.UYGUN_DEGIL,
        ),
        # BR-5.5.5: yalnızca "içerebilir" → DIKKAT
        (
            "br555-icerebilir",
            Subject(ingredients_text="Kakao, şeker. Fındık içerebilir."),
            [NUTS],
            Level.DIKKAT,
        ),
        (
            "br555-iz-listesi",
            Subject(ingredients_text="kakao", traces=("sert_kabuklu_meyveler",)),
            [NUTS],
            Level.DIKKAT,
        ),
        (
            "br555-hem-icerik-hem-iz",
            Subject(ingredients_text="fındık, kakao", traces=("sert_kabuklu_meyveler",)),
            [NUTS],
            Level.UYGUN_DEGIL,
        ),
        # Yanlış uyarı önleme (NFR-5.2.3): "glutensiz", "yer fıstığı"
        (
            "glutensiz",
            Subject(ingredients_text="Glutensiz mısır unu, şeker", allergens_confirmed=True),
            [GLUTEN],
            Level.UYGUN,
        ),
        (
            "yerfistigi-kuruyemis-degil",
            Subject(ingredients_text="yer fıstığı ezmesi", allergens_confirmed=True),
            [NUTS],
            Level.UYGUN,
        ),
        (
            "arpacik",
            Subject(ingredients_text="arpacık soğan, sirke", allergens_confirmed=True),
            [GLUTEN],
            Level.UYGUN,
        ),
        # BR-5.5.6: kronik hastalık kural düzeyi
        (
            "br556-diyabet",
            Subject(ingredients_text="Glikoz şurubu, kakao"),
            [DIABETES],
            Level.DIKKAT,
        ),
        (
            "br556-colyak",
            Subject(ingredients_text="Arpa maltı ekstraktı"),
            [CELIAC],
            Level.UYGUN_DEGIL,
        ),
        (
            "br556-colyak-alerjen-anahtari",
            Subject(allergens=("gluten_iceren_tahillar",)),
            [CELIAC],
            Level.UYGUN_DEGIL,
        ),
        # BR-5.5.6: ilaç–gıda → her zaman DIKKAT
        ("br556-ilac", Subject(ingredients_text="Ispanak, peynir"), [WARFARIN], Level.DIKKAT),
        # BR-5.5.4 / FR-4.5.7: en ağır sonuç
        (
            "br554-en-agir",
            Subject(ingredients_text="Süt, şeker"),
            [DIABETES, MILK],
            Level.UYGUN_DEGIL,
        ),
        # NFR-5.2.2: içerik eksik → en iyi ihtimalle DIKKAT
        ("nfr522-eksik", Subject(), [MILK], Level.DIKKAT),
        # BR-5.5.9: doğrulanmamış → en iyi ihtimalle DIKKAT
        (
            "br559-dogrulanmamis",
            Subject(ingredients_text="su", verified=False),
            [MILK],
            Level.DIKKAT,
        ),
        (
            "br559-dogrulanmamis-alerjen",
            Subject(ingredients_text="süt", verified=False),
            [MILK],
            Level.UYGUN_DEGIL,
        ),
        # Uygun
        (
            "uygun",
            Subject(ingredients_text="Su, mineraller", allergens_confirmed=True),
            [MILK, DIABETES],
            Level.UYGUN,
        ),
        # Serbest içerik listesi (yemek/tarif)
        ("liste", Subject(ingredients=("domates", "beyaz peynir")), [MILK], Level.UYGUN_DEGIL),
    ],
)
def test_rule_table(case, subject, items, expected):
    result = evaluate(subject, items, RULES)
    assert result.result == expected, case


def test_no_health_info_produces_no_result():
    result = evaluate(Subject(ingredients_text="süt"), [], RULES)
    assert result.result is None
    assert result.needs_health_info is True


def test_reasons_list_all_matches_sorted_by_severity_with_versions():
    result = evaluate(
        Subject(ingredients_text="Süt, şeker, ıspanak"), [DIABETES, MILK, WARFARIN], RULES
    )
    assert result.result == Level.UYGUN_DEGIL
    assert [r.rule_key for r in result.reasons][0] == "alerji-sut"
    assert {r.rule_key for r in result.reasons} == {
        "alerji-sut",
        "hastalik-diyabet",
        "ilac-varfarin",
    }
    assert result.rule_versions == {"alerji-sut": 3, "hastalik-diyabet": 2, "ilac-varfarin": 1}
    drug = next(r for r in result.reasons if r.rule_kind == "ILAC")
    assert drug.pharmacist is True and drug.level == Level.DIKKAT
    assert NOTE_PHARMACIST in result.notes


def test_missing_info_and_notes():
    missing = evaluate(Subject(), [MILK], RULES)
    assert missing.missing_info == [MISSING_INGREDIENTS, "allergens"]
    unverified = evaluate(Subject(ingredients_text="su", verified=False), [MILK], RULES)
    assert NOTE_UNVERIFIED in unverified.notes
    no_rule = evaluate(
        Subject(ingredients_text="su", allergens_confirmed=True),
        [HealthItem("ILAC", "Bilinmeyen")],
        RULES,
    )
    assert NOTE_NO_RULE in no_rule.notes and no_rule.result == Level.UYGUN


def test_partial_label_is_not_safe():
    for subject, field in [
        (Subject(allergens=("gluten_iceren_tahillar",)), "ingredients"),
        (Subject(ingredients_text="Pirinç"), "allergens"),
    ]:
        result = evaluate(subject, [MILK], RULES)
        assert result.result == Level.DIKKAT
        assert field in result.missing_info
    assert evaluate(Subject(allergens=("sut",)), [MILK], RULES).result == Level.UYGUN_DEGIL
    assert evaluate(Subject(ingredients=("pirinç",)), [MILK], RULES).result == Level.UYGUN


def test_worst_and_multi_profile():
    assert worst([Level.UYGUN, None, Level.DIKKAT]) == Level.DIKKAT
    assert worst([None, None]) is None
    results = evaluate_profiles(
        Subject(ingredients_text="süt", allergens=("sut",)),
        {1: [MILK], 2: [DIABETES], 3: []},
        RULES,
    )
    assert results[1].result == Level.UYGUN_DEGIL
    assert results[2].result == Level.UYGUN
    assert results[3].result is None
    assert worst(r.result for r in results.values()) == Level.UYGUN_DEGIL


_ALLERGEN_KEYS = sorted(ALLERGEN_TERMS)
_RULES_BY_KEY = {
    key: Rule(rule_key=f"alerji-{key}", version=1, kind="ALERJI", condition=key,
              terms=parse_terms(", ".join(ALLERGEN_TERMS[key])), level=Level.UYGUN_DEGIL,
              description="d", source="Kodeks", allergen_key=key)
    for key in _ALLERGEN_KEYS
}


@settings(max_examples=200, deadline=None)
@given(
    key=st.sampled_from(_ALLERGEN_KEYS),
    term_index=st.integers(min_value=0, max_value=50),
    prefix=st.lists(st.sampled_from(["su", "tuz", "şeker", "kakao", "nişasta", "aroma"]),
                    max_size=4),
    in_list=st.booleans(),
    verified=st.booleans(),
)
def test_property_allergen_product_never_uygun(key, term_index, prefix, in_list, verified):
    """NFR-5.2.3: kişinin alerjenini içeren hiçbir ürüne "uygun" verilmez."""
    terms = ALLERGEN_TERMS[key]
    term = terms[term_index % len(terms)]
    ingredients = ", ".join([*prefix, term])
    subject = Subject(ingredients_text=ingredients, allergens=(key,) if in_list else (),
                      verified=verified)
    item = HealthItem("ALERJI", key, allergen_key=key)
    result = evaluate(subject, [item], list(_RULES_BY_KEY.values()))
    assert result.result == Level.UYGUN_DEGIL


def test_performance_30_products_6_profiles_under_3_seconds():
    """NFR-5.1.5: 30 ürün × 6 profil ≤ 3 sn."""
    subjects = [
        Subject(ingredients_text=f"Su, şeker, buğday unu, süt tozu, fındık {i}. Susam içerebilir.")
        for i in range(30)
    ]
    profiles = {pid: [MILK, GLUTEN, NUTS, DIABETES, CELIAC, WARFARIN] for pid in range(6)}
    start = time.perf_counter()
    for subject in subjects:
        evaluate_profiles(subject, profiles, RULES)
    assert time.perf_counter() - start < 3.0
