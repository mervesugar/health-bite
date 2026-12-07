# backend/tests/test_auth_tokens.py — NFR-5.3.1–5.3.2, FR-4.1.5, FR-4.13.2–4.13.4, NFR-5.3.15
"""Jeton süreleri, çıkış/rotasyon/sıfırlama iptalleri, RBAC, güvenlik günlüğü.

NFR-5.3.2: erişim jetonu 15 dk, yenileme jetonu 7 gün; çıkış ve parola
değişiminde ikisi de geçersiz. FR-4.13.2: jetonsuz/geçersiz istek 401.
CI-3.4.7: jeton yalnızca Authorization: Bearer başlığında taşınır.
"""
import logging
from datetime import UTC, datetime, timedelta

import jwt as pyjwt

from app.core.config import get_settings
from app.core.security import (
    ACCESS_TOKEN_LIFETIME,
    REFRESH_TOKEN_LIFETIME,
    hash_password,
    validate_password_policy,
    verify_password,
)

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
REFRESH_URL = "/api/v1/auth/refresh"
LOGOUT_URL = "/api/v1/auth/logout"

VALID_REGISTER = {
    "email": "token@example.com",
    "password": "parola123",
    "aydinlatma_onay": True,
    "aydinlatma_metin_surumu": "v1.0",
}


def _register(db_client):
    response = db_client.post(REGISTER_URL, json=VALID_REGISTER)
    assert response.status_code == 201
    return response.json()


def _bearer(body: dict) -> dict:
    return {"Authorization": f"Bearer {body['access_token']}"}


def _decode(token: str) -> dict:
    return pyjwt.decode(token, get_settings().SECRET_KEY, algorithms=["HS256"])


# --- NFR-5.3.1: Argon2id ve parola kuralı (birim testler) ---
def test_password_hash_is_argon2id():
    hashed = hash_password("parola123")
    assert hashed.startswith("$argon2id$")
    assert verify_password("parola123", hashed)
    assert not verify_password("yanlis000", hashed)


def test_password_policy_rules():
    assert validate_password_policy("parola123")
    assert not validate_password_policy("kisa1")  # < 8 karakter
    assert not validate_password_policy("12345678")  # harf yok
    assert not validate_password_policy("parolam")  # rakam yok


# --- NFR-5.3.2: jeton süreleri ---
def test_access_token_lifespan_is_15_minutes(db_client):
    body = _register(db_client)
    payload = _decode(body["access_token"])
    assert payload["exp"] - payload["iat"] == 15 * 60
    assert body["expires_in"] == 15 * 60
    assert int(ACCESS_TOKEN_LIFETIME.total_seconds()) == 15 * 60


def test_refresh_token_lifespan_is_7_days(db_client):
    body = _register(db_client)
    assert body["refresh_expires_in"] == 7 * 24 * 60 * 60
    assert int(REFRESH_TOKEN_LIFETIME.total_seconds()) == 7 * 24 * 60 * 60


# --- FR-4.13.2, CI-3.4.7 ---
def test_request_without_token_gets_401(db_client):
    response = db_client.get("/api/v1/demo-auth/me")
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_token_in_query_string_not_accepted(db_client):
    # CI-3.4.7: jeton URL'de taşınmaz; yalnızca Authorization başlığı okunur.
    body = _register(db_client)
    response = db_client.get(
        "/api/v1/demo-auth/me", params={"access_token": body["access_token"]}
    )
    assert response.status_code == 401


def test_expired_access_token_gets_401(db_client):
    body = _register(db_client)
    user_id = body["user"]["id"]
    now = datetime.now(UTC)
    expired = pyjwt.encode(
        {
            "sub": str(user_id),
            "role": "KULLANICI",
            "jti": "suresi-dolan-jti",
            "gen": 0,
            "iat": int((now - timedelta(minutes=20)).timestamp()),
            "exp": int((now - timedelta(minutes=5)).timestamp()),
            "type": "access",
        },
        get_settings().SECRET_KEY,
        algorithm="HS256",
    )
    response = db_client.get(
        "/api/v1/demo-auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert response.status_code == 401


def test_garbage_token_gets_401(db_client):
    response = db_client.get(
        "/api/v1/demo-auth/me", headers={"Authorization": "Bearer bu-bir-jwt-degil"}
    )
    assert response.status_code == 401


# --- FR-4.1.5 / NFR-5.3.2: çıkış iki jetonu da geçersiz kılar ---
def test_logout_invalidates_both_tokens(db_client):
    body = _register(db_client)

    logout = db_client.post(
        LOGOUT_URL, json={"refresh_token": body["refresh_token"]}, headers=_bearer(body)
    )
    assert logout.status_code == 200

    # Eski erişim jetonu 401 alır.
    me = db_client.get("/api/v1/demo-auth/me", headers=_bearer(body))
    assert me.status_code == 401

    # Eski yenileme jetonu da 401 alır.
    refresh = db_client.post(REFRESH_URL, json={"refresh_token": body["refresh_token"]})
    assert refresh.status_code == 401


def test_logout_requires_valid_access_token(db_client):
    body = _register(db_client)
    # FR-4.13.2: jetonsuz çıkış denemesi 401.
    response = db_client.post(LOGOUT_URL, json={"refresh_token": body["refresh_token"]})
    assert response.status_code == 401


# --- NFR-5.3.2 / FR-4.13.4: yenileme rotasyonu ---
def test_refresh_rotation_revokes_old_token(db_client):
    body = _register(db_client)

    rotated = db_client.post(REFRESH_URL, json={"refresh_token": body["refresh_token"]})
    assert rotated.status_code == 200
    new_body = rotated.json()
    assert new_body["access_token"] != body["access_token"]
    assert new_body["refresh_token"] != body["refresh_token"]

    # Rotasyonda eski jeton geçersiz kalır.
    reuse = db_client.post(REFRESH_URL, json={"refresh_token": body["refresh_token"]})
    assert reuse.status_code == 401
    assert reuse.json()["code"] == "INVALID_REFRESH_TOKEN"

    # Yeni jeton çalışır.
    again = db_client.post(REFRESH_URL, json={"refresh_token": new_body["refresh_token"]})
    assert again.status_code == 200


def test_expired_refresh_token_rejected(db_client, monkeypatch):
    import app.api.v1.auth as auth_module

    body = _register(db_client)
    # 7 gün geçti: jeton süresi dolmuş sayılır.
    monkeypatch.setattr(
        auth_module,
        "_utcnow",
        lambda: datetime.now(UTC) + timedelta(days=8),
    )
    response = db_client.post(REFRESH_URL, json={"refresh_token": body["refresh_token"]})
    assert response.status_code == 401


# --- NFR-5.3.2 / SPEC karar 12: parola değişimi tüm jetonları iptal eder ---
def test_password_reset_invalidates_all_sessions(db_client, fake_email_sender):
    first = _register(db_client)
    # İkinci oturum (aynı hesap, başka jeton çifti).
    second = db_client.post(
        LOGIN_URL,
        json={"email": "token@example.com", "password": "parola123"},
    ).json()

    reset_request = db_client.post(
        "/api/v1/auth/password-reset/request", json={"email": "token@example.com"}
    )
    assert reset_request.status_code == 200
    token = fake_email_sender.sent[0][1].split("token=")[1]

    confirm = db_client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "yeniparola456"},
    )
    assert confirm.status_code == 200

    # Eski erişim jetonları geçersiz (token_generation arttı).
    assert db_client.get("/api/v1/demo-auth/me", headers=_bearer(first)).status_code == 401
    assert db_client.get("/api/v1/demo-auth/me", headers=_bearer(second)).status_code == 401

    # Tüm yenileme jetonları iptal.
    for body in (first, second):
        response = db_client.post(REFRESH_URL, json={"refresh_token": body["refresh_token"]})
        assert response.status_code == 401


def test_expired_reset_token_rejected(db_client, fake_email_sender, monkeypatch):
    import app.api.v1.auth as auth_module

    _register(db_client)
    db_client.post(
        "/api/v1/auth/password-reset/request", json={"email": "token@example.com"}
    )
    token = fake_email_sender.sent[0][1].split("token=")[1]
    # FR-4.1.6: 30 dakika geçti.
    monkeypatch.setattr(
        auth_module,
        "_utcnow",
        lambda: datetime.now(UTC) + timedelta(minutes=31),
    )
    response = db_client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "yeniparola456"},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_RESET_TOKEN"


# --- FR-4.13.3 / NFR-5.3.5: rol denetimi ---
def test_require_role_rejects_regular_user(db_client):
    body = _register(db_client)
    response = db_client.get("/api/v1/demo-auth/admin-only", headers=_bearer(body))
    assert response.status_code == 403
    assert response.json()["code"] == "FORBIDDEN"


def test_require_role_allows_admin(db_client):
    _register(db_client)
    promoted = db_client.post(
        "/api/v1/demo-auth/make-admin", json={"email": "token@example.com"}
    )
    assert promoted.status_code == 200

    body = db_client.post(
        LOGIN_URL, json={"email": "token@example.com", "password": "parola123"}
    ).json()
    response = db_client.get("/api/v1/demo-auth/admin-only", headers=_bearer(body))
    assert response.status_code == 200
    assert response.json()["ok"] is True


# --- NFR-5.3.15: güvenlik günlüğü sağlık verisi içermez ---
def test_security_log_has_no_sensitive_data(db_client, caplog):
    _register(db_client)
    with caplog.at_level(logging.INFO, logger="security"):
        _login_wrong = db_client.post(
            LOGIN_URL, json={"email": "token@example.com", "password": "yanlis000"}
        )
        assert _login_wrong.status_code == 401
        db_client.post(
            LOGIN_URL, json={"email": "token@example.com", "password": "parola123"}
        )
    logged = " ".join(record.getMessage() for record in caplog.records)
    assert "LOGIN_FAILURE" in logged
    assert "LOGIN_SUCCESS" in logged
    # Parola ve jeton günlüğe yazılmaz.
    assert "yanlis000" not in logged
    assert "parola123" not in logged
