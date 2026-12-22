# backend/tests/test_announcements.py — FR-4.10.1–4.10.9, BR-5.5.15, DB-6.1.11
"""Duyuru listesi: sıralama ve sayfa boyutu, aksansız arama, süzgeçler, "Benim
alışverişlerim", marka eşleşmesi ve uyum sonucunun değişmemesi. Sentetik veri."""
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    insert_product,
    make_admin,
    register,
    seed_rules,
)

API = "/api/v1/announcements"
HEADER = ("duyuru_tarihi,firma_adi,marka,urun_adi,uygunsuzluk,uygunsuzluk_turu,parti_no,il,ilce,"
          "urun_grubu\n")


def _import(client, admin, rows: list[str]) -> None:
    content = (HEADER + "\n".join(rows) + "\n").encode("utf-8")
    resp = client.post("/api/v1/admin/announcements/import", headers=admin,
                       files={"file": ("liste.csv", content, "text/csv")})
    assert resp.status_code == 201, resp.text


def _row(day: int, brand: str, product: str = "Bal", group: str = "Bal",
         province: str = "Ankara") -> str:
    return (f"{day:02d}.10.2026,Sentetik Firma,{brand},{product},Glikoz şurubu tespiti,"
            f"Taklit/Tağşiş,P{day},{province},Çankaya,{group}")


def test_liste_yuklenmemisse_bos_ve_kaynak_baglantisi(db_client):
    """4.10.2 A3: liste aktarılmamışsa son aktarım yok, kaynak bağlantısı döner."""
    user = register(db_client, "kullanici@example.com")
    body = db_client.get(API, headers=user).json()
    assert body["total"] == 0
    assert body["last_import_at"] is None
    assert body["source_url"].startswith("https://")


def test_siralama_sayfa_boyutu_ve_ayrinti(db_client):
    """FR-4.10.1–4.10.2, FR-4.10.6: yeniden eskiye, sayfada 20 kayıt, kaynak + tarih."""
    admin = make_admin(db_client, "yonetici@example.com")
    _import(db_client, admin, [_row(day, f"Marka {day}") for day in range(1, 26)])
    user = register(db_client, "kullanici@example.com")
    first = db_client.get(API, headers=user).json()
    assert first["page_size"] == 20 and len(first["items"]) == 20 and first["total"] == 25
    assert first["items"][0]["announced_at"] == "2026-10-25"
    assert first["last_import_at"]
    second = db_client.get(API, params={"page": 2}, headers=user).json()
    assert len(second["items"]) == 5
    detail = db_client.get(f"{API}/{first['items'][0]['id']}", headers=user).json()
    for field in ("company", "brand", "product_name", "nonconformity", "batch_no", "province",
                  "district", "product_group", "source_url", "imported_at"):
        assert detail[field], field
    assert db_client.get(f"{API}/999999", headers=user).status_code == 404


def test_aksansiz_arama_ve_suzgecler(db_client):
    """FR-4.10.3–4.10.4, LOC-6.3.6."""
    admin = make_admin(db_client, "yonetici@example.com")
    _import(db_client, admin, [
        _row(1, "Şölen Süt", product="Süzme Yoğurt", group="Süt ürünleri", province="İzmir"),
        _row(2, "Dağ Balı", group="Bal", province="Ankara"),
        _row(3, "Ova", product="Zeytinyağı", group="Yağ", province="Ankara"),
    ])
    user = register(db_client, "kullanici@example.com")
    assert db_client.get(API, params={"q": "s"}, headers=user).status_code == 422
    found = db_client.get(API, params={"q": "SOLEN sut"}, headers=user).json()
    assert [a["brand"] for a in found["items"]] == ["Şölen Süt"]
    assert db_client.get(API, params={"q": "yogurt"}, headers=user).json()["total"] == 1
    assert db_client.get(API, params={"province": "Ankara"}, headers=user).json()["total"] == 2
    assert db_client.get(API, params={"product_group": "Bal"}, headers=user).json()["total"] == 1
    ranged = db_client.get(API, params={"date_from": "2026-10-02", "date_to": "2026-10-03"},
                           headers=user).json()
    assert ranged["total"] == 2


def test_benim_alisverislerim_ve_marka_eslesmesi_uyumu_degistirmez(db_client):
    """FR-4.10.5, FR-4.10.7–4.10.8, BR-5.5.15."""
    seed_rules(db_client)
    admin = make_admin(db_client, "yonetici@example.com")
    _import(db_client, admin, [_row(1, "Dağ Balı"), _row(2, "Başka Marka")])
    user = register(db_client, "kullanici@example.com")

    empty = db_client.get(API, params={"mine": True}, headers=user).json()
    assert empty["total"] == 0 and empty["has_brands"] is False

    profile_id = create_profile(db_client, user)
    grant_consent(db_client, user)
    add_health(db_client, user, profile_id, ("ALERJI", "sut"))
    product_id = insert_product(db_client, name="Süzme Çiçek Balı", brand="DAG BALI",
                                allergens_confirmed=True,
                                ingredients="çiçek balı")
    evaluation = db_client.post("/api/v1/compatibility/evaluate",
                                json={"product_id": product_id}, headers=user).json()
    assert evaluation["overall"] == "UYGUN"

    mine = db_client.get(API, params={"mine": True}, headers=user).json()
    assert [a["brand"] for a in mine["items"]] == ["Dağ Balı"]
    assert mine["items"][0]["matched_brand"] is True

    matches = db_client.get(f"{API}/brand-matches", params={"brand": "Dağ Balı"},
                            headers=user).json()
    assert matches == {"count": 1, "note": "Elinizdeki ürün farklı bir partiye ait olabilir."}
    none = db_client.get(f"{API}/brand-matches", params={"brand": "Yok"}, headers=user).json()
    assert none == {"count": 0, "note": None}

    again = db_client.post("/api/v1/compatibility/evaluate",
                           json={"product_id": product_id}, headers=user).json()
    assert again["overall"] == "UYGUN"


def test_yeni_listede_olmayan_duyuru_gosterilmez(db_client):
    """FR-4.10.9."""
    admin = make_admin(db_client, "yonetici@example.com")
    _import(db_client, admin, [_row(1, "Eski Marka")])
    _import(db_client, admin, [_row(2, "Yeni Marka")])
    user = register(db_client, "kullanici@example.com")
    brands = [a["brand"] for a in db_client.get(API, headers=user).json()["items"]]
    assert brands == ["Yeni Marka"]


def test_ornek_duyurular_yalnizca_hic_aktarim_yoksa_yuklenir(db_client, monkeypatch):
    """Yerel/sunum: boş listede örnek duyurular yüklenir; yönetici listesi ezilmez;
    üretimde hiç yüklenmez (FR-4.11.11)."""
    from app.core.config import get_settings
    from app.seed.demo_announcements import seed_demo_announcements
    from tests.helpers import run_db

    monkeypatch.setenv("ENVIRONMENT", "production")
    get_settings.cache_clear()
    assert run_db(db_client, seed_demo_announcements) == 0
    monkeypatch.setenv("ENVIRONMENT", "local")
    get_settings.cache_clear()

    added = run_db(db_client, seed_demo_announcements)
    assert added == 8
    user = register(db_client, "kullanici@example.com")
    body = db_client.get(API, headers=user).json()
    assert body["total"] == 8 and body["last_import_at"]
    assert body["is_demo"] is True
    assert all("(demo)" in a["company"] for a in body["items"])
    assert db_client.get(API, params={"q": "pul biber"}, headers=user).json()["total"] == 1
    # İkinci çalıştırma hiçbir şey eklemez.
    assert run_db(db_client, seed_demo_announcements) == 0

    admin = make_admin(db_client, "yonetici@example.com")
    _import(db_client, admin, [_row(1, "Gerçek Marka")])
    after = db_client.get(API, headers=user).json()
    assert after["total"] == 1 and after["items"][0]["brand"] == "Gerçek Marka"
    assert run_db(db_client, seed_demo_announcements) == 0
    get_settings.cache_clear()
