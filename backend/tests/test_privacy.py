# backend/tests/test_privacy.py — FR-4.9.1–4.9.8, NFR-5.3.3, NFR-5.3.4, NFR-5.3.14, DB-6.1.8
"""Faz 5 KVKK gizlilik testleri (UC-11).

Doğrulanır:
- POST /privacy/export: parola zorunluluğu, JSON ve PDF biçimlerinde akışla
  indirme, dosyanın sunucuda saklanmaması (bellekte üretilir), fiş/plan
  bölümlerinin yer tutucusu (FR-4.9.6–4.9.7).
- POST /privacy/delete-health-data: onay ve profil seçimi zorunluluğu,
  seçilen profillerin kayıtlarının tek transaction'da silinmesi, silme
  sonrası 0 kayıt (NFR-5.3.14), A5 "Silinecek sağlık bilgisi bulunmuyor",
  A3 hata durumunda rollback (DB-6.1.8), BOLA ve 404.
- POST /privacy/close-account: hesaba bağlı tüm verinin silinmesi ve oturumun
  sonlanması (FR-4.9.8, BR-5.5.18).
- A1: parola denemeleri giriş kilidi sayacını paylaşır (NFR-5.3.3).
- SISTEM_YONETICISI tüm /privacy uçlarından 403 alır (NFR-5.3.6).
Tüm test verileri sentetiktir (DB-6.1.11).
"""
import asyncio

import pytest
from sqlalchemy import text

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
REFRESH_URL = "/api/v1/auth/refresh"
PROFILES_URL = "/api/v1/profiles"
CONSENT_HEALTH_URL = "/api/v1/consents/health"
HEALTH_INFO_URL = "/api/v1/health-info"
PRIVACY_URL = "/api/v1/privacy"

PASSWORD = "parola123"


def _register_and_headers(db_client, email: str) -> dict[str, str]:
    resp = db_client.post(
        REGISTER_URL,
        json={
            "email": email,
            "password": PASSWORD,
            "aydinlatma_onay": True,
            "aydinlatma_metin_surumu": "v1.0",
        },
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _create_owner_profile(db_client, headers: dict[str, str], **overrides) -> int:
    payload = {
        "name": "Sentetik Sahip",
        "birth_date": "1994-06-15",
        "height_cm": 172.0,
        "weight_kg": 68.0,
        "is_owner": True,
    }
    payload.update(overrides)
    resp = db_client.post(PROFILES_URL, json=payload, headers=headers)
    assert resp.status_code == 201
    return resp.json()["id"]


def _create_family_profile(db_client, headers: dict[str, str], **overrides) -> int:
    payload = {
        "name": "Sentetik Aile",
        "birth_date": "1992-04-20",
        "relation": "Eş",
        "height_cm": 165.0,
        "weight_kg": 60.0,
        "is_owner": False,
        "declaration_given": True,
    }
    payload.update(overrides)
    resp = db_client.post(PROFILES_URL, json=payload, headers=headers)
    assert resp.status_code == 201
    return resp.json()["id"]


def _grant_health_consent(db_client, headers: dict[str, str]) -> None:
    resp = db_client.post(
        CONSENT_HEALTH_URL, json={"approved": True, "text_version": "v1.0"}, headers=headers
    )
    assert resp.status_code == 201


def _add_health_records(db_client, headers: dict[str, str], profile_id: int) -> int:
    resp = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": profile_id,
            "records": [
                {"kind": "ALERJI", "value": "sut", "source": "ELLE"},
                {"kind": "KRONIK_HASTALIK", "value": "Diyabet", "source": "ELLE"},
            ],
        },
        headers=headers,
    )
    assert resp.status_code == 201
    return len(resp.json()["items"])


def _run_db(db_client, coro):
    return asyncio.run(coro)


def _scalar(db_client, sql: str) -> int:
    async def _query():
        engine = db_client.app.state.test_engine
        async with engine.connect() as conn:
            result = await conn.execute(text(sql))
            return int(result.scalar_one())

    return _run_db(db_client, _query())


def _setup_user_with_two_profiles(db_client, email: str):
    headers = _register_and_headers(db_client, email)
    owner_id = _create_owner_profile(db_client, headers)
    family_id = _create_family_profile(db_client, headers)
    _grant_health_consent(db_client, headers)
    _add_health_records(db_client, headers, owner_id)
    _add_health_records(db_client, headers, family_id)
    return headers, owner_id, family_id


# --- FR-4.9.6, FR-4.9.7: Verilerimi indir (JSON) ---
def test_export_json_streams_full_data(db_client):
    headers, owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "indir-json@example.com"
    )
    # Kilo geçmişi oluşsun diye kiloyu güncelle (FR-4.1.10).
    updated = db_client.patch(
        f"{PROFILES_URL}/{owner_id}", json={"weight_kg": 70.0}, headers=headers
    )
    assert updated.status_code == 200

    resp = db_client.post(
        f"{PRIVACY_URL}/export", json={"password": PASSWORD, "format": "json"}, headers=headers
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    assert resp.headers["content-disposition"] == 'attachment; filename="healthbite-verilerim.json"'

    body = resp.json()
    assert body["hesap"]["eposta"] == "indir-json@example.com"
    assert body["hesap"]["kayit_tarihi"] is not None
    # FR-4.9.6: fiş (Faz 11) ve plan (Faz 14) bölümleri yer tutucu olarak döner.
    assert body["fisler"] == []
    assert body["planlar"] == []
    # Rızalar: aydınlatma + sağlık açık rızası.
    consent_types = {item["tur"] for item in body["rizalar"]}
    assert consent_types == {"AYDINLATMA", "SAGLIK_ACIK_RIZA"}
    # İki profil, sağlık kayıtları uygulama katmanında çözülmüş olarak.
    profiles = {item["id"]: item for item in body["profiller"]}
    assert set(profiles) == {owner_id, family_id}
    owner_values = [rec["deger"] for rec in profiles[owner_id]["saglik_kayitlari"]]
    assert "Süt ve süt ürünleri (laktoz dahil)" in owner_values
    assert "Diyabet" in owner_values
    # Kilo geçmişi güncellemeden doğdu.
    assert len(profiles[owner_id]["kilo_gecmisi"]) == 1
    assert profiles[owner_id]["kilo_gecmisi"][0]["kilo_kg"] == 68.0

    # FR-4.9.7: dosya sunucuda saklanmaz — ihracat veriyi değiştirmez.
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 4


# --- FR-4.9.6: Verilerimi indir (PDF, Türkçe karakterli gömülü yazı tipi) ---
def test_export_pdf_with_turkish_characters(db_client):
    headers, owner_id, _family_id = _setup_user_with_two_profiles(
        db_client, "indir-pdf@example.com"
    )
    # Türkçe karakterli profil adı PDF'te doğru görüntülenmelidir.
    renamed = db_client.patch(
        f"{PROFILES_URL}/{owner_id}", json={"name": "ŞğİıÇçÖöÜüş Test"}, headers=headers
    )
    assert renamed.status_code == 200

    resp = db_client.post(
        f"{PRIVACY_URL}/export", json={"password": PASSWORD, "format": "pdf"}, headers=headers
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/pdf")
    assert resp.headers["content-disposition"] == 'attachment; filename="healthbite-verilerim.pdf"'
    # Geçerli bir PDF (sihir baytları) ve boş olmayan gövde.
    assert resp.content[:5] == b"%PDF-"
    assert len(resp.content) > 1000


# --- A1, NFR-5.3.4: parola zorunluluğu ---
def test_export_wrong_password_rejected_without_leaking_data(db_client):
    headers, _owner_id, _family_id = _setup_user_with_two_profiles(
        db_client, "yanlis-parola@example.com"
    )
    resp = db_client.post(
        f"{PRIVACY_URL}/export",
        json={"password": "yanlis123", "format": "json"},
        headers=headers,
    )
    assert resp.status_code == 401
    assert resp.json()["code"] == "INVALID_CREDENTIALS"
    assert resp.json()["field"] == "password"
    # Başarısız denemede veri sızmaz.
    assert "yanlis-parola@example.com" not in resp.text


# --- A1, NFR-5.3.3: parola denemeleri giriş kilidi sayacını paylaşır ---
def test_password_attempts_share_login_lockout(db_client):
    headers, _owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "kilit-sayac@example.com"
    )
    payload = {"password": "yanlis123", "profile_ids": [family_id], "confirmed": True}

    # 1–4. yanlış deneme: 401.
    for _ in range(4):
        resp = db_client.post(f"{PRIVACY_URL}/delete-health-data", json=payload, headers=headers)
        assert resp.status_code == 401

    # 5. yanlış deneme: hesap 15 dk kilitlenir (423 + Retry-After).
    fifth = db_client.post(f"{PRIVACY_URL}/delete-health-data", json=payload, headers=headers)
    assert fifth.status_code == 423
    assert fifth.json()["code"] == "ACCOUNT_LOCKED"
    assert int(fifth.headers["retry-after"]) > 0

    # Kilitliyken doğru parola da reddedilir; hiçbir kayıt silinmez.
    locked = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [family_id], "confirmed": True},
        headers=headers,
    )
    assert locked.status_code == 423
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 4


# --- FR-4.9.2: onay ve seçim zorunluluğu ---
def test_delete_health_data_confirmation_and_selection_required(db_client):
    headers, _owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "onay-secim@example.com"
    )

    unconfirmed = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [family_id], "confirmed": False},
        headers=headers,
    )
    assert unconfirmed.status_code == 422
    assert unconfirmed.json()["field"] == "confirmed"

    empty_selection = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [], "confirmed": True},
        headers=headers,
    )
    assert empty_selection.status_code == 422
    assert empty_selection.json()["field"] == "profile_ids"

    wrong_password = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": "yanlis123", "profile_ids": [family_id], "confirmed": True},
        headers=headers,
    )
    assert wrong_password.status_code == 401
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 4


# --- FR-4.9.1, FR-4.9.4, FR-4.9.5, NFR-5.3.14 ---
def test_delete_health_data_deletes_selected_profiles_records(db_client):
    headers, owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "sil-secili@example.com"
    )

    resp = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [family_id], "confirmed": True},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    # FR-4.9.4: onay mesajı silinen profilleri belirtir.
    assert body["deleted_profiles"] == [{"id": family_id, "name": "Sentetik Aile"}]
    assert body["deleted_records"] == 2
    assert "Sentetik Aile" in body["message"]

    # NFR-5.3.14: silme sonrası sorguda 0 kayıt; diğer profil etkilenmez.
    sql = f"SELECT COUNT(*) FROM health_records WHERE profile_id = {family_id}"
    assert _scalar(db_client, sql) == 0
    remaining = db_client.get(f"{HEALTH_INFO_URL}?profile_id={owner_id}", headers=headers).json()
    assert remaining["total"] == 2

    # A5: kayıt kalmayınca "Silinecek sağlık bilgisi bulunmuyor".
    again = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [family_id], "confirmed": True},
        headers=headers,
    )
    assert again.status_code == 200
    assert again.json()["message"] == "Silinecek sağlık bilgisi bulunmuyor."
    assert again.json()["deleted_records"] == 0


# --- NFR-5.3.5, BR-5.5.1: BOLA ve 404 ---
def test_delete_health_data_bola_and_unknown_profile(db_client):
    headers_a, _owner_a, family_a = _setup_user_with_two_profiles(
        db_client, "bola-sahip@example.com"
    )
    headers_b, _owner_b, _family_b = _setup_user_with_two_profiles(
        db_client, "bola-diger@example.com"
    )

    # B, A'nın profili için silme isteği yaparsa 403 alır ve içerik sızmaz.
    foreign = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [family_a], "confirmed": True},
        headers=headers_b,
    )
    assert foreign.status_code == 403
    assert foreign.json()["code"] == "FORBIDDEN"
    assert "Sentetik Aile" not in foreign.text
    assert db_client.get(HEALTH_INFO_URL, headers=headers_a).json()["total"] == 4

    # Var olmayan profil: 404.
    unknown = db_client.post(
        f"{PRIVACY_URL}/delete-health-data",
        json={"password": PASSWORD, "profile_ids": [99999], "confirmed": True},
        headers=headers_a,
    )
    assert unknown.status_code == 404


# --- A3, DB-6.1.8: hata durumunda rollback, hiçbir kayıt silinmez ---
def test_delete_health_data_rollback_on_error(db_client, monkeypatch):
    headers, _owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "rollback-kvkk@example.com"
    )

    async def _failing_delete(db, user_id, profile_ids):
        raise RuntimeError("simule-edilen-silme-hatasi")

    monkeypatch.setattr("app.api.v1.privacy._delete_health_records", _failing_delete)

    with pytest.raises(RuntimeError, match="simule-edilen-silme-hatasi"):
        db_client.post(
            f"{PRIVACY_URL}/delete-health-data",
            json={"password": PASSWORD, "profile_ids": [family_id], "confirmed": True},
            headers=headers,
        )

    # Rollback: hiçbir kayıt silinmedi.
    assert _scalar(db_client, "SELECT COUNT(*) FROM health_records") == 4
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 4


# --- FR-4.9.8, BR-5.5.18, DB-6.1.8: hesabı kapat ---
def test_close_account_deletes_everything_and_ends_session(db_client):
    headers, owner_id, family_id = _setup_user_with_two_profiles(
        db_client, "kapat@example.com"
    )
    login = db_client.post(
        LOGIN_URL, json={"email": "kapat@example.com", "password": PASSWORD}
    )
    assert login.status_code == 200
    refresh_token = login.json()["refresh_token"]

    # Onaysız istek reddedilir (FR-4.9.2).
    unconfirmed = db_client.post(
        f"{PRIVACY_URL}/close-account",
        json={"password": PASSWORD, "confirmed": False},
        headers=headers,
    )
    assert unconfirmed.status_code == 422

    closed = db_client.post(
        f"{PRIVACY_URL}/close-account",
        json={"password": PASSWORD, "confirmed": True},
        headers=headers,
    )
    assert closed.status_code == 200
    assert closed.json()["message"] == (
        "Hesabınız ve hesabınıza bağlı tüm veriler kalıcı olarak silindi."
    )

    # Hesaba bağlı tüm veri tek transaction'da silindi (users + cascade).
    for table in (
        "users",
        "profiles",
        "health_records",
        "weight_history",
        "consents",
        "refresh_tokens",
        "password_reset_tokens",
    ):
        assert _scalar(db_client, f"SELECT COUNT(*) FROM {table}") == 0, table

    # Oturum sonlandı: eski erişim jetonu, yenileme jetonu ve giriş reddedilir.
    assert db_client.get(PROFILES_URL, headers=headers).status_code == 401
    refresh_resp = db_client.post(REFRESH_URL, json={"refresh_token": refresh_token})
    assert refresh_resp.status_code == 401
    relogin = db_client.post(
        LOGIN_URL, json={"email": "kapat@example.com", "password": PASSWORD}
    )
    assert relogin.status_code == 401


# --- NFR-5.3.6: SISTEM_YONETICISI /privacy uçlarına erişemez ---
def test_admin_role_forbidden_on_all_privacy_endpoints(db_client):
    _register_and_headers(db_client, "admin-kvkk@example.com")
    assert (
        db_client.post(
            "/api/v1/demo-auth/make-admin", json={"email": "admin-kvkk@example.com"}
        ).status_code
        == 200
    )
    admin_login = db_client.post(
        LOGIN_URL, json={"email": "admin-kvkk@example.com", "password": PASSWORD}
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    responses = [
        db_client.post(
            f"{PRIVACY_URL}/export",
            json={"password": PASSWORD, "format": "json"},
            headers=admin_headers,
        ),
        db_client.post(
            f"{PRIVACY_URL}/delete-health-data",
            json={"password": PASSWORD, "profile_ids": [1], "confirmed": True},
            headers=admin_headers,
        ),
        db_client.post(
            f"{PRIVACY_URL}/close-account",
            json={"password": PASSWORD, "confirmed": True},
            headers=admin_headers,
        ),
    ]
    for resp in responses:
        assert resp.status_code == 403
        assert resp.json()["code"] == "FORBIDDEN"
