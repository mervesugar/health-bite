# backend/app/compat/engine.py — FR-4.5.2–4.5.8, BR-5.5.4–5.5.9, NFR-5.2.2, NFR-5.2.3, NFR-5.1.5
"""Kural tabanlı uyum motoru — I/O içermeyen saf modül (SPEC §6).

Girdi: konu (ürün içerik listesi, alerjenler, "içerebilir" listesi, doğrulama durumu ya da
serbest içerik listesi) + profilin çözülmüş sağlık kayıtları + etkin kurallar.
Çıktı: profil başına {result, reasons[], missing_info[], notes[]}.

Kurallar (öncelik en ağır sonuçtadır: UYGUN_DEGIL > DIKKAT > UYGUN — BR-5.5.4):
- Alerjen içerikte → UYGUN_DEGIL; yalnızca "içerebilir" ibaresinde → DIKKAT (BR-5.5.5).
- Kronik hastalık kuralı → kuralda tanımlı düzey (BR-5.5.6).
- İlaç–gıda kuralı → her zaman DIKKAT + "Eczacınıza danışınız" (BR-5.5.6, FR-4.5.8).
- İçerik/alerjen bilgisi eksik → "uygun" verilmez, en iyi ihtimalle DIKKAT (NFR-5.2.2).
- Doğrulanmamış ürün → "uygun" verilmez, en iyi ihtimalle DIKKAT (BR-5.5.9).
- Sağlık bilgisi yok → sonuç üretilmez, needs_health_info=True (4.5.2 A1).
- Birden çok eşleşme → en ağır sonuç, tüm kurallar gerekçede (FR-4.5.7).
Motor tanı koymaz, tedavi önermez, doz hesaplamaz (BR-5.5.6, LR-6.2.6).
Metinler burada üretilmez; motor yalnızca anahtar döner, çeviri servis katmanındadır.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from enum import IntEnum

from app.compat.synonyms import (
    ALLERGEN_TERMS,
    EXCLUDED_WORDS,
    NEGATING_SUFFIXES,
    TRACE_MARKERS,
)
from app.core.text import normalize_tr


class Level(IntEnum):
    """BR-5.5.4: sıralanabilir sonuç; büyük olan daha ağırdır."""

    UYGUN = 0
    DIKKAT = 1
    UYGUN_DEGIL = 2


KIND_ALLERGY = "ALERJI"
KIND_CHRONIC = "KRONIK_HASTALIK"
KIND_DRUG = "ILAC"

MISSING_INGREDIENTS = "ingredients"
NOTE_UNVERIFIED = "unverified"
NOTE_PHARMACIST = "pharmacist"
NOTE_NO_RULE = "no_rule"


@dataclass(frozen=True)
class Rule:
    """Etkin bir uyum kuralının motorun ihtiyaç duyduğu alanları."""

    rule_key: str
    version: int
    kind: str
    condition: str
    terms: tuple[str, ...]
    level: Level
    description: str
    source: str
    # Alerji kurallarında Türk Gıda Kodeksi alerjen anahtarı (örn. "sut").
    allergen_key: str | None = None


@dataclass(frozen=True)
class Subject:
    """Değerlendirilen ürün veya yemek/tarif içeriği."""

    ingredients_text: str | None = None
    ingredients: tuple[str, ...] = ()
    allergens: tuple[str, ...] = ()
    traces: tuple[str, ...] = ()
    verified: bool = True
    allergens_confirmed: bool = False


@dataclass(frozen=True)
class HealthItem:
    """Çözülmüş (şifresi açılmış) tek sağlık kaydı."""

    kind: str
    value: str
    allergen_key: str | None = None


@dataclass(frozen=True)
class Reason:
    """FR-4.5.4–4.5.5: sonuca yol açan içerik, kural türü, açıklama, kaynak ve sürüm."""

    ingredient: str
    rule_kind: str
    rule_key: str
    description: str
    source: str
    version: int
    level: Level
    trace_only: bool = False
    pharmacist: bool = False


@dataclass
class Evaluation:
    result: Level | None
    reasons: list[Reason] = field(default_factory=list)
    missing_info: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    needs_health_info: bool = False

    @property
    def rule_versions(self) -> dict[str, int]:
        return {reason.rule_key: reason.version for reason in self.reasons}


def worst(levels: Iterable[Level | None]) -> Level | None:
    """BR-5.5.8: birden çok üyede en kötü sonuç (sonuçsuz üyeler yok sayılır)."""
    present = [level for level in levels if level is not None]
    return max(present) if present else None


def parse_terms(raw: str) -> tuple[str, ...]:
    """Virgül/noktalı virgülle ayrılmış eşleşen içerik metnini normalleştirilmiş terimlere böler."""
    parts = re.split(r"[,;\n]", raw or "")
    return tuple(dict.fromkeys(term for term in (normalize_tr(p) for p in parts) if term))


def _term_pattern(term: str) -> re.Pattern[str]:
    # Önek sınırı: "fistik" terimi "yerfistigi" içinde eşleşmez; Türkçe ekler ("sutu") eşleşir.
    return re.compile(r"(?<![a-z0-9])" + re.escape(term))


_PATTERN_CACHE: dict[str, re.Pattern[str]] = {}


def _contains_term(corpus: str, term: str) -> bool:
    if not corpus or not term:
        return False
    pattern = _PATTERN_CACHE.get(term)
    if pattern is None:
        pattern = _term_pattern(term)
        _PATTERN_CACHE[term] = pattern
    for match in pattern.finditer(corpus):
        # Eşleşen kelimenin tamamı: "glutensiz" gibi olumsuzlayan ekler eşleşme sayılmaz.
        end = match.end()
        while end < len(corpus) and corpus[end].isalnum():
            end += 1
        word = corpus[match.start() : end]
        if word in EXCLUDED_WORDS.get(term, ()):
            continue
        if len(word) > len(term) and word.endswith(NEGATING_SUFFIXES):
            continue
        return True
    return False


@dataclass(frozen=True)
class _Corpus:
    contains: str
    traces: str
    allergens: frozenset[str]
    trace_allergens: frozenset[str]
    missing: tuple[str, ...]


def _split_trace_text(text: str) -> tuple[str, str]:
    """İçerik metnini "içerir" ve "içerebilir" bölümlerine ayırır (BR-5.5.5)."""
    contains_parts: list[str] = []
    trace_parts: list[str] = []
    for sentence in re.split(r"[.\n;]", text):
        norm = normalize_tr(sentence)
        if not norm:
            continue
        if any(marker in norm for marker in TRACE_MARKERS):
            trace_parts.append(norm)
        else:
            contains_parts.append(norm)
    return " | ".join(contains_parts), " | ".join(trace_parts)


def _allergen_corpus(keys: Iterable[str]) -> str:
    words: list[str] = []
    for key in keys:
        words.extend(normalize_tr(term) for term in ALLERGEN_TERMS.get(key, ()))
    return " | ".join(words)


def build_corpus(subject: Subject) -> _Corpus:
    contains_text, trace_text = _split_trace_text(subject.ingredients_text or "")
    listed = " | ".join(normalize_tr(item) for item in subject.ingredients if item)
    allergens = frozenset(subject.allergens)
    # Hem içerikte hem iz listesinde geçen alerjen "içerir" sayılır.
    trace_allergens = frozenset(subject.traces) - allergens
    contains = " | ".join(p for p in (contains_text, listed, _allergen_corpus(allergens)) if p)
    traces = " | ".join(p for p in (trace_text, _allergen_corpus(trace_allergens)) if p)
    # FR-4.5.3: recipes use confirmed ingredient lists, packaged foods need both fields.
    missing = []
    if not (contains_text or listed):
        missing.append(MISSING_INGREDIENTS)
    if not (listed or allergens or subject.allergens_confirmed):
        missing.append("allergens")
    return _Corpus(contains, traces, allergens, trace_allergens, tuple(missing))


def _first_term(corpus: str, terms: Sequence[str]) -> str | None:
    for term in terms:
        if _contains_term(corpus, term):
            return term
    return None


def _rule_applies(rule: Rule, item: HealthItem) -> bool:
    if rule.kind != item.kind:
        return False
    if rule.kind == KIND_ALLERGY and rule.allergen_key and item.allergen_key:
        return rule.allergen_key == item.allergen_key
    return normalize_tr(rule.condition) == normalize_tr(item.value)


def _match_rule(rule: Rule, corpus: _Corpus) -> Reason | None:
    """Tek kuralı konu içeriğine uygular; eşleşme yoksa None."""
    pharmacist = rule.kind == KIND_DRUG
    # BR-5.5.6: ilaç–gıda etkileşimi her zaman DIKKAT düzeyindedir.
    full_level = Level.DIKKAT if pharmacist else rule.level

    def _reason(ingredient: str, level: Level, trace_only: bool) -> Reason:
        return Reason(
            ingredient=ingredient,
            rule_kind=rule.kind,
            rule_key=rule.rule_key,
            description=rule.description,
            source=rule.source,
            version=rule.version,
            level=level,
            trace_only=trace_only,
            pharmacist=pharmacist,
        )

    if rule.kind == KIND_ALLERGY and rule.allergen_key:
        if rule.allergen_key in corpus.allergens:
            return _reason(rule.condition, full_level, False)
    term = _first_term(corpus.contains, rule.terms)
    if term is not None:
        return _reason(term, full_level, False)

    if rule.kind == KIND_ALLERGY and rule.allergen_key in corpus.trace_allergens:
        return _reason(rule.condition, min(full_level, Level.DIKKAT), True)
    term = _first_term(corpus.traces, rule.terms)
    if term is not None:
        # BR-5.5.5: yalnızca "içerebilir" ibaresinde geçen içerik en çok DIKKAT.
        return _reason(term, min(full_level, Level.DIKKAT), True)
    return None


def preview_rule(rule: Rule, ingredients: str) -> Reason | None:
    """Tek taslağı yalnızca örnek etiket üzerinde, profil kullanmadan sınar."""
    return _match_rule(rule, build_corpus(Subject(ingredients_text=ingredients)))


def evaluate(
    subject: Subject,
    health_items: Sequence[HealthItem],
    rules: Sequence[Rule],
    corpus: _Corpus | None = None,
) -> Evaluation:
    """Tek profil için uyum sonucunu üretir (FR-4.5.2: yalnızca bir sonuç)."""
    if not health_items:
        # 4.5.2 A1: sağlık bilgisi olmayan profil için sonuç üretilmez.
        return Evaluation(result=None, needs_health_info=True)

    corpus = corpus or build_corpus(subject)
    reasons: list[Reason] = []
    notes: list[str] = []
    seen: set[str] = set()

    for item in health_items:
        applicable = [rule for rule in rules if _rule_applies(rule, item)]
        if not applicable:
            # FR-4.2.6: kuralı tanımlı olmayan kayıt (örn. listede olmayan ilaç).
            if NOTE_NO_RULE not in notes:
                notes.append(NOTE_NO_RULE)
            continue
        for rule in applicable:
            if rule.rule_key in seen:
                continue
            reason = _match_rule(rule, corpus)
            if reason is not None:
                seen.add(rule.rule_key)
                reasons.append(reason)

    result = worst([Level.UYGUN, *(reason.level for reason in reasons)]) or Level.UYGUN
    missing = list(corpus.missing)
    if missing:
        result = max(result, Level.DIKKAT)
    if not subject.verified:
        # BR-5.5.9: doğrulanmamış üründe "uygun" verilmez.
        notes.append(NOTE_UNVERIFIED)
        result = max(result, Level.DIKKAT)
    if any(reason.pharmacist for reason in reasons):
        notes.append(NOTE_PHARMACIST)

    # FR-4.5.7: en ağır gerekçeler önce.
    reasons.sort(key=lambda r: (-int(r.level), r.rule_kind, r.rule_key))
    return Evaluation(result=result, reasons=reasons, missing_info=missing, notes=notes)


def evaluate_profiles(
    subject: Subject,
    profiles: Mapping[int, Sequence[HealthItem]],
    rules: Sequence[Rule],
) -> dict[int, Evaluation]:
    """Birden çok profil için değerlendirme (BR-5.5.8: her üye ayrı)."""
    corpus = build_corpus(subject)
    return {
        profile_id: evaluate(subject, items, rules, corpus=corpus)
        for profile_id, items in profiles.items()
    }
