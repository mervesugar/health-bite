# backend/app/services/label_details.py — FR-4.4.5, FR-4.5.1, LR-6.2.7
"""Separately sourced label data fills blank OFF fields without modifying the catalog."""
from dataclasses import dataclass

from app.core.i18n import t
from app.core.text import normalize_tr
from app.models.product import Product, ProductSource, VerificationStatus


@dataclass(frozen=True)
class LabelDetails:
    ingredients: str | None
    nutrition: dict | None
    allergens: tuple[str, ...]
    traces: tuple[str, ...]
    note: str | None = None


# OFF label photo https://images.openfoodfacts.org/images/products/868/341/700/2564/ingredients_tr.5.full.jpg
# https://yorsan.com.tr/urun/yorsan-ayran-yarim-yagli-170-ml/
# GTIN cross-check https://yorsan.com.tr/wp-content/uploads/2025/10/yorsan-katalog-tr-2025.pdf
_SUPPLEMENTS = {
    "8683417002564": ("tadelle", "cikolata", "tadelle_label", ("sut", "sert_kabuklu_meyveler"),
                      ("yerfistigi", "sert_kabuklu_meyveler"), {
        "unit": "g", "quantity": 60, "serving_size": 25,
        "values": {"energy-kcal": 573, "fat": 38.5, "saturated-fat": 19,
                   "carbohydrates": 45, "sugars": 41.3, "fiber": 3.4, "proteins": 10.1, "salt": 0.3},
    }),
    "8684000451011": ("yorsan", "ayran", "yorsan_label", ("sut",), (), {
        "unit": "ml", "quantity": 170,
        "values": {"energy-kcal": 26, "fat": 0.8, "saturated-fat": 0.5,
                   "carbohydrates": 2.1, "sugars": 2.1, "proteins": 2, "salt": 0.75},
    }),
}


def label_details(product: Product) -> LabelDetails:
    base = LabelDetails(product.ingredients_text, product.nutrition,
                        tuple(product.allergens or ()), tuple(product.traces or ()))
    supplement = _SUPPLEMENTS.get(product.barcode or "")
    if (not supplement or product.source != ProductSource.OFF or product.allergens_confirmed
            or product.verification_status != VerificationStatus.DOGRULANMIS):
        return base
    brand, kind, key, allergens, traces, nutrition = supplement
    if brand != normalize_tr(product.brand) or kind not in normalize_tr(product.name):
        return base
    # Do not combine different recipes with the archived label.
    if (base.ingredients or "").strip():
        return base
    if key == "tadelle_label":
        ingredients = t("products.tadelle_label")
        source = t("products.tadelle_label_source")
    elif key == "yorsan_label":
        ingredients = t("products.yorsan_label")
        source = t("products.yorsan_label_source")
    else:
        return base
    return LabelDetails(
        ingredients, base.nutrition or nutrition,
        tuple(dict.fromkeys(base.allergens + allergens)), tuple(dict.fromkeys(base.traces + traces)),
        source,
    )
