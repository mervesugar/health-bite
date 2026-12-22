# backend/tests/test_label.py
from app.integrations.off_client import parse_off_payload


def test_label_preserves_zero_and_only_scales_compatible_quantities():
    product = parse_off_payload(
        "12345678",
        {
            "status": 1,
            "product": {
                "product_name": "Test",
                "quantity": "0,17 l",
                "serving_size": "50 g",
                "nutrition_data_per": "100ml",
                "nutriments": {
                    "salt_100g": "0",
                    "proteins_100g": 2,
                    "fat_100g": -2,
                    "fiber_100g": "nan",
                },
            },
        },
    )
    assert product.nutrition == {
        "unit": "ml",
        "quantity": 170,
        "values": {"salt": 0, "proteins": 2},
    }


def test_label_language_fallback_and_priority():
    fields = {"generic_name_tr": "Test", "ingredients_text_en": "Salt"}
    parsed = parse_off_payload("12345678", {"status": 1, "product": fields})
    assert parsed.ingredients_text == "Salt"
    fields["ingredients_text_tr"] = "Tuz"
    assert parse_off_payload("12345678", {"status": 1, "product": fields}).ingredients_text == "Tuz"
