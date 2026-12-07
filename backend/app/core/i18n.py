# backend/app/core/i18n.py — LOC-6.3.1, LOC-6.3.2
"""Dil dosyasından mesaj okuma.

Pilot yalnızca Türkçe (tr-TR); ikinci dil yalnızca yeni bir dil dosyası eklenerek
desteklenir (LOC-6.3.1, LOC-6.3.2).
"""
import json
import logging
from importlib import resources
from typing import Any

logger = logging.getLogger(__name__)

_CACHE: dict[str, dict[str, Any]] = {}


def _load_messages() -> dict[str, Any]:
    if "tr" not in _CACHE:
        # LOC-6.3.6: tüm metin UTF-8.
        text = resources.files("app.i18n").joinpath("tr.json").read_text(encoding="utf-8")
        _CACHE["tr"] = json.loads(text)
    return _CACHE["tr"]


def t(key: str, **kwargs: Any) -> str:
    """`tr.json` içindeki anahtarın değerini döndürür.

    Anahtar eksikse anahtarın kendisini döndürür ve günlüğe yazar; kullanıcıya
    ç ham JSON ya da hata gösterilmez. Eksik anahtar testle yakalanır (test_i18n.py).
    """
    messages = _load_messages()
    value: Any = messages
    for part in key.split("."):
        if not isinstance(value, dict) or part not in value:
            logger.warning("i18n anahtarı eksik: %s", key)
            return key
        value = value[part]
    if not isinstance(value, str):
        logger.warning("i18n anahtarı metin değil: %s", key)
        return key
    return value.format(**kwargs) if kwargs else value
