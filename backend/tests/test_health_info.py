# backend/tests/test_health_info.py — FR-4.2.1–4.2.10, BR-5.5.2, NFR-5.3.6, NFR-5.3.8, NFR-5.3.11
"""Faz 4 açık rıza ve şifreli sağlık bilgisi testleri (LR-6.2.1, LR-6.2.3, LR-6.2.5).

Doğrulanır:
- AES-256-GCM şifreleme (HEALTH_DATA_KEY zorunluluğu, rastgele nonce, DB'de ham değerin
  şifreli tutulması ve yalnızca uygulama katmanında çözülmesi).
- Açık rıza olmadan tüm /health-info uçlarının 403 + code=CONSENT_REQUIRED dönmesi.
- Açık rıza verme (tarih + sürüm) ve parola doğrulamalı geri çekme (tek transaction'da
  hesaptaki tüm sağlık kayıtlarının silinmesi + hata durumunda rollback).
- 18 yaş altı profil için veli beyanı olmadan sağlık kaydı reddi (422).
- Türk Gıda Kodeksi 14 alerjen listesi, compat_rules'tan hastalık/etken madde okuma,
  listede olmayan ilacın serbest metinle kaydedilip uyarı mesajı dönmesi, doz alanı yasağı,
  boş seçim reddi (A4), yalnızca öneri dönen şablonlar (FR-4.2.8), tekil silme ve cascade.
- BOLA (başka kullanıcının profiline/kaydına 403) ve SISTEM_YONETICISI negatif testi (403).
Tüm test verileri sentetiktir (DB-6.1.11).
"""
import asyncio
import base64
from datetime import timedelta

import pytest
from sqlalchemy import text

from app.core.config import get_settings
from app.core.crypto import NONCE_SIZE, decrypt_value, encrypt_value
from app.schemas.profile import today_istanbul
from app.services.health_catalog import TURKISH_FOOD_CODEX_ALLERGEN_KEYS

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
PROFILES_URL = "/api/v1/profiles"
CONSENT_HEALTH_URL = "/api/v1/consents/health"
HEALTH_INFO_URL = "/api/v1/health-info"


def _register_and_headers(db_client, email: str) -> dict[str, str]:
    resp = db_client.post(
        REGISTER_URL,
        json={
            "email": email,
            "password": "parola123",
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


def _grant_health_consent(db_client, headers: dict[str, str], version: str = "v1.0"):
    resp = db_client.post(
        CONSENT_HEALTH_URL,
        json={"approved": True, "text_version": version},
        headers=headers,
    )
    assert resp.status_code == 201
    return resp.json()


def _run_db(db_client, coro):
    return asyncio.run(coro)


# --- AES-256-GCM birim testleri (NFR-5.3.8, SPEC karar 8) ---
def test_crypto_round_trip_random_nonce_and_key_validation(monkeypatch):
    valid_key = base64.b64encode(b"A" * 32).decode()
    monkeypatch.setenv("HEALTH_DATA_KEY", valid_key)
    get_settings.cache_clear()

    plaintext = "Yerfıstığı ve yerfıstığı ürünleri — Çölyak (İıŞşĞğÜüÖöÇç)"
    blob1 = encrypt_value(plaintext)
    blob2 = encrypt_value(plaintext)

    # Her şifrelemede farklı rastgele 96-bit nonce üretilir.
    assert isinstance(blob1, bytes)
    assert blob1 != blob2
    assert blob1[:NONCE_SIZE] != blob2[:NONCE_SIZE]
    assert plaintext.encode("utf-8") not in blob1
    assert decrypt_value(blob1) == plaintext
    assert decrypt_value(blob2) == plaintext

    # Eksik veya geçersiz uzunluktaki anahtar reddedilir.
    monkeypatch.setenv("HEALTH_DATA_KEY", "")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        encrypt_value(plaintext)

    short_key = base64.b64encode(b"kisa-anahtar").decode()
    monkeypatch.setenv("HEALTH_DATA_KEY", short_key)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        encrypt_value(plaintext)

    get_settings.cache_clear()


# --- Veritabanında ham değerin şifreli saklandığının doğrulanması (NFR-5.3.8, DB-6.1.5) ---
def test_health_record_stored_encrypted_in_database(db_client):
    headers = _register_and_headers(db_client, "sifreli@example.com")
    pid = _create_owner_profile(db_client, headers)
    _grant_health_consent(db_client, headers)

    secret_med = "SentetikEtkenMaddeXYZ"
    created = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid,
            "records": [
                {"kind": "ALERJI", "value": "sut", "source": "ELLE"},
                {"kind": "ILAC", "value": secret_med, "source": "ELLE"},
            ],
        },
        headers=headers,
    )
    assert created.status_code == 201
    items = created.json()["items"]
    assert len(items) == 2
    assert items[0]["value"] == "Süt ve süt ürünleri (laktoz dahil)"
    assert items[1]["value"] == secret_med

    async def _read_raw_rows():
        engine = db_client.app.state.test_engine
        async with engine.connect() as conn:
            result = await conn.execute(
                text("SELECT kind, value_encrypted FROM health_records ORDER BY id ASC")
            )
            return result.fetchall()

    raw_rows = _run_db(db_client, _read_raw_rows())
    assert len(raw_rows) == 2

    for kind, raw_blob in raw_rows:
        assert isinstance(raw_blob, (bytes, bytearray))
        assert len(raw_blob) > NONCE_SIZE + 16
        assert b"laktoz" not in bytes(raw_blob).lower()
        assert secret_med.encode("utf-8") not in bytes(raw_blob)
        decrypted = decrypt_value(bytes(raw_blob))
        if kind == "ILAC":
            assert decrypted == secret_med
        else:
            assert decrypted == "Süt ve süt ürünleri (laktoz dahil)"


# --- Açık rıza zorunluluğu (FR-4.2.1–4.2.2, BR-5.5.2, NFR-5.3.11, LR-6.2.1, LR-6.2.3) ---
def test_health_info_requires_active_consent_on_all_endpoints(db_client):
    headers = _register_and_headers(db_client, "riza@example.com")
    pid = _create_owner_profile(db_client, headers)

    # Başlangıçta aktif sağlık rızası yoktur.
    status_before = db_client.get(CONSENT_HEALTH_URL, headers=headers)
    assert status_before.status_code == 200
    assert status_before.json()["active"] is False
    assert "AES-256" in status_before.json()["consent_text_summary"]

    # Rıza olmadan tüm /health-info uçları 403 + code=CONSENT_REQUIRED döner.
    blocked_responses = [
        db_client.get(f"{HEALTH_INFO_URL}/options", headers=headers),
        db_client.get(f"{HEALTH_INFO_URL}/templates", headers=headers),
        db_client.get(HEALTH_INFO_URL, headers=headers),
        db_client.post(
            HEALTH_INFO_URL,
            json={"profile_id": pid, "records": [{"kind": "ALERJI", "value": "sut"}]},
            headers=headers,
        ),
        db_client.delete(f"{HEALTH_INFO_URL}/1", headers=headers),
    ]
    for resp in blocked_responses:
        assert resp.status_code == 403
        assert resp.json()["code"] == "CONSENT_REQUIRED"

    # approved=false ile rıza kaydedilemez (422).
    rejected = db_client.post(
        CONSENT_HEALTH_URL,
        json={"approved": False, "text_version": "v1.0"},
        headers=headers,
    )
    assert rejected.status_code == 422
    assert rejected.json()["field"] == "approved"

    # Rıza verilirse tarih ve sürümle kaydedilir ve /health-info açılır.
    given = _grant_health_consent(db_client, headers, version="v1.0")
    assert given["active"] is True
    assert given["text_version"] == "v1.0"
    assert given["given_at"].endswith(("Z", "+00:00"))
    assert given["withdrawn_at"] is None

    assert db_client.get(f"{HEALTH_INFO_URL}/options", headers=headers).status_code == 200


# --- Açık rıza geri çekme: parola + tek transaction'da silme (FR-4.2.10, BR-5.5.2, DB-6.1.8) ---
def test_withdraw_consent_requires_password_and_deletes_all_health_records(db_client):
    headers = _register_and_headers(db_client, "gericek@example.com")
    owner_pid = _create_owner_profile(db_client, headers)
    family_pid = db_client.post(
        PROFILES_URL,
        json={
            "name": "Sentetik Aile",
            "birth_date": "1992-04-20",
            "relation": "Eş",
            "height_cm": 165.0,
            "weight_kg": 60.0,
            "is_owner": False,
            "declaration_given": True,
        },
        headers=headers,
    ).json()["id"]

    _grant_health_consent(db_client, headers)
    for pid in (owner_pid, family_pid):
        assert (
            db_client.post(
                HEALTH_INFO_URL,
                json={
                    "profile_id": pid,
                    "records": [
                        {"kind": "ALERJI", "value": "yumurta"},
                        {"kind": "KRONIK_HASTALIK", "value": "Diyabet"},
                    ],
                },
                headers=headers,
            ).status_code
            == 201
        )

    # Onaysız geri çekme reddedilir (422).
    unconfirmed = db_client.request(
        "DELETE",
        CONSENT_HEALTH_URL,
        json={"password": "parola123", "confirmed": False},
        headers=headers,
    )
    assert unconfirmed.status_code == 422

    # Yanlış parola reddedilir (401), kayıtlar korunur.
    wrong_pw = db_client.request(
        "DELETE",
        CONSENT_HEALTH_URL,
        json={"password": "yanlis123"},
        headers=headers,
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["field"] == "password"
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 4

    # Doğru parola ile geri çekme: tüm profillerdeki sağlık kayıtları 0 kalacak şekilde silinir.
    withdrawn = db_client.request(
        "DELETE",
        CONSENT_HEALTH_URL,
        json={"password": "parola123"},
        headers=headers,
    )
    assert withdrawn.status_code == 200
    assert withdrawn.json()["deleted_records"] == 4

    async def _count_records():
        engine = db_client.app.state.test_engine
        async with engine.connect() as conn:
            res = await conn.execute(text("SELECT COUNT(*) FROM health_records"))
            return int(res.scalar_one())

    assert _run_db(db_client, _count_records()) == 0

    status_after = db_client.get(CONSENT_HEALTH_URL, headers=headers).json()
    assert status_after["active"] is False
    assert status_after["withdrawn_at"] is not None

    # Yeniden rıza verilene kadar /health-info uçları kapalı kalır.
    blocked = db_client.get(HEALTH_INFO_URL, headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "CONSENT_REQUIRED"


def test_withdraw_consent_rollback_on_db_error(db_client, monkeypatch):
    headers = _register_and_headers(db_client, "rollback@example.com")
    pid = _create_owner_profile(db_client, headers)
    _grant_health_consent(db_client, headers)
    assert (
        db_client.post(
            HEALTH_INFO_URL,
            json={"profile_id": pid, "records": [{"kind": "ALERJI", "value": "susam"}]},
            headers=headers,
        ).status_code
        == 201
    )

    from sqlalchemy.ext.asyncio import AsyncSession

    original_commit = AsyncSession.commit
    call_count = {"n": 0}

    async def _failing_commit(self, *args, **kwargs):
        call_count["n"] += 1
        # Parola doğrulama sıfırlamasından sonraki asıl silme commit'inde hata enjekte et.
        if call_count["n"] == 1:
            raise RuntimeError("simule-edilen-db-hatasi")
        return await original_commit(self, *args, **kwargs)

    monkeypatch.setattr(AsyncSession, "commit", _failing_commit)

    with pytest.raises(RuntimeError, match="simule-edilen-db-hatasi"):
        db_client.request(
            "DELETE",
            CONSENT_HEALTH_URL,
            json={"password": "parola123"},
            headers=headers,
        )

    monkeypatch.setattr(AsyncSession, "commit", original_commit)

    # Rollback sonrası rıza hâlâ aktif ve kayıt silinmemiş olmalı.
    assert db_client.get(CONSENT_HEALTH_URL, headers=headers).json()["active"] is True
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 1


# --- 18 yaş altı veli beyanı (BR-5.5.2, NFR-5.3.11) ---
def test_minor_profile_requires_guardian_declaration(db_client):
    headers = _register_and_headers(db_client, "veli@example.com")
    minor_birth = today_istanbul() - timedelta(days=365 * 12)

    # 18 yaş altı hesap sahibi profilinde guardian_declaration_given=False -> sağlık kaydı 422.
    minor_no_guardian = _create_owner_profile(
        db_client,
        headers,
        name="Küçük Sahip",
        birth_date=minor_birth.isoformat(),
        guardian_declaration_given=False,
    )
    _grant_health_consent(db_client, headers)

    denied = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": minor_no_guardian,
            "records": [{"kind": "ALERJI", "value": "yerfistigi"}],
        },
        headers=headers,
    )
    assert denied.status_code == 422
    assert denied.json()["code"] == "GUARDIAN_DECLARATION_REQUIRED"
    assert denied.json()["field"] == "guardian_declaration_given"
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 0

    # Veli beyanı verilmiş 18 yaş altı aile üyesine kayıt yapılabilir.
    minor_with_guardian = db_client.post(
        PROFILES_URL,
        json={
            "name": "Küçük Çocuk",
            "birth_date": minor_birth.isoformat(),
            "relation": "Çocuk",
            "height_cm": 140.0,
            "weight_kg": 35.0,
            "is_owner": False,
            "declaration_given": True,
            "guardian_declaration_given": True,
        },
        headers=headers,
    )
    assert minor_with_guardian.status_code == 201
    child_id = minor_with_guardian.json()["id"]

    allowed = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": child_id,
            "records": [{"kind": "ALERJI", "value": "yerfistigi"}],
        },
        headers=headers,
    )
    assert allowed.status_code == 201


# --- Seçenek listeleri, şablonlar, serbest ilaç, doz yasağı, A4, tekil silme ---
def test_options_templates_unlisted_med_no_dose_and_single_delete(db_client):
    headers = _register_and_headers(db_client, "secenek@example.com")
    pid = _create_owner_profile(db_client, headers)
    _grant_health_consent(db_client, headers)

    # Seçenekler: 14 Kodeks alerjeni; compat_rules yokken hastalık/etken madde boş liste.
    options = db_client.get(f"{HEALTH_INFO_URL}/options", headers=headers)
    assert options.status_code == 200
    opt_body = options.json()
    assert len(opt_body["allergens"]) == len(TURKISH_FOOD_CODEX_ALLERGEN_KEYS) == 14
    assert opt_body["chronic_diseases"] == []
    assert opt_body["active_ingredients"] == []

    # Geçersiz alerjen reddedilir (422).
    bad_allergen = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid,
            "records": [{"kind": "ALERJI", "value": "Bilinmeyen Alerjen"}],
        },
        headers=headers,
    )
    assert bad_allergen.status_code == 422

    # 4.2.2 A4: boş seçim listesi reddedilir (422) ve kayıt yapılmaz.
    empty_sel = db_client.post(
        HEALTH_INFO_URL,
        json={"profile_id": pid, "records": []},
        headers=headers,
    )
    assert empty_sel.status_code == 422
    assert empty_sel.json()["field"] == "records"

    # FR-4.2.7: ilaçta doz alanı kabul edilmez (422).
    with_dose = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid,
            "records": [{"kind": "ILAC", "value": "SentetikIlac", "dose": "500mg"}],
        },
        headers=headers,
    )
    assert with_dose.status_code == 422

    # FR-4.2.8: şablonlar yalnızca öneri döner, DB'ye kaydetmez.
    templates_resp = db_client.get(f"{HEALTH_INFO_URL}/templates", headers=headers)
    assert templates_resp.status_code == 200
    templates = {item["key"]: item for item in templates_resp.json()}
    assert set(templates.keys()) == {"colyak", "laktoz_intoleransi", "diyabet"}
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 0

    # Kullanıcı şablonu onaylayıp kaydettiğinde + listede olmayan ilaç eklediğinde:
    saved = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid,
            "records": [
                *templates["colyak"]["records"],
                {"kind": "ILAC", "value": "ListedeOlmayanSentetikIlac", "source": "ELLE"},
            ],
        },
        headers=headers,
    )
    assert saved.status_code == 201
    saved_items = saved.json()["items"]
    assert len(saved_items) == 3
    med_item = next(i for i in saved_items if i["kind"] == "ILAC")
    assert med_item["has_rule"] is False
    assert med_item["notice"] == "Bu ilaç için uyum kuralı tanımlı değildir."

    # FR-4.2.9: tek tek silme.
    del_resp = db_client.delete(f"{HEALTH_INFO_URL}/{med_item['id']}", headers=headers)
    assert del_resp.status_code == 200
    remaining = db_client.get(f"{HEALTH_INFO_URL}?profile_id={pid}", headers=headers).json()
    assert remaining["total"] == 2

    # FR-4.1.15: profil silinince kalan sağlık kayıtları cascade ile silinir.
    assert db_client.delete(f"{PROFILES_URL}/{pid}", headers=headers).status_code == 200
    assert db_client.get(HEALTH_INFO_URL, headers=headers).json()["total"] == 0


def test_options_and_has_rule_read_from_compat_rules_when_present(db_client):
    headers = _register_and_headers(db_client, "kurallar@example.com")
    pid = _create_owner_profile(db_client, headers)
    _grant_health_consent(db_client, headers)

    async def _seed_compat_rules():
        engine = db_client.app.state.test_engine
        async with engine.begin() as conn:
            # Faz 7: compat_rules gerçek tablo; onaylı (approved_by dolu) satırlar eklenir.
            approver = (await conn.execute(text("SELECT MIN(id) FROM users"))).scalar_one()
            await conn.execute(
                text(
                    "INSERT INTO compat_rules (rule_key, kind, condition, matched_ingredient, "
                    "result_level, description, source, version, status, active, approved_by) "
                    "VALUES "
                    "('t-hiper', 'KRONIK_HASTALIK', 'Hipertansiyon', 'tuz', 'DIKKAT', 'a', 'k', "
                    "1, 'AKTIF', 1, :u), "
                    "('t-pasif', 'KRONIK_HASTALIK', 'PasifHastalik', 'x', 'DIKKAT', 'a', 'k', "
                    "1, 'PASIF', 0, NULL), "
                    "('t-varf', 'ILAC', 'Varfarin', 'ispanak', 'DIKKAT', 'a', 'k', "
                    "1, 'AKTIF', 1, :u)"
                ),
                {"u": approver},
            )

    _run_db(db_client, _seed_compat_rules())

    options = db_client.get(f"{HEALTH_INFO_URL}/options", headers=headers).json()
    assert options["chronic_diseases"] == ["Hipertansiyon"]
    assert options["active_ingredients"] == ["Varfarin"]

    saved = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid,
            "records": [
                {"kind": "ILAC", "value": "Varfarin", "source": "ELLE"},
                {"kind": "ILAC", "value": "SerbestIlac", "source": "ELLE"},
            ],
        },
        headers=headers,
    )
    assert saved.status_code == 201
    by_val = {item["value"]: item for item in saved.json()["items"]}
    assert by_val["Varfarin"]["has_rule"] is True
    assert by_val["Varfarin"]["notice"] is None
    assert by_val["SerbestIlac"]["has_rule"] is False
    assert by_val["SerbestIlac"]["notice"] == "Bu ilaç için uyum kuralı tanımlı değildir."


# --- BOLA ve Yönetici (SISTEM_YONETICISI) negatif testleri (NFR-5.3.6, BR-5.5.1, FR-4.13.3) ---
def test_bola_other_user_health_records_rejected(db_client):
    headers_a = _register_and_headers(db_client, "sahip-saglik@example.com")
    headers_b = _register_and_headers(db_client, "diger-saglik@example.com")

    pid_a = _create_owner_profile(db_client, headers_a)
    _grant_health_consent(db_client, headers_a)
    _grant_health_consent(db_client, headers_b)

    secret_condition = "GizliSentetikHastalik"
    created = db_client.post(
        HEALTH_INFO_URL,
        json={
            "profile_id": pid_a,
            "records": [{"kind": "KRONIK_HASTALIK", "value": secret_condition}],
        },
        headers=headers_a,
    )
    assert created.status_code == 201
    record_id_a = created.json()["items"][0]["id"]

    # B kendi listesinde A'nın kaydını göremez.
    list_b = db_client.get(HEALTH_INFO_URL, headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json()["total"] == 0

    # B, A'nın profiline veya kaydına erişmeye çalışırsa 403 alır ve içerik sızmaz.
    for resp in (
        db_client.get(f"{HEALTH_INFO_URL}?profile_id={pid_a}", headers=headers_b),
        db_client.post(
            HEALTH_INFO_URL,
            json={
                "profile_id": pid_a,
                "records": [{"kind": "ALERJI", "value": "sut"}],
            },
            headers=headers_b,
        ),
        db_client.delete(f"{HEALTH_INFO_URL}/{record_id_a}", headers=headers_b),
    ):
        assert resp.status_code == 403
        assert resp.json()["code"] == "FORBIDDEN"
        assert secret_condition not in resp.text


def test_admin_role_forbidden_on_all_consent_and_health_endpoints(db_client):
    _register_and_headers(db_client, "admin-saglik@example.com")
    assert (
        db_client.post(
            "/api/v1/demo-auth/make-admin", json={"email": "admin-saglik@example.com"}
        ).status_code
        == 200
    )
    admin_login = db_client.post(
        LOGIN_URL, json={"email": "admin-saglik@example.com", "password": "parola123"}
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    # NFR-5.3.6: Sistem Yöneticisi hiçbir sağlık veya rıza ucuna erişemez.
    responses = [
        db_client.get(CONSENT_HEALTH_URL, headers=admin_headers),
        db_client.post(
            CONSENT_HEALTH_URL,
            json={"approved": True, "text_version": "v1.0"},
            headers=admin_headers,
        ),
        db_client.request(
            "DELETE",
            CONSENT_HEALTH_URL,
            json={"password": "parola123"},
            headers=admin_headers,
        ),
        db_client.get(f"{HEALTH_INFO_URL}/options", headers=admin_headers),
        db_client.get(f"{HEALTH_INFO_URL}/templates", headers=admin_headers),
        db_client.get(HEALTH_INFO_URL, headers=admin_headers),
        db_client.post(
            HEALTH_INFO_URL,
            json={"profile_id": 1, "records": [{"kind": "ALERJI", "value": "sut"}]},
            headers=admin_headers,
        ),
        db_client.delete(f"{HEALTH_INFO_URL}/1", headers=admin_headers),
    ]
    for resp in responses:
        assert resp.status_code == 403
        assert resp.json()["code"] == "FORBIDDEN"
