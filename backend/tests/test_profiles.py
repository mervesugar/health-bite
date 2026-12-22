# backend/tests/test_profiles.py — FR-4.1.7–4.1.15, BR-5.5.1, NFR-5.3.5, FR-4.13.3
"""Faz 3 profil ve aile üyesi testleri.

Sınır değerleri (boy 30–250, kilo 2–300, doğum tarihi ≤ bugün Europe/Istanbul),
VKİ hesabı, kilo geçmişi (A8), 6 profil sınırı (A6), beyan ve 18 yaş altı veli
beyanı (A7), cascade silme, BOLA (başka hesabın profiline 403 ve sıfır sızıntı)
ve RBAC (SISTEM_YONETICISI 403). Tüm veriler sentetiktir (DB-6.1.11).
"""
from datetime import date, timedelta

import pytest

from app.schemas.profile import calculate_bmi, today_istanbul

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
PROFILES_URL = "/api/v1/profiles"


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
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _owner_payload(**overrides) -> dict:
    base = {
        "name": "Sentetik Kullanıcı",
        "birth_date": "1995-05-15",
        "height_cm": 175.0,
        "weight_kg": 70.0,
        "is_owner": True,
    }
    base.update(overrides)
    return base


def _family_payload(**overrides) -> dict:
    base = {
        "name": "Sentetik Üye",
        "birth_date": "1990-03-10",
        "relation": "Eş",
        "height_cm": 168.0,
        "weight_kg": 62.0,
        "is_owner": False,
        "declaration_given": True,
        "guardian_declaration_given": False,
    }
    base.update(overrides)
    return base


# --- Temel CRUD ve VKİ (FR-4.1.7, FR-4.1.9, FR-4.1.12) ---
def test_create_list_get_update_delete_profile(db_client):
    headers = _register_and_headers(db_client, "sahip@example.com")

    # Sahip profili oluşturma
    created = db_client.post(PROFILES_URL, json=_owner_payload(), headers=headers)
    assert created.status_code == 201
    body = created.json()
    assert body["name"] == "Sentetik Kullanıcı"
    assert body["is_owner"] is True
    assert body["bmi"] == calculate_bmi(175.0, 70.0) == 22.9
    assert body["created_at"].endswith(("Z", "+00:00"))  # CI-3.4.3

    # İkinci sahip profili reddedilir (409)
    dup_owner = db_client.post(PROFILES_URL, json=_owner_payload(name="İkinci"), headers=headers)
    assert dup_owner.status_code == 409
    assert dup_owner.json()["code"] == "OWNER_PROFILE_EXISTS"

    # Aile üyesi ekleme
    family = db_client.post(PROFILES_URL, json=_family_payload(), headers=headers)
    assert family.status_code == 201
    family_id = family.json()["id"]

    # Listeleme (sayfalı, sahibi başta)
    listed = db_client.get(PROFILES_URL, headers=headers)
    assert listed.status_code == 200
    list_body = listed.json()
    assert list_body["total"] == 2
    assert [p["id"] for p in list_body["items"]] == [body["id"], family_id]

    # Tekil getirme
    fetched = db_client.get(f"{PROFILES_URL}/{family_id}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["relation"] == "Eş"

    # Güncelleme (boy değişince VKİ yeniden hesaplanır)
    patched = db_client.patch(
        f"{PROFILES_URL}/{family_id}",
        json={"name": "Güncel Üye", "height_cm": 170.0},
        headers=headers,
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Güncel Üye"
    assert patched.json()["bmi"] == calculate_bmi(170.0, 62.0)

    # Silme
    deleted = db_client.delete(f"{PROFILES_URL}/{family_id}", headers=headers)
    assert deleted.status_code == 200
    assert db_client.get(f"{PROFILES_URL}/{family_id}", headers=headers).status_code == 404


def test_list_pagination_limit_enforced(db_client):
    headers = _register_and_headers(db_client, "sayfa@example.com")
    resp = db_client.get(PROFILES_URL, params={"page": 1, "page_size": 51}, headers=headers)
    assert resp.status_code == 422
    assert resp.json()["field"] == "page_size"


# --- Sınır değerleri (FR-4.1.8, A3, LOC-6.3.3) ---
@pytest.mark.parametrize(
    ("height", "weight", "expected_status", "expected_field"),
    [
        (30.0, 2.0, 201, None),
        (250.0, 300.0, 201, None),
        (29.9, 60.0, 422, "height_cm"),
        (250.1, 60.0, 422, "height_cm"),
        (170.0, 1.9, 422, "weight_kg"),
        (170.0, 300.1, 422, "weight_kg"),
    ],
)
def test_height_and_weight_bounds(
    db_client, height, weight, expected_status, expected_field
):
    headers = _register_and_headers(db_client, f"sinir-{height}-{weight}@example.com")
    resp = db_client.post(
        PROFILES_URL,
        json=_owner_payload(height_cm=height, weight_kg=weight),
        headers=headers,
    )
    assert resp.status_code == expected_status
    if expected_field:
        assert resp.json()["code"] == "VALIDATION_ERROR"
        assert resp.json()["field"] == expected_field


def test_birth_date_bounds_uses_istanbul_day(db_client, monkeypatch):
    import app.schemas.profile as profile_schema

    headers = _register_and_headers(db_client, "tarih@example.com")

    # UTC'de 2026-12-06 22:00 iken Europe/Istanbul'da gün 2026-12-07'dir.
    monkeypatch.setattr(profile_schema, "today_istanbul", lambda: date(2026, 12, 7))

    ok_today = db_client.post(
        PROFILES_URL,
        json=_owner_payload(birth_date="2026-12-07"),
        headers=headers,
    )
    assert ok_today.status_code == 201

    future = db_client.post(
        PROFILES_URL,
        json=_family_payload(birth_date="2026-12-08", guardian_declaration_given=True),
        headers=headers,
    )
    assert future.status_code == 422
    assert future.json()["field"] == "birth_date"

    # PATCH üzerinde de gelecek tarih ve aralık dışı boy/kilo reddedilir.
    pid = ok_today.json()["id"]
    bad_patch_date = db_client.patch(
        f"{PROFILES_URL}/{pid}", json={"birth_date": "2026-12-08"}, headers=headers
    )
    assert bad_patch_date.status_code == 422
    assert bad_patch_date.json()["field"] == "birth_date"

    bad_patch_height = db_client.patch(
        f"{PROFILES_URL}/{pid}", json={"height_cm": 15.0}, headers=headers
    )
    assert bad_patch_height.status_code == 422
    assert bad_patch_height.json()["field"] == "height_cm"


def test_blank_name_and_missing_relation_rejected(db_client):
    headers = _register_and_headers(db_client, "bos@example.com")

    bad_name = db_client.post(
        PROFILES_URL, json=_owner_payload(name="   "), headers=headers
    )
    assert bad_name.status_code == 422
    assert bad_name.json()["field"] == "name"

    bad_relation = db_client.post(
        PROFILES_URL, json=_family_payload(relation=" "), headers=headers
    )
    assert bad_relation.status_code == 422
    assert bad_relation.json()["field"] == "relation"


# --- Kilo geçmişi (FR-4.1.10, FR-4.1.11, A8) ---
def test_weight_history_recorded_on_change_and_deletable(db_client):
    headers = _register_and_headers(db_client, "kilo@example.com")
    created = db_client.post(
        PROFILES_URL, json=_owner_payload(height_cm=180.0, weight_kg=80.0), headers=headers
    ).json()
    pid = created["id"]

    # İlk oluşturmada geçmiş boştur.
    w0 = db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers)
    assert w0.status_code == 200
    assert w0.json()["total"] == 0

    # Aynı kilo gönderilirse geçmişe eklenmez.
    same = db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 80.0}, headers=headers)
    assert same.status_code == 200
    assert db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers).json()["total"] == 0

    # Yalnızca boy değişirse geçmişe eklenmez, VKİ güncellenir.
    height_only = db_client.patch(
        f"{PROFILES_URL}/{pid}", json={"height_cm": 182.0}, headers=headers
    )
    assert height_only.status_code == 200
    assert height_only.json()["measured_at"] == created["measured_at"]
    expected_bmi_before_weight_change = calculate_bmi(182.0, 80.0)
    assert height_only.json()["bmi"] == expected_bmi_before_weight_change
    assert db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers).json()["total"] == 0

    # Kilo 80 -> 84 -> 82 değişir: önceki değerler sırayla geçmişe yazılır.
    p1 = db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 84.0}, headers=headers)
    assert p1.status_code == 200
    assert p1.json()["bmi"] == calculate_bmi(182.0, 84.0)

    p2 = db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 82.0}, headers=headers)
    assert p2.status_code == 200
    assert p2.json()["bmi"] == calculate_bmi(182.0, 82.0)

    hist = db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers)
    assert hist.status_code == 200
    hist_body = hist.json()
    assert hist_body["total"] == 2
    items = hist_body["items"]
    assert items[0]["weight_kg"] == 80.0
    assert items[0]["bmi"] == expected_bmi_before_weight_change
    assert items[0]["recorded_at"] == created["measured_at"]
    assert items[0]["recorded_at"].endswith(("Z", "+00:00"))
    assert items[1]["weight_kg"] == 84.0
    assert items[1]["bmi"] == calculate_bmi(182.0, 84.0)

    # FR-4.1.11: tek bir kayıt silinir, diğeri kalır.
    del_one = db_client.delete(
        f"{PROFILES_URL}/{pid}/weights/{items[0]['id']}", headers=headers
    )
    assert del_one.status_code == 200
    after_del = db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers).json()
    assert after_del["total"] == 1
    assert after_del["items"][0]["id"] == items[1]["id"]

    # Olmayan geçmiş kaydı 404 döner.
    missing = db_client.delete(f"{PROFILES_URL}/{pid}/weights/999999", headers=headers)
    assert missing.status_code == 404


# --- 6 profil sınırı (FR-4.1.13, A6) ---
def test_six_profile_limit_enforced(db_client):
    headers = _register_and_headers(db_client, "alti@example.com")

    assert db_client.post(PROFILES_URL, json=_owner_payload(), headers=headers).status_code == 201
    member_ids = []
    for i in range(5):
        r = db_client.post(
            PROFILES_URL,
            json=_family_payload(name=f"Üye {i + 1}", relation="Kardeş"),
            headers=headers,
        )
        assert r.status_code == 201
        member_ids.append(r.json()["id"])

    # 7. profil 409 ile reddedilir ve Türkçe mesaj döner.
    seventh = db_client.post(
        PROFILES_URL,
        json=_family_payload(name="Yedinci Üye", relation="Kardeş"),
        headers=headers,
    )
    assert seventh.status_code == 409
    assert seventh.json()["code"] == "PROFILE_LIMIT_EXCEEDED"
    assert "6 profil" in seventh.json()["message"]

    # Bir üye silinince yeni ekleme yeniden mümkün olur.
    assert db_client.delete(f"{PROFILES_URL}/{member_ids[0]}", headers=headers).status_code == 200
    replacement = db_client.post(
        PROFILES_URL,
        json=_family_payload(name="Yeni Üye", relation="Kardeş"),
        headers=headers,
    )
    assert replacement.status_code == 201


# --- Beyan ve 18 yaş altı veli beyanı (FR-4.1.14, A7) ---
def test_family_declarations_and_minor_guardian_rule(db_client):
    headers = _register_and_headers(db_client, "beyan@example.com")
    today = today_istanbul()

    # A7: beyan yoksa kaydedilmez (422).
    no_decl = db_client.post(
        PROFILES_URL,
        json=_family_payload(declaration_given=False),
        headers=headers,
    )
    assert no_decl.status_code == 422
    assert no_decl.json()["field"] == "declaration_given"

    # 18 yaş altı (17 yıl + 364 gün) için veli beyanı zorunlu.
    minor_birth = date(today.year - 18, today.month, today.day) + timedelta(days=1)
    no_guardian = db_client.post(
        PROFILES_URL,
        json=_family_payload(
            name="Çocuk",
            birth_date=minor_birth.isoformat(),
            relation="Çocuk",
            declaration_given=True,
            guardian_declaration_given=False,
        ),
        headers=headers,
    )
    assert no_guardian.status_code == 422
    assert no_guardian.json()["field"] == "guardian_declaration_given"

    # Veli beyanı ile 18 yaş altı üye kabul edilir.
    with_guardian = db_client.post(
        PROFILES_URL,
        json=_family_payload(
            name="Çocuk",
            birth_date=minor_birth.isoformat(),
            relation="Çocuk",
            declaration_given=True,
            guardian_declaration_given=True,
        ),
        headers=headers,
    )
    assert with_guardian.status_code == 201

    # Tam 18 yaşında (bugün 18. doğum günü) veli beyanı olmadan da eklenir.
    adult_today_birth = date(today.year - 18, today.month, today.day)
    adult = db_client.post(
        PROFILES_URL,
        json=_family_payload(
            name="Yetişkin",
            birth_date=adult_today_birth.isoformat(),
            relation="Kardeş",
            declaration_given=True,
            guardian_declaration_given=False,
        ),
        headers=headers,
    )
    assert adult.status_code == 201
    adult_id = adult.json()["id"]

    # PATCH ile doğum tarihini 18 yaş altına çekmek veli beyanı yoksa reddedilir.
    downgrade_to_minor = db_client.patch(
        f"{PROFILES_URL}/{adult_id}",
        json={"birth_date": minor_birth.isoformat()},
        headers=headers,
    )
    assert downgrade_to_minor.status_code == 422
    assert downgrade_to_minor.json()["field"] == "guardian_declaration_given"


# --- Cascade silme (FR-4.1.15) ---
def test_delete_profile_cascades_weight_history(db_client):
    headers = _register_and_headers(db_client, "cascade@example.com")
    pid = db_client.post(
        PROFILES_URL, json=_family_payload(weight_kg=60.0), headers=headers
    ).json()["id"]
    db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 61.0}, headers=headers)
    db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 62.0}, headers=headers)

    weights = db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers).json()
    assert weights["total"] == 2
    wid = weights["items"][0]["id"]

    assert db_client.delete(f"{PROFILES_URL}/{pid}", headers=headers).status_code == 200
    assert db_client.get(f"{PROFILES_URL}/{pid}", headers=headers).status_code == 404
    assert db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers).status_code == 404
    assert (
        db_client.delete(f"{PROFILES_URL}/{pid}/weights/{wid}", headers=headers).status_code == 404
    )


# --- BOLA ve RBAC (BR-5.5.1, FR-4.13.2, FR-4.13.3, NFR-5.3.5) ---
def test_bola_other_user_profile_returns_403_without_leaking_content(db_client):
    headers_a = _register_and_headers(db_client, "sahip-a@example.com")
    headers_b = _register_and_headers(db_client, "saldirgan-b@example.com")

    secret_name = "GizliAileUyesiAdi"
    created = db_client.post(
        PROFILES_URL,
        json=_family_payload(name=secret_name, relation="Anne", weight_kg=64.0),
        headers=headers_a,
    ).json()
    pid = created["id"]
    db_client.patch(f"{PROFILES_URL}/{pid}", json={"weight_kg": 65.0}, headers=headers_a)
    wid = db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers_a).json()["items"][0]["id"]

    # B kullanıcısının listesinde A'nın profili görünmez.
    list_b = db_client.get(PROFILES_URL, headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json()["total"] == 0

    # Başka hesabın profiline yönelik tüm uçlar 403 döner ve içerik sızdırmaz.
    responses = [
        db_client.get(f"{PROFILES_URL}/{pid}", headers=headers_b),
        db_client.patch(f"{PROFILES_URL}/{pid}", json={"name": "Değişti"}, headers=headers_b),
        db_client.delete(f"{PROFILES_URL}/{pid}", headers=headers_b),
        db_client.get(f"{PROFILES_URL}/{pid}/weights", headers=headers_b),
        db_client.delete(f"{PROFILES_URL}/{pid}/weights/{wid}", headers=headers_b),
    ]
    for resp in responses:
        assert resp.status_code == 403
        body = resp.json()
        assert body["code"] == "FORBIDDEN"
        assert secret_name not in resp.text
        assert "Anne" not in resp.text
        assert "64" not in resp.text and "65" not in resp.text

    # A'nın verisi dokunulmamış kalır.
    still_there = db_client.get(f"{PROFILES_URL}/{pid}", headers=headers_a)
    assert still_there.status_code == 200
    assert still_there.json()["name"] == secret_name


def test_unauthenticated_and_admin_role_rejected(db_client):
    # Kimliksiz istek -> 401
    assert db_client.get(PROFILES_URL).status_code == 401
    assert db_client.post(PROFILES_URL, json=_owner_payload()).status_code == 401

    # SISTEM_YONETICISI rolü -> 403 (NFR-5.3.5)
    _register_and_headers(db_client, "yonetici@example.com")
    assert (
        db_client.post(
            "/api/v1/demo-auth/make-admin", json={"email": "yonetici@example.com"}
        ).status_code
        == 200
    )
    admin_login = db_client.post(
        LOGIN_URL, json={"email": "yonetici@example.com", "password": "parola123"}
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    assert db_client.get(PROFILES_URL, headers=admin_headers).status_code == 403
    assert (
        db_client.post(PROFILES_URL, json=_owner_payload(), headers=admin_headers).status_code
        == 403
    )
