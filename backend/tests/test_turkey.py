# backend/tests/test_turkey.py — FR-4.3.6, FR-4.4.3–5, LOC-6.3.6, LR-6.2.7
from datetime import UTC, datetime

from app.seed.turkey import CATALOG, catalog_rows, compile_catalog, record, seed_turkey, valid_code
from app.services.receipts import match_product
from tests.helpers import insert_product, register, run_db


def test_country_and_checksum():
    row = dict(code="8683417002564", product_name="Örnek", brands="Örnek", countries_tags="en:turkey")
    assert valid_code(row["code"])
    assert not valid_code("8683417002565")
    assert not valid_code("00000000")
    assert record({**row, "countries_tags": "en:france", "ingredients_text": "en:turkey"}) is None
    assert record({**row, "data_quality_errors_tags": "en:invalid"}) is None
    assert record({**row, "product_name": ""}) is None
    assert record({**row, "product_name": "aaa"}) is None
    assert record({**row, "ingredients_text": "foo@example.com"}) is None
    assert record(row).nutrition is None


def test_snapshot_preserves_previous_entries(db_client, tmp_path):
    tsv = tmp_path / "sample.tsv"
    target = tmp_path / "sample.gz"
    tsv.write_text(
        "code\tcountries_tags\tproduct_name\tbrands\tallergens\tenergy-kcal_100g\n"
        "8683417002564\ten:turkey\tÖrnek Çikolata\tTest\ten:milk\t300\n"
        "8684000451011\ten:france,en:turkey\tTest Ayran\tTest\ten:milk\t28\n",
        encoding="utf8",
    )
    assert compile_catalog(tsv, [], datetime.now(UTC), target) == 2
    owner = register(db_client, "snapshot@example.com")
    insert_product(db_client, name="Yerel", barcode="8684000451011")
    assert run_db(db_client, lambda db: seed_turkey(db, target)) == 1
    assert run_db(db_client, lambda db: seed_turkey(db, target)) == 0
    api = "/api/v1/products"
    assert db_client.get(api + "/barcode/8684000451011", headers=owner).json()["name"] == "Yerel"
    response = db_client.get(api + "/search", headers=owner, params={"q": "test cikolata"})
    item = response.json()["items"][0]
    assert item["source"] == "OFF" and not item["allergens_confirmed"]
    assert item["allergens"][0]["key"] == "sut"
    assert item["nutrition"]["values"]["energy-kcal"] == 300
    assert "unit" not in item["nutrition"]


def test_receipt_avoids_ambiguous_match(db_client):
    insert_product(db_client, name="Ayran", brand="Deniz")
    choice = insert_product(db_client, name="Ayran", brand="Örnek")
    assert run_db(db_client, lambda db: match_product(db, "AYRAN")) is None
    assert run_db(db_client, lambda db: match_product(db, "ORNEK AYRAN")).id == choice


def test_embedded_catalog(db_client):
    rows = list(catalog_rows(CATALOG))
    assert rows and all(valid_code(row["barcode"]) for row in rows)
    assert len(rows) == len({row["barcode"] for row in rows})
    assert run_db(db_client, seed_turkey) == len(rows)
    assert run_db(db_client, seed_turkey) == 0


def test_label_supplements_are_scoped_and_consistent(db_client):
    from app.api.v1.chat import _nutrient_reply
    from app.models.product import Product
    from app.schemas.product import ProductOut
    from app.services.compat_service import product_subject

    async def check(db):
        await seed_turkey(db)
        from sqlalchemy import select
        for code, kcal in (("8683417002564", 573), ("8684000451011", 26)):
            item = await db.scalar(select(Product).where(Product.barcode == code))
            out = ProductOut.from_model(item)
            assert out.nutrition["values"]["energy-kcal"] == kcal
            assert str(kcal) in _nutrient_reply(item, "Kaç kalori?")
            subject = product_subject(item)
            assert "sut" in subject.allergens and not subject.allergens_confirmed
            assert subject.ingredients_text == out.ingredients_text
            assert "ambalaj" in out.source_note.lower()
            item.source = "YONETICI"
            assert ProductOut.from_model(item).ingredients_text is None
    run_db(db_client, check)


def test_catalog_search_and_barcode_api(db_client):
    headers = register(db_client, "turkey-search@example.com")
    run_db(db_client, seed_turkey)
    api = "/api/v1/products"
    response = db_client.get(api + "/search", headers=headers, params={"q": "ulker gofret"})
    assert response.status_code == 200
    assert response.json()["total"] >= 1
    assert any(row["ingredients_text"] for row in response.json()["items"])
    for code, energy in (("8683417002564", 573), ("8684000451011", 26)):
        result = db_client.get(api + "/barcode/" + code, headers=headers)
        assert result.status_code == 200
        data = result.json()
        assert data["nutrition"]["values"]["energy-kcal"] == energy
        assert data["ingredients_text"] and data["source_note"]
        assert not data["allergens_confirmed"]
