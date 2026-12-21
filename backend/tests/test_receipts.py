# backend/tests/test_receipts.py — FR-4.3.1–4.3.11, NFR-5.3.12–5.3.13, BR-5.5.10–5.5.12, DB-6.1.11
"""Fiş: ayrıştırıcı (sentetik fiş metinleri), Vision/Tesseract akışı, görüntünün her durumda
silinmesi, Vision'a kullanıcı bilgisi gitmemesi, onay + eşleştirme + gruplu sonuç, aylık özet
ve yetki. Gerçek fiş veya kişisel veri kullanılmaz."""
import io
import json
import os
import time
from decimal import Decimal
from pathlib import Path

import httpx2 as httpx
import pytest
from PIL import Image, ImageDraw

from app.core.config import get_settings
from app.receipts import ocr as ocr_module
from app.receipts import storage
from app.receipts.ocr import OcrLine, VisionClient, get_vision_client, parse_vision_response
from app.receipts.parser import parse_lines, parse_price
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    insert_product,
    make_admin,
    register,
    seed_rules,
)

FIXTURES = Path(__file__).parent / "fixtures" / "receipts"
API = "/api/v1/receipts"


def _fixture_names() -> list[str]:
    return sorted(p.stem for p in FIXTURES.glob("*.txt"))


@pytest.mark.parametrize("name", _fixture_names())
def test_ayristirici_sentetik_fisler(name):
    """FR-4.3.3–4.3.4: ürün adı + fiyat, TOPLAM ve tarih; başlık/ödeme satırları atılır."""
    text = (FIXTURES / f"{name}.txt").read_text(encoding="utf-8")
    expected = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    parsed = parse_lines([(line, 0.95) for line in text.splitlines()])
    assert parsed.receipt_date.isoformat() == expected["date"]
    assert parsed.total == Decimal(expected["total"])
    got = [[line.read_name, str(line.price) if line.price is not None else None]
           for line in parsed.lines]
    assert got == expected["lines"]


def test_ayristirici_kisisel_ve_magaza_bilgisini_atar():
    """BR-5.5.11: mağaza adı, adres, vergi no, kart no, kasiyer, fiş no hiçbir çıktıda yok."""
    text = (FIXTURES / "fis_02_kartli.txt").read_text(encoding="utf-8")
    parsed = parse_lines([(line, 0.95) for line in text.splitlines()])
    joined = " ".join(line.read_name for line in parsed.lines).lower()
    for secret in ("bakkal", "cankaya", "9876543210", "4821", "onay", "mersis"):
        assert secret not in joined


def test_dusuk_guvenli_satir_isaretlenir():
    """FR-4.3.3: güven < 0,70 → low_confidence; fiyatsız satır her zaman işaretli."""
    parsed = parse_lines([("SUT 1L *24,90", 0.65), ("PEYNIR *50,00", 0.9), ("YOGURT KOVA", 0.95),
                          ("TOPLAM *74,90", 0.9)])
    flags = [(line.read_name, line.low_confidence) for line in parsed.lines]
    assert flags == [("SUT 1L", True), ("PEYNIR", False), ("YOGURT KOVA", True)]


def test_ocr_litre_birimi():
    parsed = parse_lines([("SUT 1IL TAM YAGLI *24,90", 0.9), ("SU 11L *50,00", 0.9)])
    assert [line.read_name for line in parsed.lines] == ["SUT 1L TAM YAGLI", "SU 11L"]


def test_fiyat_bicimleri():
    """LOC-6.3.4: virgüllü ondalık ve binlik nokta."""
    assert parse_price("1.249,90") == Decimal("1249.90")
    assert parse_price("24,90") == Decimal("24.90")
    assert parse_price("24.90") == Decimal("24.90")


def test_vision_yaniti_satirlara_ayrilir():
    word = lambda text, conf, brk=None: {  # noqa: E731
        "confidence": conf,
        "symbols": [{"text": ch} for ch in text[:-1]]
        + [{"text": text[-1], **({"property": {"detectedBreak": {"type": brk}}} if brk else {})}],
    }
    payload = {"responses": [{"fullTextAnnotation": {"pages": [{"blocks": [{"paragraphs": [{
        "words": [word("SUT", 0.9, "SPACE"), word("*24,90", 0.8, "LINE_BREAK"),
                  word("TOPLAM", 0.6, "SPACE"), word("*24,90", 0.6, "LINE_BREAK")]}]}]}]}}]}
    lines = parse_vision_response(payload)
    assert lines == [OcrLine("SUT *24,90", 0.85), OcrLine("TOPLAM *24,90", 0.6)]


def _receipt_image() -> bytes:
    picture = Image.new("RGB", (600, 400), "white")
    draw = ImageDraw.Draw(picture)
    for i, row in enumerate(["SUT 1L *24,90", "TOPLAM *24,90"]):
        draw.text((40, 40 + i * 40), row, fill="black")
    buffer = io.BytesIO()
    picture.save(buffer, format="JPEG")
    return buffer.getvalue()


def _vision_payload(rows: list[str]) -> dict:
    return {"responses": [{"fullTextAnnotation": {"text": "\n".join(rows), "pages": []}}]}


@pytest.fixture
def tmp_receipts(tmp_path, monkeypatch):
    monkeypatch.setenv("RECEIPT_TMP_DIR", str(tmp_path))
    monkeypatch.setenv("GOOGLE_VISION_API_KEY", "test-anahtari")
    from app.core.config import get_settings

    get_settings.cache_clear()
    yield tmp_path
    get_settings.cache_clear()


def _use_vision(client, handler) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def _wrapped(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    client.app.dependency_overrides[get_vision_client] = lambda: VisionClient(
        transport=httpx.MockTransport(_wrapped)
    )
    return seen


def _family(client):
    seed_rules(client)
    headers = register(client, "aile@example.com")
    owner = create_profile(client, headers, name="Zeynep")
    child = create_profile(client, headers, owner=False, name="Ece", birth_date="2018-05-05")
    grant_consent(client, headers)
    add_health(client, headers, child, ("ALERJI", "sut"))
    return headers, owner, child


def test_yukleme_vision_ile_okur_gorseli_siler_ve_kisisel_veri_gondermez(db_client,
                                                                          tmp_receipts):
    """FR-4.3.1–4.3.3, NFR-5.3.12–5.3.13, DB-6.1.5."""
    headers = register(db_client, "gizli.kisi@example.com")
    rows = ["ORNEK MARKET", "05.11.2026", "SUT 1L *24,90", "EKMEK *15,00", "TOPLAM *39,90"]
    seen = _use_vision(db_client, lambda r: httpx.Response(200, json=_vision_payload(rows)))
    resp = db_client.post(API, headers=headers,
                          files={"image": ("fis.jpg", _receipt_image(), "image/jpeg")})
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["ocr_fallback"] is False
    assert body["receipt_total"] == 39.9
    assert body["receipt_date"] == "2026-11-05"
    assert [line["read_name"] for line in body["lines"]] == ["SUT 1L", "EKMEK"]
    # Görüntü OCR'dan hemen sonra silindi.
    assert list(tmp_receipts.iterdir()) == []
    # Vision isteğinde kullanıcıya ait hiçbir bilgi yok.
    assert len(seen) == 1
    assert seen[0].headers["X-Goog-Api-Key"] == "test-anahtari"
    assert not seen[0].url.query
    sent = seen[0].content.decode()
    assert "gizli.kisi" not in sent and "example.com" not in sent
    assert "authorization" not in {k.lower() for k in seen[0].headers}
    assert json.loads(sent)["requests"][0]["features"][0]["type"] == "DOCUMENT_TEXT_DETECTION"


@pytest.mark.parametrize("payload", [None, {"responses": [None]}, {"responses": [{}]}])
def test_vision_hatasinda_tesseract_yedegi(db_client, tmp_receipts, monkeypatch, payload):
    """CI-3.4.11: Vision hata/zaman aşımında Tesseract ve ocr_fallback=true."""
    headers = register(db_client, "kullanici@example.com")

    def _timeout(request):
        if payload is not None:
            return httpx.Response(200, json=payload)
        raise httpx.ReadTimeout("zaman aşımı", request=request)

    _use_vision(db_client, _timeout)
    fake_lines = [OcrLine("PEYNIR *50,00", 0.9), OcrLine("TOPLAM *50,00", 0.9)]
    monkeypatch.setattr(ocr_module, "tesseract_read", lambda image: fake_lines)
    resp = db_client.post(API, headers=headers,
                          files={"image": ("fis.jpg", _receipt_image(), "image/jpeg")})
    assert resp.status_code == 201
    assert resp.json()["ocr_fallback"] is True
    assert resp.json()["lines"][0]["read_name"] == "PEYNIR"
    assert list(tmp_receipts.iterdir()) == []


def test_ocr_hatasinda_da_gorsel_silinir(db_client, tmp_receipts, monkeypatch):
    """NFR-5.3.13: işlem hata verse de görüntü silinir."""
    headers = register(db_client, "kullanici@example.com")

    async def _boom(image, vision):
        raise RuntimeError("OCR çöktü")

    monkeypatch.setattr("app.api.v1.receipts.read_receipt", _boom)
    with pytest.raises(RuntimeError):
        db_client.post(API, headers=headers,
                       files={"image": ("fis.jpg", _receipt_image(), "image/jpeg")})
    assert list(tmp_receipts.iterdir()) == []


def test_ocr_motoru_yoksa_503_turkce_mesaj_ve_gorsel_silinir(db_client, tmp_receipts,
                                                          monkeypatch):
    """Vision anahtarı yok ve Tesseract kurulu değil: 500 yerine anlaşılır 503 döner."""
    monkeypatch.setenv("GOOGLE_VISION_API_KEY", "")
    get_settings.cache_clear()
    headers = register(db_client, "kullanici@example.com")

    def _missing(*_args, **_kwargs):
        raise ocr_module.pytesseract.TesseractNotFoundError()

    monkeypatch.setattr(ocr_module.pytesseract, "image_to_data", _missing)
    resp = db_client.post(API, headers=headers,
                          files={"image": ("fis.jpg", _receipt_image(), "image/jpeg")})
    assert resp.status_code == 503
    assert resp.json()["code"] == "OCR_UNAVAILABLE"
    assert "Fiş okuma servisi" in resp.json()["message"]
    assert list(tmp_receipts.iterdir()) == []


def test_bozuk_ve_desteklenmeyen_gorsel(db_client, tmp_receipts):
    headers = register(db_client, "kullanici@example.com")
    bad = db_client.post(API, headers=headers, files={"image": ("x.jpg", b"bozuk", "image/jpeg")})
    assert bad.status_code == 422 and bad.json()["field"] == "image"
    gif = db_client.post(API, headers=headers, files={"image": ("x.gif", b"GIF89a", "image/gif")})
    assert gif.status_code == 422
    assert list(tmp_receipts.iterdir()) == []


def test_eski_gecici_dosyalar_5_dakikada_temizlenir(tmp_receipts):
    """NFR-5.3.13: çökme sonrası kalan dosya en geç 5 dk sonra silinir."""
    old = storage.write_temp(b"eski", ".jpg")
    fresh = storage.write_temp(b"yeni", ".jpg")
    past = time.time() - 301
    os.utime(old, (past, past))
    assert storage.cleanup_stale() == 1
    assert not old.exists() and fresh.exists()


def _upload(client, headers, rows):
    _use_vision(client, lambda r: httpx.Response(200, json=_vision_payload(rows)))
    resp = client.post(API, headers=headers,
                       files={"image": ("fis.jpg", _receipt_image(), "image/jpeg")})
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_onay_eslestirme_gruplar_ve_harcama(db_client, tmp_receipts):
    """FR-4.3.5–4.3.10, BR-5.5.8: düzeltme, eşleşme, en kötü üye, uygun değil harcaması."""
    headers, owner, child = _family(db_client)
    insert_product(db_client, name="Tam Yağlı Süt 1 L", ingredients="inek sütü")
    insert_product(db_client, name="Tam Buğday Ekmeği", ingredients="tam buğday unu, su, tuz")
    upload = _upload(db_client, headers, ["01.12.2026", "SUT 1L TAM YAGLI *24,90",
                                          "EKMEK TAM BUGDAY *15,00", "XYZ URUN *10,00",
                                          "TOPLAM *60,00"])
    lines = [{"read_name": line["read_name"], "price": line["price"]} for line in upload["lines"]]
    lines.append({"read_name": "Elle eklenen ürün", "price": None})
    resp = db_client.post(f"{API}/{upload['id']}/confirm", headers=headers,
                          json={"lines": lines, "profile_ids": [owner, child]})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["counts"]["UYGUN_DEGIL"] == 1
    milk = body["groups"]["UYGUN_DEGIL"][0]
    assert milk["product_name"] == "Tam Yağlı Süt 1 L"
    assert {p["profile_name"]: p["result"] for p in milk["profiles"]} == {
        "Zeynep": None, "Ece": "UYGUN_DEGIL"}
    assert "Ece" in milk["reason_summary"]
    assert body["worst_profile_names"] == ["Ece"]
    assert body["unsuitable_spend"] == 24.9
    assert body["counts"]["ESLESMEDI"] == 2
    assert body["line_total"] == 49.9
    assert body["total_difference"] == -10.1
    assert body["medical_disclaimer"].startswith("Tıbbi tavsiye değildir")

    again = db_client.get(f"{API}/{upload['id']}", headers=headers).json()
    assert again["counts"] == body["counts"]

    listing = db_client.get(API, headers=headers).json()
    assert listing["total"] == 1 and listing["items"][0]["unsuitable_count"] == 1
    summary = db_client.get(f"{API}/monthly-summary", params={"month": "2026-12"},
                            headers=headers).json()
    assert summary == {"month": "2026-12", "receipt_count": 1, "total_spend": 60.0,
                       "unsuitable_spend": 24.9}
    assert db_client.get(f"{API}/monthly-summary", params={"month": "2026-13"},
                         headers=headers).status_code == 422

    assert db_client.delete(f"{API}/{upload['id']}", headers=headers).status_code == 200
    assert db_client.get(f"{API}/{upload['id']}", headers=headers).status_code == 404


def test_riza_olmadan_onay_yapilmaz_ve_bos_satir_reddedilir(db_client, tmp_receipts):
    headers = register(db_client, "kullanici@example.com")
    create_profile(db_client, headers)
    upload = _upload(db_client, headers, ["SUT *24,90", "TOPLAM *24,90"])
    empty = db_client.post(f"{API}/{upload['id']}/confirm", headers=headers, json={"lines": []})
    assert empty.status_code == 422
    resp = db_client.post(f"{API}/{upload['id']}/confirm", headers=headers,
                          json={"lines": [{"read_name": "SUT", "price": 24.9}]})
    assert resp.status_code == 403 and resp.json()["code"] == "CONSENT_REQUIRED"


def test_baska_hesabin_fisi_ve_yonetici_erisemez(db_client, tmp_receipts):
    """FR-4.13.3, NFR-5.3.6."""
    owner = register(db_client, "sahip@example.com")
    upload = _upload(db_client, owner, ["SUT *24,90", "TOPLAM *24,90"])
    other = register(db_client, "baska@example.com")
    assert db_client.get(f"{API}/{upload['id']}", headers=other).status_code == 403
    assert db_client.delete(f"{API}/{upload['id']}", headers=other).status_code == 403
    admin = make_admin(db_client, "yonetici@example.com")
    assert db_client.get(f"{API}/{upload['id']}", headers=admin).status_code == 403
    assert db_client.post(API, headers=admin,
                          files={"image": ("f.jpg", _receipt_image(), "image/jpeg")}
                          ).status_code == 403


def test_veri_aktarimi_fisleri_icerir_ve_riza_geri_cekilince_sonuc_silinir(db_client,
                                                                           tmp_receipts):
    """FR-4.9.6: fişler dışa aktarılır; NFR-5.3.14: rıza geri çekilince satır sonucu silinir,
    tutar korunur."""
    headers, owner, child = _family(db_client)
    insert_product(db_client, name="Tam Yağlı Süt 1 L", ingredients="inek sütü")
    upload = _upload(db_client, headers, ["SUT 1L TAM YAGLI *24,90", "TOPLAM *24,90"])
    db_client.post(f"{API}/{upload['id']}/confirm", headers=headers,
                   json={"lines": [{"read_name": "SUT 1L TAM YAGLI", "price": 24.9}]})
    exported = db_client.post("/api/v1/privacy/export", headers=headers,
                              json={"password": "parola123", "format": "json"})
    receipts = json.loads(exported.content)["fisler"]
    assert receipts[0]["satirlar"][0] == {"urun": "SUT 1L TAM YAGLI", "fiyat": 24.9,
                                          "sonuc": "UYGUN_DEGIL"}
    pdf = db_client.post("/api/v1/privacy/export", headers=headers,
                         json={"password": "parola123", "format": "pdf"})
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")

    withdraw = db_client.request("DELETE", "/api/v1/consents/health", headers=headers,
                                 json={"password": "parola123", "confirmed": True})
    assert withdraw.status_code == 200, withdraw.text
    after = db_client.get(f"{API}/{upload['id']}", headers=headers).json()
    assert after["counts"]["UYGUN_DEGIL"] == 0
    assert after["line_total"] == 24.9

def test_confirm_preserves_explicit_catalog_choice(db_client, tmp_receipts):
    headers, _, child = _family(db_client)
    insert_product(db_client, name="Bisküvi", brand="A", ingredients="un")
    target = insert_product(db_client, name="Bisküvi", brand="B", ingredients="inek sütü")
    upload = _upload(db_client, headers, ["BISKUVI *10,00", "TOPLAM *10,00"])
    url = f"{API}/{upload['id']}/confirm"
    line = {"read_name": "Bisküvi", "price": 10, "product_id": 999999}
    payload = {"lines": [line], "profile_ids": [child]}
    assert db_client.post(url, headers=headers, json=payload).status_code == 422
    line["product_id"] = target
    result = db_client.post(url, headers=headers, json=payload)
    assert result.status_code == 200, result.text
    assert result.json()["groups"]["UYGUN_DEGIL"][0]["product_id"] == target


def test_undated_receipt_uses_istanbul_month(db_client, tmp_receipts):
    from datetime import UTC, datetime

    from app.models.receipt import Receipt
    from tests.helpers import run_db

    headers, _, _ = _family(db_client)
    upload = _upload(db_client, headers, ["SUT *10,00", "TOPLAM *10,00"])
    response = db_client.post(f"{API}/{upload['id']}/confirm", headers=headers,
                              json={"lines": [{"read_name": "SUT", "price": 10}]})
    assert response.status_code == 200

    async def at_boundary(session):
        row = await session.get(Receipt, upload["id"])
        row.receipt_date = None
        row.uploaded_at = datetime(2026, 12, 31, 21, 0, tzinfo=UTC)
        await session.commit()

    run_db(db_client, at_boundary)
    for month, expected in [("2026-12", 0), ("2027-01", 1)]:
        for suffix, key in [("", "total"), ("/monthly-summary", "receipt_count")]:
            result = db_client.get(API + suffix, params={"month": month}, headers=headers)
            assert result.json()[key] == expected
            if not suffix and not expected:
                assert result.json()["latest_month"] == "2027-01"
