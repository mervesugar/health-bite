# backend/tests/test_admin.py — FR-4.11.1–4.11.12, NFR-5.3.5–5.3.6, NFR-5.2.7, DB-6.1.11
"""Yönetici uçları: rol denetimi, ürün CRUD ve barkod çakışması, onay kuyruğu, kural
dört-göz onayı ve sürümleme, duyuru CSV aktarımı, işlem günlüğü ve sağlık/fiş tablolarına
hiç dokunulmadığının SQL düzeyinde doğrulanması. Yalnızca sentetik veri kullanılır."""
import re
from pathlib import Path

from sqlalchemy import event

from app.models.product import ProductSource, VerificationStatus
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    insert_product,
    make_admin,
    register,
    seed_rules,
)

API = "/api/v1/admin"

RULE = {
    "kind": "KRONIK_HASTALIK",
    "condition": "Fenilketonüri",
    "matched_ingredient": "aspartam, fenilalanin",
    "result_level": "UYGUN_DEGIL",
    "description": "Fenilketonüride aspartam içeren ürünler uygun değildir.",
    "source": "Türk Gıda Kodeksi Etiketleme Yönetmeliği Ek-3",
}

CSV_HEADER = ("Duyuru Tarihi;Firma Adı;Marka;Ürün Adı;Uygunsuzluk;Uygunsuzluk Türü;Parti No;"
              "İl;İlçe;Ürün Grubu;Kaynak Bağlantısı\n")


def _csv(*rows: str, header: str = CSV_HEADER) -> bytes:
    return (header + "\n".join(rows) + "\n").encode("utf-8")


def _row(brand: str = "Örnek Marka", date: str = "05.11.2026") -> str:
    return (f"{date};Sentetik Gıda Ltd.;{brand};Süzme Bal;Glikoz şurubu tespiti;Taklit/Tağşiş;"
            "P123;İstanbul;Kadıköy;Bal ve arı ürünleri;https://www.tarimorman.gov.tr")


def test_kullanici_rolu_yonetici_uclarina_erisemez(db_client):
    """FR-4.11.1 / 4.11.2 A1: Sistem Yöneticisi olmayan hesap 403 alır."""
    headers = register(db_client, "kullanici@example.com")
    for method, path in [("get", "/products"), ("get", "/approval-queue"), ("get", "/rules"),
                         ("get", "/audit-logs"), ("get", "/system/status")]:
        resp = getattr(db_client, method)(API + path, headers=headers)
        assert resp.status_code == 403, path
    assert db_client.get(API + "/products").status_code == 401


def test_urun_ekle_duzelt_ve_barkod_cakismasi(db_client):
    """FR-4.11.2–4.11.3, 4.11.2 A3: ikinci kayıt 409 ve mevcut ürünle reddedilir."""
    admin = make_admin(db_client, "yonetici@example.com")
    payload = {"barcode": "8690000000017", "name": "Tam Buğday Ekmeği", "brand": "Fırın",
               "ingredients_text": "tam buğday unu, su, tuz",
               "allergens": ["gluten_iceren_tahillar"],
               "category": "Ekmek"}
    resp = db_client.post(API + "/products", json=payload, headers=admin)
    assert resp.status_code == 201, resp.text
    product = resp.json()
    assert product["source"] == "YONETICI"
    assert product["verification_status"] == "DOGRULANMIS"

    dup = db_client.post(API + "/products", json={**payload, "name": "Başka"}, headers=admin)
    assert dup.status_code == 409
    assert dup.json()["code"] == "BARCODE_EXISTS"
    assert dup.json()["field"] == "barcode"
    assert dup.json()["existing_product"]["id"] == product["id"]

    patched = db_client.patch(f"{API}/products/{product['id']}",
                              json={"name": "Tam Buğday Ekmeği 500 g", "traces": ["susam"]},
                              headers=admin)
    assert patched.status_code == 200
    assert patched.json()["name"] == "Tam Buğday Ekmeği 500 g"
    assert [a["key"] for a in patched.json()["traces"]] == ["susam"]

    bad = db_client.post(API + "/products", json={**payload, "barcode": None,
                                                   "allergens": ["bilinmeyen"]}, headers=admin)
    assert bad.status_code == 422
    assert bad.json()["field"] == "allergens"

    listing = db_client.get(API + "/products", params={"q": "bugday"}, headers=admin)
    assert listing.json()["total"] == 1


def test_onay_kuyrugu_eskiden_yeniye_onay_ve_ret(db_client):
    """FR-4.11.4–4.11.6: kuyruk sırası, onayda etiket kalkar, retle aramadan çıkar."""
    admin = make_admin(db_client, "yonetici@example.com")
    user = register(db_client, "kullanici@example.com")
    first = db_client.post("/api/v1/products", json={"name": "Birinci Ürün"}, headers=user).json()
    second = db_client.post("/api/v1/products", json={"name": "İkinci Ürün", "barcode":
                                                       "8690000000024"}, headers=user).json()
    queue = db_client.get(API + "/approval-queue", headers=admin).json()
    assert [p["id"] for p in queue["items"]] == [first["id"], second["id"]]
    assert queue["items"][0]["unverified_label"]

    approved = db_client.post(f"{API}/products/{first['id']}/approve",
                              json={"brand": "Düzeltilmiş Marka"}, headers=admin)
    assert approved.status_code == 200
    assert approved.json()["verification_status"] == "DOGRULANMIS"
    assert approved.json()["unverified_label"] is None
    assert approved.json()["brand"] == "Düzeltilmiş Marka"

    no_reason = db_client.post(f"{API}/products/{second['id']}/reject", json={"reason": " "},
                               headers=admin)
    assert no_reason.status_code == 422
    rejected = db_client.post(f"{API}/products/{second['id']}/reject",
                              json={"reason": "Etiketle uyuşmuyor"}, headers=admin)
    assert rejected.status_code == 200
    assert rejected.json()["rejection_reason"] == "Etiketle uyuşmuyor"

    assert db_client.get(API + "/approval-queue", headers=admin).json()["total"] == 0
    search = db_client.get("/api/v1/products/search", params={"q": "ikinci"}, headers=user)
    assert search.json()["total"] == 0
    barcode = db_client.get("/api/v1/products/barcode/8690000000024", headers=user)
    assert barcode.status_code == 404


def test_kural_kaynaksiz_kaydedilmez_ve_ilac_kurali_dikkat(db_client):
    """FR-4.11.8, BR-5.5.6, LR-6.2.6."""
    admin = make_admin(db_client, "yonetici@example.com")
    resp = db_client.post(API + "/rules", json={**RULE, "source": "  "}, headers=admin)
    assert resp.status_code == 422
    assert resp.json()["field"] == "source"
    drug = {**RULE, "kind": "ILAC", "condition": "Levotiroksin", "matched_ingredient": "soya",
            "source": "TİTCK KÜB Levotiroksin"}
    wrong_level = db_client.post(API + "/rules", json=drug, headers=admin)
    assert wrong_level.json()["field"] == "result_level"
    ok = db_client.post(API + "/rules", json={**drug, "result_level": "DIKKAT"}, headers=admin)
    assert ok.status_code == 201
    no_titck = {**drug, "condition": "Başka", "result_level": "DIKKAT", "source": "Blog yazısı"}
    assert db_client.post(API + "/rules", json=no_titck, headers=admin).json()["field"] == "source"


def test_kural_dort_goz_onayi_ve_surumleme(db_client):
    """FR-4.11.7, FR-4.11.9–4.11.10, NFR-5.2.7: kendi kuralını onaylayamaz; yeni sürüm
    onaylanınca önceki sürüm pasif olur ve uyum motoru yalnızca etkin sürümü kullanır."""
    first_admin = make_admin(db_client, "yonetici1@example.com")
    second_admin = make_admin(db_client, "yonetici2@example.com")

    created = db_client.post(API + "/rules", json=RULE, headers=first_admin)
    assert created.status_code == 201
    rule = created.json()
    assert rule["status"] == "ONAY_BEKLIYOR"
    assert rule["active"] is False
    assert rule["version"] == 1
    assert rule["rule_key"] == "hastalik-fenilketonuri"
    assert rule["created_by_me"] is True

    own = db_client.post(f"{API}/rules/{rule['id']}/approve", headers=first_admin)
    assert own.status_code == 403
    assert own.json()["code"] == "SELF_APPROVAL_FORBIDDEN"

    approved = db_client.post(f"{API}/rules/{rule['id']}/approve", headers=second_admin)
    assert approved.status_code == 200
    assert approved.json()["active"] is True
    assert approved.json()["status"] == "AKTIF"

    again = db_client.post(f"{API}/rules/{rule['id']}/approve", headers=second_admin)
    assert again.status_code == 409

    edited = db_client.put(f"{API}/rules/{rule['id']}",
                           json={**RULE, "matched_ingredient": "aspartam, fenilalanin, E951"},
                           headers=second_admin)
    assert edited.status_code == 201
    v2 = edited.json()
    assert v2["version"] == 2
    assert v2["rule_key"] == rule["rule_key"]
    pending = db_client.get(API + "/rules", params={"status": "ONAY_BEKLIYOR"},
                            headers=first_admin).json()["items"]
    assert next(row for row in pending if row["id"] == v2["id"])["current"]["id"] == rule["id"]
    # Onaya kadar eski sürüm etkin kalır.
    rules = db_client.get(API + "/rules", params={"q": "fenil"}, headers=first_admin).json()
    by_version = {r["version"]: r for r in rules["items"]}
    assert by_version[1]["active"] is True and by_version[2]["active"] is False

    second_edit = db_client.put(f"{API}/rules/{rule['id']}", json=RULE, headers=first_admin)
    assert second_edit.status_code == 409

    assert db_client.post(f"{API}/rules/{v2['id']}/approve", headers=first_admin).status_code == 200
    rules = db_client.get(API + "/rules", params={"q": "fenil"}, headers=first_admin).json()
    by_version = {r["version"]: r for r in rules["items"]}
    assert by_version[1]["active"] is False and by_version[1]["status"] == "PASIF"
    assert by_version[2]["active"] is True

    dup = db_client.post(API + "/rules", json=RULE, headers=first_admin)
    assert dup.status_code == 409


def test_duyuru_csv_aktarimi(db_client):
    """FR-4.11.11, 4.11.2 A6: eksik sütunda dosya reddedilir ve önceki liste korunur."""
    admin = make_admin(db_client, "yonetici@example.com")
    user = register(db_client, "kullanici@example.com")

    ok = db_client.post(API + "/announcements/import", headers=admin,
                        files={"file": ("liste.csv", _csv(_row(), _row("İkinci Marka")),
                                        "text/csv")})
    assert ok.status_code == 201, ok.text
    assert ok.json()["row_count"] == 2

    missing = _csv(_row(), header=CSV_HEADER.replace("Parti No;", ""))
    bad = db_client.post(API + "/announcements/import", headers=admin,
                         files={"file": ("eksik.csv", missing, "text/csv")})
    assert bad.status_code == 422
    assert bad.json()["field"] == "parti_no"
    assert "parti_no" in bad.json()["message"]

    bad_date = db_client.post(API + "/announcements/import", headers=admin,
                              files={"file": ("tarih.csv", _csv(_row(date="31.02.2026")),
                                              "text/csv")})
    assert bad_date.status_code == 422
    assert "2." in bad_date.json()["message"]

    listing = db_client.get("/api/v1/announcements", headers=user).json()
    assert listing["total"] == 2

    replaced = db_client.post(API + "/announcements/import", headers=admin,
                              files={"file": ("yeni.csv", _csv(_row("Yeni Marka")), "text/csv")})
    assert replaced.status_code == 201
    listing = db_client.get("/api/v1/announcements", headers=user).json()
    assert [a["brand"] for a in listing["items"]] == ["Yeni Marka"]

    imports = db_client.get(API + "/announcements/imports", headers=admin).json()
    assert imports["total"] == 2


def test_islem_gunlugu_her_islemi_kaydeder(db_client):
    """FR-4.11.12: ekleme, düzeltme, onay, ret ve aktarım hesap + zamanla kaydedilir."""
    admin = make_admin(db_client, "yonetici@example.com")
    other = make_admin(db_client, "yonetici2@example.com")
    product = db_client.post(API + "/products", json={"name": "Ürün"}, headers=admin).json()
    db_client.patch(f"{API}/products/{product['id']}", json={"brand": "Marka"}, headers=admin)
    user = register(db_client, "kullanici@example.com")
    queued = db_client.post("/api/v1/products", json={"name": "Kuyruk"}, headers=user).json()
    db_client.post(f"{API}/products/{queued['id']}/reject", json={"reason": "Eksik bilgi"},
                   headers=admin)
    rule = db_client.post(API + "/rules", json=RULE, headers=admin).json()
    db_client.post(f"{API}/rules/{rule['id']}/approve", headers=other)
    db_client.post(API + "/announcements/import", headers=admin,
                   files={"file": ("liste.csv", _csv(_row()), "text/csv")})

    logs = db_client.get(API + "/audit-logs", params={"page_size": 50}, headers=admin).json()
    actions = {(item["action"], item["object_type"]) for item in logs["items"]}
    assert {("EKLEME", "URUN"), ("DUZELTME", "URUN"), ("RET", "URUN"), ("EKLEME", "KURAL"),
            ("ONAY", "KURAL"), ("ICE_AKTARMA", "DUYURU_LISTESI")} <= actions
    approve = next(i for i in logs["items"] if i["action"] == "ONAY")
    assert approve["actor_email"] == "yonetici2@example.com"
    assert approve["created_at"]
    filtered = db_client.get(API + "/audit-logs", headers=admin, params={
        "action": "ONAY", "date_from": "2000-01-01", "date_to": "2099-12-31"
    }).json()
    assert filtered["total"] == len(filtered["items"]) == 1
    assert filtered["items"][0] == approve
    assert db_client.get(API + "/audit-logs", headers=admin, params={
        "date_to": "2000-01-01"
    }).json()["total"] == 0


def test_sistem_durumu_sqlite_de_boyut_bilinmez(db_client):
    """NFR-5.1.8: PostgreSQL dışında boyut ölçülmez, uyarı verilmez."""
    admin = make_admin(db_client, "yonetici@example.com")
    body = db_client.get(API + "/system/status", headers=admin).json()
    assert body["db_size_warning"] is False
    assert body["db_size_limit_bytes"] == 700 * 1024 * 1024


_PRIVATE_TABLES = ("health_records", "consents", "profiles", "weight_history",
                   "compat_results", "receipts", "receipt_lines")


def test_yonetici_uclari_saglik_ve_fis_tablolarini_sorgulamaz(db_client):
    """NFR-5.3.6: yönetici uçlarının ürettiği hiçbir SQL sağlık/fiş tablolarına değmez."""
    user = register(db_client, "kullanici@example.com")
    profile_id = create_profile(db_client, user)
    grant_consent(db_client, user)
    add_health(db_client, user, profile_id, ("ALERJI", "Süt ve süt ürünleri (laktoz dahil)"))
    seed_rules(db_client)
    insert_product(db_client, name="Kuyruk Ürünü", source=ProductSource.KULLANICI,
                   status=VerificationStatus.DOGRULANMAMIS)
    admin = make_admin(db_client, "yonetici@example.com")
    other = make_admin(db_client, "yonetici2@example.com")

    statements: list[str] = []
    engine = db_client.app.state.test_engine

    def _capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement.lower())

    event.listen(engine.sync_engine, "before_cursor_execute", _capture)
    try:
        product = db_client.post(API + "/products", json={"name": "Yeni"}, headers=admin).json()
        db_client.patch(f"{API}/products/{product['id']}", json={"brand": "B"}, headers=admin)
        db_client.get(API + "/products", params={"q": "yeni"}, headers=admin)
        queue = db_client.get(API + "/approval-queue", headers=admin).json()
        db_client.post(f"{API}/products/{queue['items'][0]['id']}/approve", headers=admin)
        rule = db_client.post(API + "/rules", json=RULE, headers=admin).json()
        db_client.post(f"{API}/rules/{rule['id']}/approve", headers=other)
        db_client.put(f"{API}/rules/{rule['id']}", json=RULE, headers=admin)
        db_client.get(API + "/rules", headers=admin)
        db_client.post(API + "/announcements/import", headers=admin,
                       files={"file": ("liste.csv", _csv(_row()), "text/csv")})
        db_client.get(API + "/announcements/imports", headers=admin)
        db_client.get(API + "/audit-logs", headers=admin)
        db_client.get(API + "/system/status", headers=admin)
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", _capture)

    assert statements
    for statement in statements:
        for table in _PRIVATE_TABLES:
            assert not re.search(rf"\b{table}\b", statement), (table, statement)


def test_yonetici_saglik_ve_fis_uclarina_erisemez(db_client):
    """NFR-5.3.6 / NFR-5.3.5: yönetici rolü sağlık ve fiş uçlarında 403 alır."""
    admin = make_admin(db_client, "yonetici@example.com")
    for path in ("/api/v1/health-info?profile_id=1", "/api/v1/receipts",
                 "/api/v1/receipts/monthly-summary", "/api/v1/products/scans",
                 "/api/v1/plans/latest", "/api/v1/chat"):
        assert db_client.get(path, headers=admin).status_code == 403, path


def test_yonetici_modulu_saglik_ve_fis_modellerini_icermez():
    """NFR-5.3.6: statik denetim — admin router'ı bu modelleri içe aktarmaz."""
    source = Path("app/api/v1/admin.py").read_text(encoding="utf-8")
    for module in ("health_record", "consent", "profile", "receipt", "plan", "chat", "meal"):
        assert f"app.models.{module} " not in source and f"app.models.{module}\n" not in source


def test_rule_preview_is_admin_only_and_does_not_activate(db_client):
    admin = make_admin(db_client, "preview@example.com")
    url = API + "/rules/preview"
    data = {**RULE, "sample": "Su, aspartam"}
    assert db_client.post(url, json=data, headers=admin).json() == {
        "ingredient": "aspartam",
        "level": "UYGUN_DEGIL",
    }
    assert db_client.post(url, json={**data, "sample": "su"}, headers=admin).json()["level"] is None
    assert db_client.get(API + "/rules", headers=admin).json()["total"] == 0
    assert (
        db_client.post(url, json=data, headers=register(db_client, "plain@example.com")).status_code
        == 403
    )
