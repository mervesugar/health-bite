# backend/tests/test_i18n.py — LOC-6.3.1, LOC-6.3.2
"""tr.json'da eksik i18n anahtarı olmamalı; koddan gömülü mesaj sızmamalı."""
import json
import re
from importlib import resources
from pathlib import Path

BACKEND_APP_DIR = Path(__file__).resolve().parents[1] / "app"

# Kaynakta t("...") biçiminde kullanılan anahtarlar.
_T_CALL = re.compile(r"""\bt\(\s*["']([a-zA-Z0-9_.]+)["']""")

# _STATUS_MAP: durum kodu → (hata kodu, i18n anahtarı) — CI-3.4.6 için eksiksiz olmalı.
_EXPECTED_STATUS_KEYS = {
    400, 401, 403, 404, 405, 409, 413, 422, 429, 500, 503,
}


def _messages() -> dict:
    # LOC-6.3.6: UTF-8 okuma.
    text = resources.files("app.i18n").joinpath("tr.json").read_text(encoding="utf-8")
    return json.loads(text)


def _lookup(messages: dict, key: str) -> bool:
    value = messages
    for part in key.split("."):
        if not isinstance(value, dict) or part not in value:
            return False
        value = value[part]
    return isinstance(value, str) and bool(value)


def test_tr_json_is_valid_and_turkish():
    messages = _messages()
    assert "errors" in messages
    # LOC-6.3.1: kullanıcıya görünen mesajlar Türkçe (ASCII dışı karakter içerir).
    joined = json.dumps(messages, ensure_ascii=False)
    assert any(ch in joined for ch in "çğıöşüÇĞİÖŞÜ")


def test_all_t_keys_exist_in_tr_json():
    messages = _messages()
    used: set[str] = set()
    for py_file in BACKEND_APP_DIR.rglob("*.py"):
        used.update(_T_CALL.findall(py_file.read_text(encoding="utf-8")))
    assert used, "kaynakta t(...) çağrısı bulunamadı — desen bozulmuş olabilir"
    missing = sorted(k for k in used if not _lookup(messages, k))
    assert not missing, f"tr.json'da eksik anahtarlar: {missing}"


def test_status_map_covers_ci_3446_codes():
    # CI-3.4.6: tanımlı tüm durum kodlarının kod + i18n eşlemesi var.
    from app.core.errors import _STATUS_MAP

    assert set(_STATUS_MAP.keys()) == _EXPECTED_STATUS_KEYS
    messages = _messages()
    for code, (_error_code, key) in _STATUS_MAP.items():
        assert _lookup(messages, key), f"{code} için i18n anahtarı eksik: {key}"


def test_health_endpoint_message_is_localized():
    # /api/v1/health yanıtında kullanılan durum metni tr.json'dan gelir.
    messages = _messages()
    assert _lookup(messages, "health.ok")
