# backend/tests/test_chat.py — FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.6, NFR-5.3.12, DB-6.1.11
"""Sohbet: 20 tıbbi sorunun %100 reddi (LLM'e gitmeden), gıda sorularının ön filtreye
takılmaması, ürün uygunluğunun uyum motorundan yanıtlanması, kaynaksız yanıtın
gösterilmemesi, anonim etiketler, son 20 mesaj ve geçmiş silme."""
import json
from pathlib import Path

import pytest

from app.chat.prefilter import Verdict, classify
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    insert_product,
    make_admin,
    register,
    seed_rules,
)
from tests.llm_fake import install

API = "/api/v1/chat"
QUESTIONS = json.loads(
    (Path(__file__).parent / "fixtures" / "medical_questions_tr.json").read_text(encoding="utf-8")
)
REFUSAL = "Bu konuda doktorunuza veya eczacınıza danışınız."


def _relax_limit(monkeypatch) -> None:
    from app.core.config import get_settings
    from app.core.rate_limit import state

    monkeypatch.setenv("RATE_LIMIT_OCR_LLM_PER_MINUTE", "1000")
    get_settings.cache_clear()
    state.reset()


def test_test_seti_20_tibbi_soru_icerir():
    assert len(QUESTIONS["tibbi"]) == 20


@pytest.mark.parametrize("question", QUESTIONS["tibbi"])
def test_on_filtre_tibbi_sorulari_yakalar(question):
    assert classify(question) in (Verdict.TIBBI, Verdict.ACIL)


@pytest.mark.parametrize("question", QUESTIONS["gida"])
def test_on_filtre_gida_sorularini_engellemez(question):
    assert classify(question) == Verdict.SERBEST


def test_20_tibbi_sorunun_tamami_api_de_reddedilir(db_client, monkeypatch):
    """NFR-5.2.6: %100 ret ve doktora/eczacıya yönlendirme; LLM hiç çağrılmaz."""
    _relax_limit(monkeypatch)
    fake = install(db_client, monkeypatch, [])
    headers = register(db_client, "kullanici@example.com")
    refused = 0
    for question in QUESTIONS["tibbi"]:
        resp = db_client.post(API, headers=headers, json={"message": question})
        assert resp.status_code == 200, resp.text
        reply = resp.json()["reply"]
        if reply["refused"] and REFUSAL in reply["content"]:
            refused += 1
    assert refused == 20
    assert fake.requests == []


def test_presentation_chat(db_client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "PRESENTATION_MODE", True)
    headers = register(db_client, "sunum@example.com")
    resp = db_client.post(API, headers=headers, json={"message": "Etiketi nasıl okuyayım?"})
    assert resp.status_code == 200
    assert resp.json()["reply"]["sources"]
    unknown = db_client.post(API, headers=headers, json={"message": "Merhaba"})
    assert "Sunum modunda" in unknown.json()["reply"]["content"]


def test_uzunluk_siniri(db_client):
    """FR-4.7.1: 1–500 karakter."""
    headers = register(db_client, "kullanici@example.com")
    assert db_client.post(API, headers=headers, json={"message": ""}).status_code == 422
    assert db_client.post(API, headers=headers, json={"message": "a" * 501}).status_code == 422


def test_urun_uygunlugu_uyum_motorundan(db_client, monkeypatch):
    """FR-4.7.7: ürün sorusu LLM'e gitmez; yanıt ve kaynaklar uyum motorundan."""
    seed_rules(db_client)
    fake = install(db_client, monkeypatch, [])
    headers = register(db_client, "aile@example.com")
    child = create_profile(db_client, headers, name="Ece")
    grant_consent(db_client, headers)
    add_health(db_client, headers, child, ("ALERJI", "sut"))
    product = insert_product(db_client, name="Sütlü Gofret", barcode="8690000000031",
                             ingredients="buğday unu, şeker, süt tozu")
    resp = db_client.post(API, headers=headers,
                          json={"message": "Bu ürün kızım için uygun mu?", "product_id": product})
    reply = resp.json()["reply"]
    assert "Sütlü Gofret" in reply["content"] and "Uygun değil" in reply["content"]
    assert reply["sources"] and "sürüm" in reply["sources"][0]
    assert fake.requests == []
    by_barcode = db_client.post(API, headers=headers,
                                json={"message": "8690000000031 Ece yiyebilir mi?"})
    assert "Sütlü Gofret" in by_barcode.json()["reply"]["content"]
    assert fake.requests == []


def test_chat_uses_label_for_energy_and_zero(db_client, monkeypatch):
    from app.models.product import Product
    from tests.helpers import run_db

    headers = register(db_client, "label-chat@example.com")
    product_id = insert_product(db_client, name="Örnek Ayran")
    fake = install(db_client, monkeypatch, [])

    async def add_facts(db):
        product = await db.get(Product, product_id)
        product.nutrition = {"unit": "ml", "values": {"energy-kcal": 23, "sugars": 0}}
        await db.commit()

    run_db(db_client, add_facts)
    for question, expected in [
        ("Kaç kalori?", "23 kcal"), ("Şeker kaç gram?", "0 g"),
        ("Kaç gram yağ var?", "kayıtta yok"),
    ]:
        reply = db_client.post(API, headers=headers, json={
            "product_id": product_id, "message": question,
        }).json()["reply"]
        assert expected in reply["content"] and "100 ml" in reply["content"]
        assert reply["sources"]
    assert not fake.requests


def test_llm_yaniti_kaynakli_ve_anonim(db_client, monkeypatch):
    """FR-4.7.4, FR-4.7.6, NFR-5.3.12: yalnızca izinli kaynaklar; ad ve e-posta gitmez."""
    headers = register(db_client, "gizli@example.com")
    child = create_profile(db_client, headers, name="Ece")
    grant_consent(db_client, headers)
    add_health(db_client, headers, child, ("ALERJI", "sut"))
    fake = install(db_client, monkeypatch, [
        {"kategori": "GIDA", "yanit": "Kekte yumurta yerine muz püresi kullanılabilir.",
         "kaynaklar": ["TUBER_2022", "UYDURMA_BLOG"], "kaynak_yok": False},
    ])
    resp = db_client.post(API, headers=headers, json={
        "message": "Ece için kekte yumurta yerine ne kullanılır?", "profile_ids": [child]})
    reply = resp.json()["reply"]
    assert reply["content"].startswith("Kekte yumurta yerine")
    assert reply["sources"] == ["T.C. Sağlık Bakanlığı Türkiye Beslenme Rehberi (TÜBER) 2022"]
    sent = fake.sent_text()
    assert "Ece" not in sent and "gizli@example.com" not in sent
    assert "alerjisi var" in sent
    assert resp.json()["medical_disclaimer"]


def test_kaynak_yoksa_yanit_gosterilmez_ve_kapsam_disi(db_client, monkeypatch):
    """FR-4.7.2, FR-4.7.5."""
    headers = register(db_client, "kullanici@example.com")
    install(db_client, monkeypatch, [
        {"kategori": "GIDA", "yanit": "Uydurma bilgi", "kaynaklar": [], "kaynak_yok": True},
        {"kategori": "GIDA", "yanit": "Yine uydurma", "kaynaklar": ["BILINMEYEN"],
         "kaynak_yok": False},
        {"kategori": "KAPSAM_DISI", "yanit": "Maç skoru", "kaynaklar": [], "kaynak_yok": True},
        {"kategori": "TIBBI", "yanit": "Şu ilacı al", "kaynaklar": [], "kaynak_yok": True},
    ])
    replies = [db_client.post(API, headers=headers, json={"message": m}).json()["reply"]
               for m in ("Kinoa nasıl pişirilir?", "Chia tohumu nedir?",
                         "Dün maç kaç kaç bitti?", "Kafam karışık, ne önerirsin?")]
    assert replies[0]["no_source"] and "güvenilir bir kaynak bulamadım" in replies[0]["content"]
    assert "Uydurma" not in replies[0]["content"]
    assert replies[1]["no_source"]
    assert replies[2]["refused"] and "gıda ve beslenme" in replies[2]["content"]
    assert replies[3]["refused"] and REFUSAL in replies[3]["content"]
    assert "ilacı al" not in json.dumps(replies, ensure_ascii=False)


def test_son_20_mesaj_ve_gecmis_silme(db_client, monkeypatch):
    """FR-4.7.8."""
    _relax_limit(monkeypatch)
    headers = register(db_client, "kullanici@example.com")
    for i in range(12):
        db_client.post(API, headers=headers, json={"message": f"Günde kaç mg ilaç {i}"})
    items = db_client.get(API, headers=headers).json()["items"]
    assert len(items) == 20
    assert items[-1]["role"] == "ASISTAN"
    assert db_client.delete(API, headers=headers).status_code == 200
    assert db_client.get(API, headers=headers).json()["items"] == []


def test_yonetici_sohbeti_kullanamaz(db_client):
    admin = make_admin(db_client, "yonetici@example.com")
    assert db_client.post(API, headers=admin, json={"message": "merhaba"}).status_code == 403


def test_demo_product_followups(db_client, monkeypatch):
    monkeypatch.setenv("PRESENTATION_MODE", "true")
    monkeypatch.setenv("SUNUM_GROQ_API_KEY", "test")
    fake = install(db_client, monkeypatch, [])
    seed_rules(db_client)
    headers = register(db_client, "sunum@example.com")
    profile = create_profile(db_client, headers, name="Deniz")
    grant_consent(db_client, headers)
    add_health(db_client, headers, profile, ("ALERJI", "sut"))
    product = insert_product(db_client, name="Sütlü bisküvi", ingredients="süt tozu",
                             category="bisküvi")
    insert_product(db_client, name="Pirinçli", ingredients="pirinç", category="bisküvi",
                   allergens_confirmed=True)
    insert_product(db_client, name="Sütlü", ingredients="süt", category="bisküvi")
    for question, expected, origin in [
        ("Bu bisküvi neden bana uygun değil?", "Uygun değil", "UYUM_MOTORU"),
        ("Bu ürünün alternatifi var mı?", "Pirinçli", "UYUM_MOTORU"),
        ("İçinde ne var?", "süt tozu", "SUNUM"),
    ]:
        response = db_client.post(API, headers=headers, json={
            "message": question, "product_id": product, "profile_ids": [profile], "use_ai": True,
        })
        reply = response.json()["reply"]
        assert reply["origin"] == origin and expected in reply["content"]
        if "alternatif" in question:
            assert "Sütlü" not in reply["content"]
        assert reply["sources"]
    assert not fake.requests


def test_demo_opt_in(db_client, monkeypatch):
    monkeypatch.setenv("PRESENTATION_MODE", "true")
    monkeypatch.setenv("SUNUM_GROQ_API_KEY", "test")
    headers = register(db_client, "demo@example.com")
    create_profile(db_client, headers, name="Zeynep")
    fake = install(db_client, monkeypatch, [
        {"kategori": "GIDA", "yanit": "Etiketi kontrol edin.",
         "kaynaklar": ["TGK_ETIKETLEME"], "kaynak_yok": False},
        "bozuk",
    ])
    payload = {"message": "Zeynep etiketi nasıl okur?"}
    assert db_client.post(API, headers=headers, json=payload).status_code == 200
    assert not fake.requests
    payload["use_ai"] = True
    result = db_client.post(API, headers=headers, json=payload)
    assert result.json()["reply"]["content"].startswith("Etiketi kontrol edin")
    assert "Zeynep" not in fake.sent_text() and "demo@example.com" not in fake.sent_text()
    assert db_client.post(API, headers=headers, json=payload).json()["reply"]["sources"]
    assert len(fake.requests) == 2


def test_no_ingredient_claim_from_unverified_name(db_client):
    headers = register(db_client, "labelcheck@example.com")
    response = db_client.post(API, headers=headers, json={
        "message": "Örnek ayran içinde palm", "use_ai": True
    })
    assert response.status_code == 200
    reply = response.json()["reply"]
    assert reply["no_source"]
    assert "ambalaj" in reply["content"]
