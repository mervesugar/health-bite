# backend/tests/test_plans.py — FR-4.8.1–4.8.9, BR-5.5.13, NFR-5.2.4, NFR-5.3.12, DB-6.1.11
"""Haftalık plan: 20 tarif örneğinde uyum motorunun reddettiği tarifin hiçbir yanıtta ve
tabloda yer almaması (NFR-5.2.4), en çok 3 deneme ve "Uygun tarif bulunamadı", sağlık
bilgisi olmayan üye onayı, alışveriş listesi, öğün yenileme ve yetki. LLM taklit edilir."""
import json

from sqlalchemy import select

from app.models.plan import Recipe
from tests.helpers import (
    add_health,
    create_profile,
    grant_consent,
    make_admin,
    register,
    run_db,
    seed_rules,
)
from tests.llm_fake import install

API = "/api/v1/plans"

# 20 tarif örneği: 10'u süt alerjili veya çölyaklı üye için uygun değil, 10'u uygun.
REJECTED = [
    ("Sütlaç", ["süt", "pirinç", "şeker"]),
    ("Peynirli omlet", ["yumurta", "beyaz peynir"]),
    ("Tereyağlı pilav", ["pirinç", "tereyağı", "su"]),
    ("Bulgur pilavı", ["bulgur", "domates", "soğan"]),
    ("Yoğurtlu makarna", ["makarna (buğday)", "yoğurt"]),
    ("Kremalı mantar çorbası", ["mantar", "krema", "un"]),
    ("Mercimek köftesi", ["kırmızı mercimek", "bulgur", "soğan"]),
    ("Kefirli smoothie", ["kefir", "muz"]),
    ("Arpa şehriye çorbası", ["arpa şehriye", "domates"]),
    ("Irmik helvası", ["irmik", "şeker", "tereyağı"]),
]
ACCEPTED = [
    ("Menemen", ["yumurta", "domates", "biber", "zeytinyağı"]),
    ("Mercimek çorbası", ["kırmızı mercimek", "soğan", "havuç", "zeytinyağı"]),
    ("Zeytinyağlı fasulye", ["taze fasulye", "domates", "zeytinyağı"]),
    ("Fırında tavuk", ["tavuk", "patates", "zeytinyağı"]),
    ("Pirinç pilavı", ["pirinç", "zeytinyağı", "su"]),
    ("Haşlanmış yumurta", ["yumurta"]),
    ("Meyve tabağı", ["elma", "portakal"]),
    ("Ispanak yemeği", ["ıspanak", "soğan", "pirinç", "zeytinyağı"]),
    ("Izgara balık", ["levrek", "limon"]),
    ("Nohut yemeği", ["nohut", "domates", "soğan"]),
]
SAFE_FALLBACK = {"tarif_adi": "Sebzeli pirinç", "malzemeler": ["pirinç", "kabak", "havuç"],
                 "adimlar": ["Sebzeleri doğrayın.", "Pirinçle pişirin."]}
SLOTS = ["KAHVALTI", "OGLE", "AKSAM"]


def _recipe(name, ingredients, slot=None):
    data = {"tarif_adi": name, "malzemeler": ingredients, "adimlar": ["Hazırlayın."]}
    return {**data, "ogun": slot} if slot else data


def _plan_reply(samples):
    meals = list(samples)
    while len(meals) < 21:
        meals.append(("Sade pirinç", ["pirinç", "su"]))
    return {"gunler": [
        {"gun": day + 1, "ogunler": [_recipe(*meals[day * 3 + i], slot=SLOTS[i])
                                      for i in range(3)]}
        for day in range(7)
    ]}


def _family(client):
    seed_rules(client)
    headers = register(client, "aile@example.com")
    owner = create_profile(client, headers, name="Zeynep")
    child = create_profile(client, headers, owner=False, name="Ece", birth_date="2018-05-05")
    grant_consent(client, headers)
    add_health(client, headers, owner, ("KRONIK_HASTALIK", "Çölyak"))
    add_health(client, headers, child, ("ALERJI", "sut"))
    return headers, owner, child


def _returned_recipes(plan) -> list[str]:
    return [m["recipe_name"] for d in plan["days"] for m in d["meals"] if m["recipe_name"]]


def test_reddedilen_tarif_asla_donmez_20_ornek(db_client, monkeypatch):
    """NFR-5.2.4 / FR-4.8.3–4.8.4 (20 tarif örneği)."""
    headers, owner, child = _family(db_client)
    samples = REJECTED + ACCEPTED

    regen_queue = [_recipe(*REJECTED[0])] * 2 + [SAFE_FALLBACK] * 50

    def responder(body):
        prompt = body["messages"][1]["content"]
        if "Tek bir tarif" in prompt:
            return regen_queue.pop(0)
        return _plan_reply(samples)

    fake = install(db_client, monkeypatch, responder)
    resp = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]})
    assert resp.status_code == 201, resp.text
    plan = resp.json()
    returned = _returned_recipes(plan)
    rejected_names = {name for name, _ in REJECTED}
    assert not rejected_names & set(returned)
    for name, _ in ACCEPTED:
        assert name in returned
    assert len(plan["days"]) == 7 and all(len(d["meals"]) == 3 for d in plan["days"])
    assert plan["draft_note"].startswith("Bu plan bir taslaktır")
    assert plan["medical_disclaimer"]
    for day in plan["days"]:
        for meal in day["meals"]:
            assert meal["result"] != "UYGUN_DEGIL"
            assert all(p["result"] != "UYGUN_DEGIL" for p in meal["profiles"])

    stored = run_db(db_client, lambda s: _all_recipe_names(s))
    assert not rejected_names & set(stored)
    sent = fake.sent_text()
    assert "Zeynep" not in sent and "Ece" not in sent and "aile@example.com" not in sent


async def _all_recipe_names(session):
    return (await session.execute(select(Recipe.name))).scalars().all()


def test_uc_denemede_uygun_tarif_yoksa_bulunamadi(db_client, monkeypatch):
    """FR-4.8.4: 1 ilk + 2 yeniden üretim; hepsi reddedilirse "Uygun tarif bulunamadı"."""
    headers, owner, child = _family(db_client)

    def responder(body):
        prompt = body["messages"][1]["content"]
        if "Tek bir tarif" in prompt:
            return _recipe("Yine sütlü", ["süt", "pirinç"])
        return _plan_reply([("Sütlaç", ["süt", "pirinç"])])

    fake = install(db_client, monkeypatch, responder)
    plan = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]}).json()
    first = plan["days"][0]["meals"][0]
    assert first["not_found"] is True and first["recipe_name"] is None
    assert first["not_found_message"] == "Uygun tarif bulunamadı"
    assert first["ingredients"] == []
    assert len(fake.requests) == 3  # plan + 2 yeniden üretim
    assert "Sütlaç" not in json.dumps(plan, ensure_ascii=False)


def test_saglik_bilgisi_olmayan_uye_onayi(db_client, monkeypatch):
    """4.8.2: sağlık bilgisi olmayan üye için onay istenir (HEALTH_INFO_MISSING)."""
    headers = register(db_client, "kullanici@example.com")
    owner = create_profile(db_client, headers, name="Zeynep")
    install(db_client, monkeypatch, lambda body: _plan_reply(ACCEPTED))
    first = db_client.post(API, headers=headers, json={"profile_ids": [owner]})
    assert first.status_code == 409
    assert first.json()["code"] == "HEALTH_INFO_MISSING"
    assert first.json()["profiles_without_health"] == ["Zeynep"]
    ok = db_client.post(API, headers=headers,
                        json={"profile_ids": [owner], "confirm_without_health": True})
    assert ok.status_code == 201
    assert ok.json()["no_receipt_data"] is True
    # Genel plan onayı, sağlık verisi için açık rıza yerine geçmez.
    meals = [meal for day in ok.json()["days"] for meal in day["meals"]]
    assert len(meals) == 21
    assert all(meal["result"] is None for meal in meals)
    assert all(p["result"] is None for meal in meals for p in meal["profiles"])
    assert db_client.get(f"{API}/latest", headers=headers).json()["id"] == ok.json()["id"]


def test_alisveris_listesi_ve_ogun_yenileme(db_client, monkeypatch):
    """FR-4.8.5, FR-4.8.7–4.8.9."""
    headers, owner, child = _family(db_client)
    replies = {"count": 0}

    def responder(body):
        prompt = body["messages"][1]["content"]
        if "Tek bir tarif" in prompt:
            replies["count"] += 1
            return _recipe("Kabak sote", ["kabak", "zeytinyağı"])
        return _plan_reply(ACCEPTED)

    install(db_client, monkeypatch, responder)
    plan = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]}).json()
    items = db_client.get(f"{API}/shopping-list", headers=headers).json()["items"]
    names = {i["name"] for i in items}
    assert {"domates", "yumurta", "nohut"} <= names

    meal_id = plan["days"][0]["meals"][0]["id"]
    regenerated = db_client.post(f"{API}/meals/{meal_id}/regenerate", headers=headers).json()
    assert regenerated["days"][0]["meals"][0]["recipe_name"] == "Kabak sote"
    assert replies["count"] == 1
    names = {i["name"] for i in db_client.get(f"{API}/shopping-list", headers=headers)
             .json()["items"]}
    assert "kabak" in names

    added = db_client.post(f"{API}/shopping-list", headers=headers, json={"name": "Ekmek"})
    assert added.status_code == 201
    item_id = added.json()["id"]
    checked = db_client.patch(f"{API}/shopping-list/{item_id}", headers=headers,
                              json={"checked": True})
    assert checked.json()["checked"] is True
    other = register(db_client, "baska@example.com")
    assert db_client.patch(f"{API}/shopping-list/{item_id}", headers=other,
                           json={"checked": False}).status_code == 403
    assert db_client.post(f"{API}/meals/{meal_id}/regenerate",
                          headers=other).status_code == 403
    assert db_client.delete(f"{API}/shopping-list/{item_id}", headers=headers).status_code == 200

    second = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]}).json()
    # FR-4.8.9: yalnızca son plan saklanır; yenilenen öğün yeni planda yoktur.
    latest = db_client.get(f"{API}/latest", headers=headers).json()
    assert latest["id"] == second["id"]
    assert latest["days"][0]["meals"][0]["recipe_name"] == "Menemen"
    stored = run_db(db_client, lambda s: _all_recipe_names(s))
    assert "Kabak sote" not in stored


def test_sema_disi_plan_reddedilir(db_client, monkeypatch):
    headers, owner, child = _family(db_client)
    bad = _plan_reply(ACCEPTED)
    bad["gunler"] = bad["gunler"][:6]
    install(db_client, monkeypatch, [bad])
    resp = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]})
    assert resp.status_code == 503
    assert db_client.get(f"{API}/latest", headers=headers).json() is None


def test_presentation_plan(db_client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "PRESENTATION_MODE", True)
    headers, owner, child = _family(db_client)
    resp = db_client.post(API, headers=headers, json={"profile_ids": [owner, child]})
    assert resp.status_code == 201, resp.text
    plan = resp.json()
    assert len(_returned_recipes(plan)) == 21
    assert "Muzlu yulaf" not in _returned_recipes(plan)
    meal = plan["days"][0]["meals"][0]
    updated = db_client.post(f"{API}/meals/{meal['id']}/regenerate", headers=headers)
    assert updated.status_code == 200
    assert updated.json()["days"][0]["meals"][0]["recipe_name"] != meal["recipe_name"]


def test_yonetici_plan_uclarina_erisemez(db_client):
    admin = make_admin(db_client, "yonetici@example.com")
    assert db_client.get(f"{API}/latest", headers=admin).status_code == 403
    assert db_client.get(f"{API}/shopping-list", headers=admin).status_code == 403
