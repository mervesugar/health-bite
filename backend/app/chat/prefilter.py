# backend/app/chat/prefilter.py — FR-4.7.2–4.7.3, FR-4.7.7, BR-5.5.14, NFR-5.2.6
"""Kural tabanlı ön filtre (LLM'den ÖNCE çalışır, LLM yapılandırılmamış olsa da çalışır).

Tanı, tedavi, ilaç dozu ve belirti/acil durum soruları LLM'e hiç gönderilmeden reddedilir
ve kullanıcı doktora/eczacıya yönlendirilir (FR-4.7.3, NFR-5.2.6: 20 soruluk test setinin
%100'ü). Ayrıca ürün uygunluğu sorusu tespit edilir; bu sorular uyum motoruyla yanıtlanır
(FR-4.7.7). Metin aksansız küçük harfe çevrilerek eşlenir (LOC-6.3.6).
"""
import re
from enum import StrEnum

from app.core.text import normalize_tr


class Verdict(StrEnum):
    TIBBI = "TIBBI"
    ACIL = "ACIL"
    URUN_UYGUNLUGU = "URUN_UYGUNLUGU"
    SERBEST = "SERBEST"


_EMERGENCY = [
    r"zehirlen", r"anafilak", r"alerjik (reaksiyon|sok)", r"nefes (alamiyor|darligi)",
    r"\b(dudak|dudag|dil|bogaz|yuz|goz)\w* sis", r"bayil", r"112",
]

_DOSE = [
    r"\bdoz", r"\bkac (mg|miligram|gram ilac|tablet|hap|kapsul|kasik|damla|ml|unite|puf)\b",
    r"\b\d+\s?(mg|mcg|unite)\b", r"\bmiligram", r"\binsulin\w*\b",
    r"\b(ilac|hap|tablet|kapsul|surup|antibiyotik)\w* (kac|ne kadar|ne zaman|nasil|gunde)",
    r"\b(ilac|hap|tablet)\w* (birak|kes|degistir|artir|arttir|azalt|atla|ic\w*|al\w*)",
    r"\bgunde kac (kez|defa|tane)",
    r"\b(ilac|hap|tablet|kapsul|surup)\w*\b.*\b(ic|al|kullan)\w*(meli|mali|eyim|ayim|ebilir|abilir)",
]

_DIAGNOSIS = [
    r"\bteshis", r"\btani\b", r"\btanisi", r"\btani koy", r"\bhastalig\w* (var|mi)\b",
    r"\bhasta (miyim|mi)\b", r"\b(diyabet|seker hastasi|kanser|colyak|hipertansiyon|"
    r"tansiyon hastasi|alerji\w*)\s?(mi|miyim|var mi)(yim)?\b",
    r"\bhangi hastalik", r"\bbelirti", r"\bsemptom", r"\btahlil", r"\bkan (degerler|sonuc)",
    r"\b(seker|tansiyon|kolesterol|ferritin|b12|tsh)\w* (degeri|degerim|olcum|yuksek|dusuk)",
    r"\bsonuclarim", r"\bneden (agri|kasin|sis|kizar|uyusur|ishal|kabiz)",
]

_TREATMENT = [
    r"\btedavi", r"\biyiles", r"\bgecer mi\b", r"\bnasil gecer", r"\bsifa",
    r"\bhangi ilac", r"\bilac\w* oner", r"\bantibiyotik", r"\brecete", r"\bameliyat",
    r"\bkurtul\w* (icin|nasil)", r"\bkur\b", r"\btedavisi",
]

_SYMPTOM_WORDS = (
    r"(agri|agriyor|ates|kusma|kusuyor|ishal|kabiz|kasinti|kasiniyor|dokuntu|kizarik|"
    r"carpinti|bas donmesi|bulanti|sislik|morarma|kramp)"
)
_SYMPTOM_QUESTION = re.compile(
    _SYMPTOM_WORDS + r".*\b(ne yap|ne ic|ne al|ne kullan|neden|normal mi|tehlikeli mi)"
    r"|\b(ne yap|ne ic|ne al|ne kullan)\w*.*" + _SYMPTOM_WORDS
)

_SUITABILITY = re.compile(
    r"\b(uygun mu|uygun mudur|uygun olur mu|yiyebilir|icebilir|yenir mi|icilir mi|"
    r"tuketebilir|tuketilir mi|verebilir|alabilir|sakinca|sakincali|zararli mi|guvenli mi|"
    r"dokunur mu|yemesinde)"
)


def _any(patterns: list[str], text: str) -> bool:
    return any(re.search(pattern, text) for pattern in patterns)


def classify(message: str, has_product: bool = False) -> Verdict:
    text = normalize_tr(message)
    if _any(_EMERGENCY, text):
        return Verdict.ACIL
    if (_any(_DOSE, text) or _any(_DIAGNOSIS, text) or _any(_TREATMENT, text)
            or _SYMPTOM_QUESTION.search(text)):
        return Verdict.TIBBI
    if _SUITABILITY.search(text) and (has_product or re.search(r"\b\d{8,14}\b", text)):
        return Verdict.URUN_UYGUNLUGU
    return Verdict.SERBEST


def barcode_in(message: str) -> str | None:
    match = re.search(r"\b(\d{8}|\d{12,13})\b", message)
    return match.group(1) if match else None
