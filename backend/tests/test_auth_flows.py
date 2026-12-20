# backend/tests/test_auth_flows.py — FR-4.1.1–4.1.6, NFR-5.3.1–5.3.3, LR-6.2.2, A1–A5
"""Bölüm 4.1.2 alternatif akışları A1–A5 (Faz 2 kabul ölçütü).

A1 e-posta kayıtlı · A2 parola kuralı · A3 zorunlu alan / aydınlatma onayı
· A4 5 hatalı girişte 15 dk kilit + kalan süre · A5 parola sıfırlama.
Tüm veriler sentetiktir (DB-6.1.11).
"""
import pytest

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"

VALID_REGISTER = {
    "email": "merve@example.com",
    "password": "parola123",
    "aydinlatma_onay": True,
    "aydinlatma_metin_surumu": "v1.0",
}


def _register(db_client, payload=None):
    return db_client.post(REGISTER_URL, json=payload or VALID_REGISTER)


def _login(db_client, email="merve@example.com", password="parola123"):
    return db_client.post(LOGIN_URL, json={"email": email, "password": password})


# --- Temel akış: FR-4.1.1, FR-4.1.4 ---
def test_register_and_login(db_client):
    response = _register(db_client)
    assert response.status_code == 201
    body = response.json()
    # FR-4.1.4: erişim + yenileme jetonu çifti.
    assert body["access_token"] and body["refresh_token"]
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == VALID_REGISTER["email"]
    assert body["user"]["role"] == "KULLANICI"  # NFR-5.3.5

    login_response = _login(db_client)
    assert login_response.status_code == 200
    assert login_response.json()["access_token"]


# --- A1: e-posta başka hesapta kayıtlı (FR-4.1.2) ---
def test_a1_duplicate_email_rejected(db_client):
    assert _register(db_client).status_code == 201
    second = _register(db_client)
    assert second.status_code == 409
    body = second.json()
    assert body["code"] == "EMAIL_ALREADY_EXISTS"
    assert body["field"] == "email"
    # A1: kullanıcı giriş ekranına yönlendirilir.
    assert "giriş" in body["message"].lower()


# --- A2: parola kurala uymaz (NFR-5.3.1, FR-4.13.1) ---
@pytest.mark.parametrize(
    "weak_password",
    ["kisa1", "12345678", "parolam", "par12"],
)
def test_a2_password_policy_rejected(db_client, weak_password):
    payload = {**VALID_REGISTER, "password": weak_password}
    response = _register(db_client, payload)
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["field"] == "password"
    # A2: parola kuralı mesajı alanın altında gösterilir.
    assert "8 karakter" in body["message"]
    assert "rakam" in body["message"]


# --- A3: zorunlu alan boş / onay yok (FR-4.13.1, FR-4.1.3, LR-6.2.2) ---
def test_a3_missing_required_fields(db_client):
    # Eksik aydınlatma alanı.
    response = db_client.post(
        REGISTER_URL,
        json={
            "email": "a@example.com",
            "password": "parola123",
            "aydinlatma_metin_surumu": "v1.0",
        },
    )
    assert response.status_code == 422
    assert response.json()["field"] == "aydinlatma_onay"

    # FR-4.1.3 / LR-6.2.2: onay kutusu işaretlenmezse hesap oluşturulmaz.
    response = _register(db_client, {**VALID_REGISTER, "aydinlatma_onay": False})
    assert response.status_code == 422
    assert response.json()["field"] == "aydinlatma_onay"

    # Metin sürümü boş.
    response = _register(db_client, {**VALID_REGISTER, "aydinlatma_metin_surumu": ""})
    assert response.status_code == 422
    assert response.json()["field"] == "aydinlatma_metin_surumu"

    # Geçersiz e-posta biçimi.
    response = _register(db_client, {**VALID_REGISTER, "email": "gecersiz-adres"})
    assert response.status_code == 422
    assert response.json()["field"] == "email"


# --- A4: 5 hatalı girişte 15 dk kilit (NFR-5.3.3) ---
def test_a4_lockout_after_five_failures(db_client):
    _register(db_client)

    for _ in range(4):
        response = _login(db_client, password="yanlis000")
        assert response.status_code == 401
        assert response.json()["code"] == "INVALID_CREDENTIALS"

    # 5. hatalı deneme kilidi tetikler ve kalan süreyi bildirir.
    fifth = _login(db_client, password="yanlis000")
    assert fifth.status_code == 423
    body = fifth.json()
    assert body["code"] == "ACCOUNT_LOCKED"
    # NFR-5.3.3: kalan süre saniye cinsinden yanıtta.
    assert "kilitlendi" in body["message"]
    retry_after = fifth.headers.get("Retry-After")
    assert retry_after is not None
    assert 0 < int(retry_after) <= 15 * 60

    # Kilitliyken doğru parola bile kabul edilmez.
    locked = _login(db_client, password="parola123")
    assert locked.status_code == 423
    assert locked.json()["code"] == "ACCOUNT_LOCKED"


# --- A5: parolamı unuttum (FR-4.1.6) ---
@pytest.mark.parametrize("host,tls", [("", True), ("smtp.example.com", False)])
def test_reset_requires_configured_tls(db_client, monkeypatch, host, tls):
    from app.core.config import get_settings
    from app.integrations.email import get_email_sender

    _register(db_client)
    db_client.app.dependency_overrides.pop(get_email_sender)
    monkeypatch.setattr(get_settings(), "SMTP_HOST", host)
    monkeypatch.setattr(get_settings(), "SMTP_USE_TLS", tls)
    for email in ("merve@example.com", "unknown@example.com"):
        resp = db_client.post("/api/v1/auth/password-reset/request", json={"email": email})
        assert resp.status_code == 503
        assert resp.json()["code"] == "EMAIL_UNAVAILABLE"


def test_reset_delivery_failure_is_private(db_client, fake_email_sender, monkeypatch, caplog):
    async def fail(email, url):
        raise OSError(f"{email} {url}")

    _register(db_client)
    monkeypatch.setattr(fake_email_sender, "send_password_reset", fail)
    path = "/api/v1/auth/password-reset/request"
    known = db_client.post(path, json={"email": "merve@example.com"})
    unknown = db_client.post(path, json={"email": "unknown@example.com"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert "SMTP_RESET_FAILED" in caplog.text
    assert "merve@example.com" not in caplog.text
    assert "?token=" not in caplog.text


def test_a5_password_reset_flow(db_client, fake_email_sender):
    _register(db_client)

    known = db_client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "merve@example.com"},
    )
    unknown = db_client.post(
        "/api/v1/auth/password-reset/request",
        json={"email": "kayitli-olmayan@example.com"},
    )
    # A5: adres kayıtlı olsun olmasın aynı mesaj.
    assert known.status_code == 200 and unknown.status_code == 200
    assert known.json() == unknown.json()

    # Yalnızca kayıtlı adrese bağlantı gider (CI-3.4.13: içerik sıfırlama bağlantısı).
    assert len(fake_email_sender.sent) == 1
    to_email, reset_url = fake_email_sender.sent[0]
    assert to_email == "merve@example.com"
    assert "/parola-sifirla?token=" in reset_url
    token = reset_url.split("token=")[1]

    # Yeni parolayla onaylama.
    confirm = db_client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "yeniparola456"},
    )
    assert confirm.status_code == 200

    # Eski parola artık geçersiz, yeni parola geçerli.
    assert _login(db_client, password="parola123").status_code == 401
    assert _login(db_client, password="yeniparola456").status_code == 200

    # FR-4.1.6: jeton tek kullanımlık.
    reuse = db_client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "baskaparola789"},
    )
    assert reuse.status_code == 400
    assert reuse.json()["code"] == "INVALID_RESET_TOKEN"


# --- Yanlış e-posta ile yanlış parola aynı yanıtı alır (bilgi sızmaz) ---
def test_unknown_email_same_error_as_wrong_password(db_client):
    _register(db_client)
    unknown = _login(db_client, email="yok@example.com", password="yanlis000")
    wrong = _login(db_client, password="yanlis000")
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
