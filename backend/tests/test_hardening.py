# backend/tests/test_hardening.py — NFR-5.3.7, CI-3.4.1, FR-4.13.2–4.13.3, NFR-5.3.5, NFR-5.3.13
"""Sertleştirme: HTTPS zorunluluğu ve uç × rol yetki matrisi.

Matris: her /api/v1 ucu jetonsuz çağrıldığında 401 (herkese açık uçlar hariç); yalnızca
yönetici uçları kullanıcıya 403; kullanıcı verisi uçları (sağlık, fiş, plan, sohbet, yemek,
profil, gizlilik) yöneticiye 403. Başka hesabın kaynağına erişim ilgili modül testlerinde
(test_profiles, test_receipts, test_plans, test_llm_meals) doğrulanır.
"""
import re

import pytest

from app.main import create_app
from tests.helpers import make_admin, register

PUBLIC = {
    ("GET", "/api/v1/health"),
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/refresh"),
    ("POST", "/api/v1/auth/password-reset/request"),
    ("POST", "/api/v1/auth/password-reset/confirm"),
}
USER_ONLY_PREFIXES = ("/api/v1/profiles", "/api/v1/consents", "/api/v1/health-info",
                      "/api/v1/privacy", "/api/v1/receipts", "/api/v1/meals",
                      "/api/v1/chat", "/api/v1/plans", "/api/v1/compatibility",
                      "/api/v1/products/scans")
SHARED = ("/api/v1/auth/", "/api/v1/announcements", "/api/v1/products")


def _routes():
    """OpenAPI belgesi tüm uçları (iç içe yönlendiriciler dahil) listeler."""
    schema = create_app().openapi()
    for path, ops in schema["paths"].items():
        if path.startswith("/api/v1"):
            for method in ops:
                if method in {"get", "post", "put", "patch", "delete"}:
                    yield method.upper(), path


def _concrete(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "1", path)


ROUTES = sorted(set(_routes()))


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if r not in PUBLIC])
def test_jetonsuz_istek_401(db_client, method, path):
    """FR-4.13.2: oturum gerektiren her uç jetonsuz istekte 401."""
    resp = db_client.request(method, _concrete(path))
    assert resp.status_code == 401, (method, path, resp.status_code)


@pytest.mark.parametrize(("method", "path"),
                         [r for r in ROUTES if r[1].startswith("/api/v1/admin")])
def test_yonetici_uclari_kullaniciya_403(db_client, method, path):
    """FR-4.11.1, NFR-5.3.5."""
    headers = register(db_client, "kullanici@example.com")
    resp = db_client.request(method, _concrete(path), headers=headers)
    assert resp.status_code == 403, (method, path, resp.status_code)


@pytest.mark.parametrize(
    ("method", "path"),
    [r for r in ROUTES if r[1].startswith(USER_ONLY_PREFIXES)
     and not r[1].startswith("/api/v1/products/") or r[1].startswith("/api/v1/products/scans")],
)
def test_kullanici_verisi_uclari_yoneticiye_403(db_client, method, path):
    """NFR-5.3.6: yönetici sağlık, fiş, plan, sohbet ve profil uçlarına erişemez."""
    if not path.startswith(USER_ONLY_PREFIXES):
        pytest.skip("paylaşılan uç")
    headers = make_admin(db_client, "yonetici@example.com")
    resp = db_client.request(method, _concrete(path), headers=headers)
    assert resp.status_code == 403, (method, path, resp.status_code)


@pytest.fixture
def https_env(monkeypatch):
    monkeypatch.setenv("REQUIRE_HTTPS", "true")


def test_https_zorunlu(https_env, db_client):
    """NFR-5.3.7 / CI-3.4.1: REQUIRE_HTTPS=true iken http istek 403; https geçer."""
    client = db_client
    plain = client.get("/api/v1/profiles", headers={"X-Forwarded-Proto": "http"})
    assert plain.status_code == 403
    assert plain.json()["code"] == "HTTPS_REQUIRED"
    secure = client.get("/api/v1/profiles", headers={"X-Forwarded-Proto": "https"})
    assert secure.status_code == 401
    assert client.get("/api/v1/health").status_code != 403
