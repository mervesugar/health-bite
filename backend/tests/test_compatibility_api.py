# backend/tests/test_compatibility_api.py — FR-4.5.1–4.5.11, BR-5.5.2, BR-5.5.8, NFR-5.2.1
"""Faz 7: /compatibility uçları, kural seed'i ve compat_rules kısıtları."""
import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models.compat import CompatResult, CompatRule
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

EVAL = "/api/v1/compatibility/evaluate"


def _family(client, email="aile@example.com"):
    headers = register(client, email)
    owner = create_profile(client, headers, name="Sentetik Anne")
    child = create_profile(client, headers, owner=False, name="Sentetik Çocuk",
                           birth_date="2015-05-05")
    grant_consent(client, headers)
    seed_rules(client)
    return headers, owner, child


def test_seed_rules_cover_codex_and_are_four_eyes_approved(db_client):
    added = seed_rules(db_client)
    assert added == 14 + 4 + 2
    assert seed_rules(db_client) == 0  # idempotent

    async def _rules(session):
        return (await session.execute(select(CompatRule))).scalars().all()

    rules = run_db(db_client, _rules)
    assert all(r.active and r.approved_by and r.created_by != r.approved_by for r in rules)
    assert all(r.source.strip() for r in rules)
    assert sum(1 for r in rules if r.kind == "ILAC") == 2


def test_rule_constraints_enforced_by_db(db_client):
    seed_rules(db_client)

    async def _bad(session, **overrides):
        base = dict(rule_key="x", kind="ALERJI", condition="Süt", matched_ingredient="süt",
                    result_level="UYGUN_DEGIL", description="d", source="k", version=1)
        base.update(overrides)
        session.add(CompatRule(**base))
        await session.commit()

    async def _ids(session):
        from app.models.user import User
        return (await session.execute(select(User.id))).scalars().all()

    uid = run_db(db_client, _ids)[0]
    for overrides in (
        {"created_by": uid, "approved_by": uid, "active": True},  # dört göz
        {"source": "   "},  # FR-4.11.8
        {"active": True, "approved_by": None},  # onaysız etkin olamaz
        {"rule_key": "alerji-sut"},  # (rule_key, version) benzersiz
    ):
        with pytest.raises(IntegrityError):
            run_db(db_client, lambda s, o=overrides: _bad(s, **o))


def test_evaluate_per_profile_with_reasons_and_disclaimer(db_client):
    headers, owner, child = _family(db_client)
    add_health(db_client, headers, owner, ("KRONIK_HASTALIK", "Diyabet"))
    add_health(db_client, headers, child, ("ALERJI", "sut"))
    pid = insert_product(db_client, name="Sütlü Çikolata", ingredients="Şeker, süt tozu, kakao")

    resp = db_client.post(EVAL, json={"product_id": pid}, headers=headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    by_profile = {r["profile_id"]: r for r in body["results"]}
    assert by_profile[owner]["result"] == "DIKKAT"
    assert by_profile[child]["result"] == "UYGUN_DEGIL"
    assert by_profile[child]["result_label"] == "Uygun değil"
    reason = by_profile[child]["reasons"][0]
    assert reason["rule_kind_label"] == "Alerji"
    assert reason["source"] and reason["version"] == 1
    # BR-5.5.8: listede en kötü üye
    assert body["overall"] == "UYGUN_DEGIL"
    # NFR-5.2.1
    assert body["medical_disclaimer"].startswith("Tıbbi tavsiye değildir")

    # FR-4.5.11: sonuçlar kural sürümüyle kaydedildi.
    async def _results(session):
        return (await session.execute(select(CompatResult))).scalars().all()

    saved = run_db(db_client, _results)
    assert len(saved) == 2
    child_row = next(r for r in saved if r.profile_id == child)
    assert child_row.rule_versions == {"alerji-sut": 1}
    assert child_row.subject_name == "Sütlü Çikolata"


def test_selected_profiles_and_missing_health_info(db_client):
    headers, owner, child = _family(db_client, "secim@example.com")
    add_health(db_client, headers, owner, ("ALERJI", "yumurta"))
    pid = insert_product(db_client, name="Makarna", ingredients="durum buğdayı irmiği")
    only_child = db_client.post(EVAL, json={"product_id": pid, "profile_ids": [child]},
                                headers=headers).json()
    assert [r["profile_id"] for r in only_child["results"]] == [child]
    assert only_child["results"][0]["result"] is None
    assert only_child["results"][0]["message"] == "Sağlık bilgisi ekleyin."
    assert only_child["overall"] is None


def test_drug_food_interaction_is_dikkat_with_pharmacist(db_client):
    headers, owner, _ = _family(db_client, "ilac@example.com")
    add_health(db_client, headers, owner, ("ILAC", "Varfarin"))
    pid = insert_product(db_client, name="Ispanaklı Börek", ingredients="ıspanak, yufka")
    body = db_client.post(EVAL, json={"product_id": pid, "profile_ids": [owner]},
                          headers=headers).json()
    result = body["results"][0]
    assert result["result"] == "DIKKAT"
    assert result["reasons"][0]["pharmacist_advice"] == "Eczacınıza danışınız."


def test_unverified_and_missing_ingredient_products(db_client):
    headers, owner, _ = _family(db_client, "eksik@example.com")
    add_health(db_client, headers, owner, ("ALERJI", "sut"))
    unverified = insert_product(db_client, name="Ev Kurabiyesi", ingredients="un, şeker",
                                status="DOGRULANMAMIS", source="KULLANICI")
    empty = insert_product(db_client, name="Bilinmeyen")
    r1 = db_client.post(EVAL, json={"product_id": unverified, "profile_ids": [owner]},
                        headers=headers).json()["results"][0]
    assert r1["result"] == "DIKKAT" and r1["notes"]
    r2 = db_client.post(EVAL, json={"product_id": empty, "profile_ids": [owner]},
                        headers=headers).json()["results"][0]
    assert r2["result"] == "DIKKAT"
    assert r2["missing_info"] == ["İçindekiler listesi eksik.", "Alerjen bilgisi doğrulanamadı."]


def test_consent_required_and_withdrawal_stops_evaluation(db_client):
    headers = register(db_client, "rizasiz@example.com")
    create_profile(db_client, headers)
    seed_rules(db_client)
    pid = insert_product(db_client, name="Su", ingredients="su")
    resp = db_client.post(EVAL, json={"product_id": pid}, headers=headers)
    assert resp.status_code == 403
    assert resp.json()["code"] == "CONSENT_REQUIRED"


def test_withdrawing_consent_deletes_compat_results(db_client):
    headers, owner, _ = _family(db_client, "geri@example.com")
    add_health(db_client, headers, owner, ("ALERJI", "sut"))
    pid = insert_product(db_client, name="Süt", ingredients="süt")
    db_client.post(EVAL, json={"product_id": pid}, headers=headers)
    resp = db_client.request("DELETE", "/api/v1/consents/health",
                             json={"password": "parola123", "confirmed": True}, headers=headers)
    assert resp.status_code == 200, resp.text

    async def _count(session):
        return len((await session.execute(select(CompatResult))).scalars().all())

    assert run_db(db_client, _count) == 0


def test_bola_and_admin_forbidden(db_client):
    headers, owner, _ = _family(db_client, "a-sahip@example.com")
    other = register(db_client, "b-diger@example.com")
    grant_consent(db_client, other)
    pid = insert_product(db_client, name="Su", ingredients="su")
    resp = db_client.post(EVAL, json={"product_id": pid, "profile_ids": [owner]}, headers=other)
    assert resp.status_code == 403
    admin = make_admin(db_client, "yonetici-uyum@example.com")
    assert db_client.post(EVAL, json={"product_id": pid}, headers=admin).status_code == 403
    assert db_client.get("/api/v1/compatibility/alternatives",
                         params={"product_id": pid}, headers=admin).status_code == 403


def test_subject_validation(db_client):
    headers, _, _ = _family(db_client, "konu@example.com")
    resp = db_client.post(EVAL, json={}, headers=headers)
    assert resp.status_code == 422
    assert resp.json()["message"].startswith("Değerlendirme için")


def test_alternatives_same_category_max_three(db_client):
    headers, owner, child = _family(db_client, "alternatif@example.com")
    add_health(db_client, headers, owner, ("ALERJI", "sut"))
    add_health(db_client, headers, child, ("ALERJI", "sert_kabuklu_meyveler"))
    bad = insert_product(db_client, name="Sütlü Bisküvi", ingredients="un, süt",
                         category="en:biscuits")
    for i in range(4):
        insert_product(db_client, name=f"Sade Bisküvi {i}", ingredients="un, şeker",
                       allergens_confirmed=True,
                       category="en:biscuits")
    insert_product(db_client, name="Fındıklı Bisküvi", ingredients="un, fındık",
                   category="en:biscuits")
    insert_product(db_client, name="Onaysız", ingredients="un", category="en:biscuits",
                   status="DOGRULANMAMIS", source="KULLANICI")
    resp = db_client.get("/api/v1/compatibility/alternatives",
                         params={"product_id": bad}, headers=headers)
    assert resp.status_code == 200, resp.text
    names = [i["name"] for i in resp.json()["items"]]
    assert len(names) == 3 and all(n.startswith("Sade") for n in names)

    lonely = insert_product(db_client, name="Tek Ürün", ingredients="süt", category="en:rare")
    none = db_client.get("/api/v1/compatibility/alternatives",
                         params={"product_id": lonely}, headers=headers).json()
    assert none["items"] == [] and none["message"] == "Uygun alternatif bulunamadı."


def test_has_rule_true_for_seeded_drug(db_client):
    headers, owner, _ = _family(db_client, "hasrule@example.com")
    resp = db_client.post(
        "/api/v1/health-info",
        json={"profile_id": owner, "records": [{"kind": "ILAC", "value": "varfarin"}]},
        headers=headers,
    )
    assert resp.json()["items"][0]["has_rule"] is True
