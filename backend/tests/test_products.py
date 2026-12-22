# backend/tests/test_products.py — FR-4.4.1–4.4.9, SI-3.3.4–3.3.5, NFR-5.3.12, LOC-6.3.6, LOC-6.3.8
"""Faz 6: ürün, barkod ve Open Food Facts testleri (OFF sahte transport ile taklit edilir)."""
import io
import json
from datetime import UTC, datetime, timedelta

import httpx2 as httpx
import pytest
from PIL import Image

from app.integrations.off_client import OffClient, get_off_client
from app.models.product import Product
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    insert_product,
    make_admin,
    register,
    run_db,
    seed_rules,
)

OFF_PRODUCT = {
    "status": 1,
    "product": {
        "product_name": "Chocolate Wafer",
        "product_name_tr": "Çikolatalı Gofret",
        "brands": "Sentetik Marka",
        "ingredients_text_tr": "Buğday unu, şeker, kakao. Fındık içerebilir.",
        "allergens_tags": ["en:gluten", "en:milk"],
        "traces_tags": ["en:nuts"],
        "categories_tags": ["en:snacks", "en:wafers"],
        "nutriscore_grade": "e",
    },
}


class FakeOff:
    """OFF sahte sunucusu: istekleri kaydeder, istenen yanıtı döner."""

    def __init__(self, mode: str = "found") -> None:
        self.mode = mode
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.mode == "malformed":
            return httpx.Response(200, json={"status": 1, "product": {
                "product_name": "Test", "allergens_tags": "en:milk",
            }})
        if self.mode == "timeout":
            raise httpx.ReadTimeout("zaman aşımı", request=request)
        if self.mode == "missing":
            return httpx.Response(404, json={"status": 0})
        return httpx.Response(200, json=OFF_PRODUCT)

    def client(self) -> OffClient:
        return OffClient(transport=httpx.MockTransport(self.handler))


@pytest.fixture
def fake_off(db_client):
    fake = FakeOff()
    db_client.app.dependency_overrides[get_off_client] = fake.client
    return fake


def test_invalid_barcode_lengths_rejected_without_query(db_client, fake_off):
    headers = register(db_client, "barkod@example.com")
    for bad in ("1234567", "12345678901", "12345678901234", "abcdefgh"):
        resp = db_client.get(f"/api/v1/products/barcode/{bad}", headers=headers)
        assert resp.status_code == 422
        body = resp.json()
        assert body["code"] == "INVALID_BARCODE"
        assert "8, 12 veya 13" in body["message"]
    assert fake_off.requests == []


def test_off_lookup_saves_product_with_source_and_turkish_allergens(db_client, fake_off):
    headers = register(db_client, "off@example.com")
    resp = db_client.get("/api/v1/products/barcode/8690000000001", headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["name"] == "Çikolatalı Gofret"
    assert body["source"] == "OFF"
    assert body["source_note"] == "Kaynak: Open Food Facts (ODbL)"
    assert body["nutri_score"] == "E"
    assert {a["key"] for a in body["allergens"]} == {"gluten_iceren_tahillar", "sut"}
    # LOC-6.3.8: Türk Gıda Kodeksi Türkçe adları
    assert any(a["name"].startswith("Süt ve süt ürünleri") for a in body["allergens"])
    assert [a["key"] for a in body["traces"]] == ["sert_kabuklu_meyveler"]

    # SI-3.3.4: User-Agent uygulama adı ve sürümü; NFR-5.3.12: yalnızca GTIN gider.
    request = fake_off.requests[0]
    assert request.headers["user-agent"].startswith("HealthBite/")
    assert "8690000000001" in str(request.url)
    sent = str(request.url) + request.content.decode() + json.dumps(dict(request.headers))
    assert "off@example.com" not in sent
    assert "authorization" not in {k.lower() for k in request.headers.keys()}

    # SI-3.3.5: 30 gün içinde yeniden OFF sorgusu yok.
    again = db_client.get("/api/v1/products/barcode/8690000000001", headers=headers)
    assert again.status_code == 200
    assert len(fake_off.requests) == 1


def test_stale_cache_is_refreshed_after_30_days(db_client, fake_off):
    headers = register(db_client, "cache@example.com")
    db_client.get("/api/v1/products/barcode/8690000000001", headers=headers)

    async def _age(session):
        from sqlalchemy import update

        await session.execute(
            update(Product).values(fetched_at=datetime.now(UTC) - timedelta(days=31))
        )
        await session.commit()

    run_db(db_client, _age)
    db_client.get("/api/v1/products/barcode/8690000000001", headers=headers)
    assert len(fake_off.requests) == 2


@pytest.mark.parametrize("mode", ["timeout", "malformed"])
def test_off_error_returns_503_but_db_products_still_work(db_client, fake_off, mode):
    headers = register(db_client, "zamanasimi@example.com")
    insert_product(db_client, name="Yerel Ürün", barcode="12345670")
    fake_off.mode = mode
    resp = db_client.get("/api/v1/products/barcode/8690000000002", headers=headers)
    assert resp.status_code == 503
    assert resp.json()["message"].startswith("Ürün bilgisi şu anda alınamıyor")
    local = db_client.get("/api/v1/products/barcode/12345670", headers=headers)
    assert local.status_code == 200
    assert local.json()["name"] == "Yerel Ürün"


def test_not_found_then_user_product_is_unverified(db_client, fake_off):
    headers = register(db_client, "ekle@example.com")
    fake_off.mode = "missing"
    resp = db_client.get("/api/v1/products/barcode/8690000000003", headers=headers)
    assert resp.status_code == 404
    assert resp.json()["code"] == "PRODUCT_NOT_FOUND"

    created = db_client.post(
        "/api/v1/products",
        json={"name": "Ev Yapımı Kurabiye", "brand": "Mahalle", "barcode": "8690000000003",
              "allergens": ["sut", "Yumurta ve yumurta ürünleri"]},
        headers=headers,
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["verification_status"] == "DOGRULANMAMIS"
    assert body["unverified_label"] == "Doğrulanmamış ürün"
    assert body["source"] == "KULLANICI"
    assert {a["key"] for a in body["allergens"]} == {"sut", "yumurta"}

    dup = db_client.post(
        "/api/v1/products", json={"name": "Kopya", "barcode": "8690000000003"}, headers=headers
    )
    assert dup.status_code == 409

    bad = db_client.post(
        "/api/v1/products", json={"name": "X", "allergens": ["uydurma"]}, headers=headers
    )
    assert bad.status_code == 422


def test_search_handles_brand_and_name_across_columns(db_client):
    headers = register(db_client, "marka@example.com")
    insert_product(db_client, name="Çikolatalı Gofret", brand="ÜLKER")
    insert_product(db_client, name="Gofret", brand="Başka")
    resp = db_client.get("/api/v1/products/search", params={"q": "ulker gofret"}, headers=headers)
    assert [i["name"] for i in resp.json()["items"]] == ["Çikolatalı Gofret"]


def test_turkish_accent_insensitive_search(db_client):
    headers = register(db_client, "arama@example.com")
    insert_product(db_client, name="Tam Yağlı Süt")
    insert_product(db_client, name="İçme Suyu")
    insert_product(db_client, name="Reddedilmiş Süt", status="REDDEDILMIS")
    resp = db_client.get("/api/v1/products/search", params={"q": "sut"}, headers=headers)
    assert resp.status_code == 200
    names = [i["name"] for i in resp.json()["items"]]
    assert names == ["Tam Yağlı Süt"]
    upper = db_client.get("/api/v1/products/search", params={"q": "İÇME"}, headers=headers)
    assert [i["name"] for i in upper.json()["items"]] == ["İçme Suyu"]
    big = db_client.get(
        "/api/v1/products/search", params={"q": "sut", "page_size": 51}, headers=headers
    )
    assert big.status_code == 422


def _png_bytes(image: Image.Image) -> bytes:
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


def _ean13_image(code: str) -> bytes:
    """EAN-13 barkodunu çizer (dış kütüphanesiz, sentetik)."""
    l_codes = ["0001101", "0011001", "0010011", "0111101", "0100011",
               "0110001", "0101111", "0111011", "0110111", "0001011"]
    g_codes = ["0100111", "0110011", "0011011", "0100001", "0011101",
               "0111001", "0000101", "0010001", "0001001", "0010111"]
    r_codes = ["1110010", "1100110", "1101100", "1000010", "1011100",
               "1001110", "1010000", "1000100", "1001000", "1110100"]
    parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
              "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]
    first = int(code[0])
    bits = "101"
    for i, ch in enumerate(code[1:7]):
        table = l_codes if parity[first][i] == "L" else g_codes
        bits += table[int(ch)]
    bits += "01010"
    for ch in code[7:]:
        bits += r_codes[int(ch)]
    bits += "101"
    scale, quiet, height = 3, 30, 120
    width = len(bits) * scale + quiet * 2
    img = Image.new("L", (width, height), 255)
    pixels = img.load()
    for i, bit in enumerate(bits):
        if bit == "1":
            for dx in range(scale):
                for y in range(10, height - 10):
                    pixels[quiet + i * scale + dx, y] = 0
    return _png_bytes(img)


def _ean13_with_check(base12: str) -> str:
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(base12))
    return base12 + str((10 - total % 10) % 10)


def test_decode_ean13_from_image(db_client):
    headers = register(db_client, "decode@example.com")
    code = _ean13_with_check("869000000001")
    resp = db_client.post(
        "/api/v1/products/decode",
        files={"image": ("barkod.png", _ean13_image(code), "image/png")},
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"gtin": code, "symbology": "EAN-13"}


def test_decode_blank_image_reports_unreadable(db_client):
    headers = register(db_client, "bos@example.com")
    blank = _png_bytes(Image.new("L", (200, 100), 255))
    resp = db_client.post(
        "/api/v1/products/decode",
        files={"image": ("bos.png", blank, "image/png")},
        headers=headers,
    )
    assert resp.status_code == 422
    assert resp.json()["code"] == "BARCODE_UNREADABLE"


def test_qr_without_gtin_is_not_food(db_client):
    from app.api.v1.products import _gtin_from_qr

    assert _gtin_from_qr("https://ornek.example/kampanya") is None
    assert _gtin_from_qr("https://id.gs1.org/01/08690000000012/10/ABC") == "8690000000012"
    assert _gtin_from_qr("(01)08690000000012") == "8690000000012"
    assert _gtin_from_qr("8690000000012") == "8690000000012"


def test_scan_history_last_50_with_search(db_client):
    headers = register(db_client, "gecmis@example.com")
    pid = create_profile(db_client, headers)
    grant_consent(db_client, headers)
    seed_rules(db_client)
    add_health(db_client, headers, pid, ("ALERJI", "sut"))
    milk = insert_product(db_client, name="Kakaolu Süt", ingredients="süt, kakao",
                          allergens=["sut"])
    water = insert_product(db_client, name="Maden Suyu", ingredients="maden suyu")
    for _ in range(26):
        assert db_client.post("/api/v1/compatibility/evaluate", json={"product_id": milk},
                              headers=headers).status_code == 200
        assert db_client.post("/api/v1/compatibility/evaluate", json={"product_id": water},
                              headers=headers).status_code == 200
    resp = db_client.get("/api/v1/products/scans", headers=headers)
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert len(items) == 50
    assert {"scan_id", "product_name", "result", "scanned_at"} <= set(items[0])
    found = db_client.get("/api/v1/products/scans", params={"q": "kakaolu"}, headers=headers)
    names = {i["product_name"] for i in found.json()["items"]}
    assert names == {"Kakaolu Süt"}
    assert all(i["result"] == "UYGUN_DEGIL" for i in found.json()["items"])
    short = db_client.get("/api/v1/products/scans", params={"q": "ka"}, headers=headers)
    assert short.status_code == 422


def test_admin_cannot_read_scan_history(db_client):
    admin = make_admin(db_client, "yonetici-tarama@example.com")
    assert db_client.get("/api/v1/products/scans", headers=admin).status_code == 403


def test_own_submissions_and_label_draft(db_client, monkeypatch):
    import io

    from PIL import Image
    from app.receipts.ocr import OcrLine

    owner = register(db_client, "ownerlabel@example.com")
    other = register(db_client, "otherlabel@example.com")
    path = "/api/v1/products"
    url = path + "/label-ocr"
    assert db_client.post(url, headers=owner, files={"image": ("x.jpg", b"bad", "image/jpeg")}).status_code == 422
    buf = io.BytesIO()
    Image.new("RGB", (50, 50)).save(buf, "PNG")
    monkeypatch.setattr("app.api.v1.products.tesseract_read", lambda _: [OcrLine(text="Süt, tuz", confidence=0.9)])
    res = db_client.post(url, headers=owner, files={"image": ("x.png", buf.getvalue(), "image/png")})
    assert res.json() == {"text": "Süt, tuz"}
    assert db_client.get(path + "/submissions", headers=owner).json()["total"] == 0
    created = db_client.post(path, headers=owner, json={"name": "Deneme", "ingredients_text": "Süt, tuz", "allergens": []})
    assert created.status_code == 201
    own = db_client.get(path + "/submissions", headers=owner).json()
    assert own["items"][0]["status"] == "DOGRULANMAMIS"
    assert db_client.get(path + "/submissions", headers=other).json()["total"] == 0
