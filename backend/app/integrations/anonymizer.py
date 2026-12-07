# backend/app/integrations/anonymizer.py — NFR-5.3.12, LR-6.2.3
"""Dış servis izolasyonu: Google Cloud Vision, LLM ve Open Food Facts'e kişisel veri gitmez.

NFR-5.3.12: dış servislere ad, e-posta, kullanıcı/profil kimliği gönderilmez; yalnızca
görüntü, barkod, içerik listesi ve "gluten alerjisi var" gibi anonim etiketler gider.
Tüm dış istekler bu modülden geçer:
- build_anonymous_labels: profilin sağlık kayıtlarından anonim etiket listesi üretir.
- assert_no_personal_data: giden yükü e-posta / kimlik / ad desenleri için tarar; bulursa
  PersonalDataLeak yükseltir ve istek gönderilmez.
"""
import json
import re
from collections.abc import Iterable
from typing import Any

from app.core.i18n import t

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# Kimlik alanı adları (JSON anahtarı olarak) — değerleri ne olursa olsun yasak.
_FORBIDDEN_KEYS = {
    "email", "e_posta", "eposta", "user_id", "userid", "profile_id", "profileid",
    "name", "ad", "soyad", "full_name", "kullanici", "user", "profile", "birth_date",
    "dogum_tarihi", "phone", "telefon", "tckn",
}
_TCKN_RE = re.compile(r"(?<!\d)[1-9]\d{10}(?!\d)")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?90|0)?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)")


class PersonalDataLeak(Exception):
    """Giden istekte kişisel veri deseni bulundu; istek engellendi."""


def _walk_keys(value: Any) -> Iterable[str]:
    if isinstance(value, dict):
        for key, inner in value.items():
            yield str(key)
            yield from _walk_keys(inner)
    elif isinstance(value, (list, tuple)):
        for inner in value:
            yield from _walk_keys(inner)


def assert_no_personal_data(*payloads: Any, forbidden_values: Iterable[str] = ()) -> None:
    """Giden yükte e-posta, TCKN, telefon, kimlik anahtarı ya da verilen değerler varsa engeller.

    `forbidden_values`: çağıranın bildiği kullanıcı adları/e-postaları (örn. profil adları);
    bunlardan biri yükte geçerse istek gönderilmez.
    """
    for payload in payloads:
        for key in _walk_keys(payload):
            if key.lower() in _FORBIDDEN_KEYS:
                raise PersonalDataLeak(f"key:{key}")
        text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
        if _EMAIL_RE.search(text):
            raise PersonalDataLeak("email")
        if _TCKN_RE.search(text):
            raise PersonalDataLeak("national_id")
        if _PHONE_RE.search(text):
            raise PersonalDataLeak("phone")
        lowered = text.casefold()
        for value in forbidden_values:
            cleaned = (value or "").strip().casefold()
            # Ad tam kelime olarak aranır ("Ece" ≠ "mercek", "Ali" ≠ "kaliteli").
            if len(cleaned) >= 2 and re.search(
                rf"(?<!\w){re.escape(cleaned)}(?!\w)", lowered
            ):
                raise PersonalDataLeak("known_identifier")


def build_anonymous_labels(records: Iterable[tuple[str, str]]) -> list[str]:
    """(tür, değer) çiftlerinden anonim etiketler üretir: "Süt ... alerjisi var" gibi.

    Ad, yaş, kimlik içermez; aynı etiket bir kez yer alır.
    """
    templates = {
        "ALERJI": "anonymizer.label_allergy",
        "KRONIK_HASTALIK": "anonymizer.label_chronic",
        "ILAC": "anonymizer.label_drug",
    }
    labels: list[str] = []
    for kind, value in records:
        key = templates.get(kind)
        if key is None or not value:
            continue
        label = t(key, value=value.strip())
        if label not in labels:
            labels.append(label)
    return labels
