# backend/tests/test_llm_meals.py — FR-4.6.1–4.6.6, SI-3.3.6, NFR-5.3.12, NFR-5.2.5, DB-6.1.11
"""LLM katmanı ve yemek fotoğrafı: şema dışı yanıtın reddi, kişisel verinin engellenmesi,
önbellek/kota, LLM yokken düzgün hata, tanınmayan yemekte sonuç olmaması ve yalnızca
onaylı listenin uyum motoruna gitmesi."""
import asyncio
import io

import pytest
from PIL import Image
from pydantic import BaseModel, ConfigDict

from app.integrations.anonymizer import PersonalDataLeak
from app.integrations.llm import LLMClient, LLMInvalidResponse, LLMQuotaExceeded
from app.schemas.meal import MealLLMOutput
from tests.helpers import add_health, create_profile, grant_consent, register, seed_rules
from tests.llm_fake import install

API = "/api/v1/meals"


def _photo() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), "orange").save(buffer, format="JPEG")
    return buffer.getvalue()


class _Echo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deger: int


def _client_with(monkeypatch, replies):
    import httpx2 as httpx

    from tests.llm_fake import FakeLLM

    monkeypatch.setenv("LLM_API_KEY", "anahtar")
    from app.core.config import get_settings

    get_settings.cache_clear()
    from app.integrations.llm import reset_llm_state

    reset_llm_state()
    fake = FakeLLM(replies)
    return LLMClient(transport=httpx.MockTransport(fake.handler)), fake


def test_sema_disi_yanit_reddedilir(monkeypatch):
    """SI-3.3.6: JSON olmayan veya şemaya uymayan yanıt kullanıcıya gitmez."""
    client, _ = _client_with(monkeypatch, ["bu json değil", {"deger": "yazi"},
                                           {"deger": 1, "fazla": True}])
    for _ in range(3):
        with pytest.raises(LLMInvalidResponse):
            asyncio.run(client.complete_json(system="s", user="u", schema=_Echo, user_id=1,
                                             use_cache=False))


def test_kisisel_veri_iceren_istek_gonderilmez(monkeypatch):
    """NFR-5.3.12: e-posta, telefon, TCKN veya bilinen ad varsa istek hiç gönderilmez."""
    client, fake = _client_with(monkeypatch, [{"deger": 1}])
    for text, forbidden in [("iletisim: ali@example.com", ()), ("tel 0532 123 45 67", ()),
                            ("tc 12345678901", ()), ("Zeynep için tarif", ("Zeynep",))]:
        with pytest.raises(PersonalDataLeak):
            asyncio.run(client.complete_json(system="s", user=text, schema=_Echo, user_id=1,
                                             forbidden_values=forbidden))
    assert fake.requests == []


def test_onbellek_ve_gunluk_kota(monkeypatch):
    """Fizibilite R7: aynı girdi önbellekten; kullanıcı başına günlük sınır."""
    monkeypatch.setenv("LLM_DAILY_LIMIT_PER_USER", "2")
    client, fake = _client_with(monkeypatch, lambda body: {"deger": 7})
    run = lambda user: asyncio.run(  # noqa: E731
        client.complete_json(system="s", user=user, schema=_Echo, user_id=5))
    assert run("a").deger == 7
    assert run("a").deger == 7
    assert len(fake.requests) == 1
    run("b")
    with pytest.raises(LLMQuotaExceeded):
        run("c")


@pytest.mark.parametrize("key", ["", "   "])
def test_llm_yapilandirilmamissa_503_ve_turkce_mesaj(db_client, monkeypatch, key):
    monkeypatch.setenv("LLM_API_KEY", key)
    from app.core.config import get_settings

    get_settings.cache_clear()
    headers = register(db_client, "kullanici@example.com")
    resp = db_client.post(f"{API}/analyze", headers=headers,
                          files={"image": ("y.jpg", _photo(), "image/jpeg")})
    assert resp.status_code == 503
    assert resp.json()["code"] == "LLM_NOT_CONFIGURED"
    assert "etkinleştirilmedi" in resp.json()["message"]
    assert "fiş okuma çalışmaya devam eder" in resp.json()["message"]


def test_manual_presentation(db_client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "PRESENTATION_MODE", True)
    headers = register(db_client, "sunum@example.com")
    resp = db_client.post(f"{API}/analyze", headers=headers,
                          files={"image": ("y.jpg", _photo(), "image/jpeg")})
    assert resp.status_code == 201
    assert resp.json()["ingredients"] == []
    assert "otomatik analiz edilmez" in resp.json()["estimate_note"]


def test_yemek_analizi_tahmin_notu_ve_onayli_liste(db_client, monkeypatch):
    """FR-4.6.2–4.6.5, NFR-5.2.5: tahmin notu; değerlendirme yalnızca onaylı listeyle."""
    seed_rules(db_client)
    headers = register(db_client, "kullanici@example.com")
    profile_id = create_profile(db_client, headers, name="Zeynep")
    grant_consent(db_client, headers)
    add_health(db_client, headers, profile_id, ("ALERJI", "sut"))
    fake = install(db_client, monkeypatch, [
        {"yemek_adi": "Mercimek çorbası", "icerikler": ["kırmızı mercimek", "soğan",
                                                        "tereyağı"], "taninamadi": False},
    ])
    resp = db_client.post(f"{API}/analyze", headers=headers,
                          files={"image": ("y.jpg", _photo(), "image/jpeg")})
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["dish_name"] == "Mercimek çorbası"
    assert body["estimate_note"].startswith("Bu sonuç bir tahmindir")
    assert "result" not in body and "overall" not in body
    # Görüntü dışında kişisel bilgi gitmedi.
    assert "kullanici@example.com" not in fake.sent_text()
    assert "Zeynep" not in fake.sent_text()

    # Kullanıcı tereyağını çıkarıp onaylarsa süt alerjisi tetiklenmez.
    ok = db_client.post(f"{API}/{body['id']}/evaluate", headers=headers,
                        json={"ingredients": ["kırmızı mercimek", "soğan", "zeytinyağı"]})
    assert ok.status_code == 200
    assert ok.json()["overall"] == "UYGUN"
    bad = db_client.post(f"{API}/{body['id']}/evaluate", headers=headers,
                         json={"ingredients": ["kırmızı mercimek", "süt"]})
    assert bad.json()["overall"] == "UYGUN_DEGIL"
    assert bad.json()["medical_disclaimer"].startswith("Tıbbi tavsiye değildir")
    assert len(fake.requests) == 1


def test_taninamayan_yemekte_sonuc_yok(db_client, monkeypatch):
    """4.6.2 A1: tanınamayan yemek → içerik listesi boş, uyum sonucu üretilmez."""
    headers = register(db_client, "kullanici@example.com")
    install(db_client, monkeypatch, [{"yemek_adi": None, "icerikler": [], "taninamadi": True}])
    resp = db_client.post(f"{API}/analyze", headers=headers,
                          files={"image": ("y.jpg", _photo(), "image/jpeg")})
    body = resp.json()
    assert body["unrecognized"] is True and body["ingredients"] == []
    assert body["message"]
    retry = db_client.post(f"{API}/{body['id']}/evaluate", headers=headers,
                           json={"ingredients": ["patates"]})
    assert retry.status_code == 422 and retry.json()["field"] == "image"
    empty = db_client.post(f"{API}/{body['id']}/evaluate", headers=headers,
                           json={"ingredients": []})
    assert empty.status_code == 422


def test_sema_disi_yemek_yaniti_gosterilmez(db_client, monkeypatch):
    headers = register(db_client, "kullanici@example.com")
    install(db_client, monkeypatch, [{"yemek": "pilav"}])
    resp = db_client.post(f"{API}/analyze", headers=headers,
                          files={"image": ("y.jpg", _photo(), "image/jpeg")})
    assert resp.status_code == 503
    assert resp.json()["code"] == "LLM_INVALID_RESPONSE"
    assert "pilav" not in resp.text


def test_meal_semasi_fazla_alani_reddeder():
    with pytest.raises(ValueError):
        MealLLMOutput.model_validate({"yemek_adi": "x", "icerikler": [], "taninamadi": False,
                                      "tavsiye": "ilaç"})


def test_demo_opt_in(db_client, monkeypatch):
    monkeypatch.setenv("PRESENTATION_MODE", "true")
    monkeypatch.setenv("SUNUM_GROQ_API_KEY", "test")
    headers = register(db_client, "demo@example.com")
    fake = install(db_client, monkeypatch, [
        {"yemek_adi": "Çorba", "icerikler": ["soğan"], "taninamadi": False},
        "bozuk",
    ])
    files = {"image": ("demo.jpg", _photo(), "image/jpeg")}
    url = f"{API}/analyze"
    assert db_client.post(url, headers=headers, files=files).json()["ingredients"] == []
    assert not fake.requests
    for expected in [["soğan"], []]:
        result = db_client.post(url, headers=headers, files=files, data={"use_ai": "true"})
        assert result.json()["ingredients"] == expected
    assert len(fake.requests) == 2
    assert "data:image/jpeg" in fake.sent_text()
