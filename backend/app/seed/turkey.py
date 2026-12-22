# backend/app/seed/turkey.py — FR-4.4.3–5, LR-6.2.7, SI-3.3.5
"""Open Food Facts Türkiye seçkisi. Derleme çevrimdışı, açılışta yalnızca eksik kayıtlar."""
import argparse
import csv
import gzip
import json
import re
from dataclasses import asdict
from datetime import UTC, datetime
from itertools import islice
from pathlib import Path

from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import normalize_tr
from app.integrations.off_client import OffProduct, parse_off_payload
from app.models.product import Product, ProductSource, VerificationStatus
from app.services.off_mapping import map_off_allergens

CATALOG = Path(__file__).parent / "data" / "off-turkiye.jsonl.gz"


def valid_code(code: str) -> bool:
    if not re.fullmatch(r"[0-9]{8}|[0-9]{12,13}", code) or len(set(code)) == 1:
        return False
    return sum(int(v) * (3 if i % 2 else 1) for i, v in enumerate(reversed(code))) % 10 == 0


def record(row: dict) -> OffProduct | None:
    code = row.get("code") or ""
    if not valid_code(code):
        return None
    if isinstance(row.get("countries_tags"), list) and "en:turkey" not in row["countries_tags"]:
        return None
    if isinstance(row.get("countries_tags"), str):
        if "en:turkey" not in row["countries_tags"].split(","):
            return None
        if row.get("data_quality_errors_tags"):
            return None
        row = dict(row)
        row["brands"] = row.get("brands") or row.get("brands_en")
        row["allergens_tags"] = row.get("allergens_tags") or row.get("allergens")
        for key in ("allergens_tags", "categories_tags", "traces_tags"):
            row[key] = list(filter(None, (row.get(key) or "").split(",")))
        row["nutriments"] = {k: v for k, v in row.items() if k.endswith("_100g")}
    product = parse_off_payload(code, {"status": 1, "product": row})
    if not product or len({c for c in product.name.casefold() if c.isalpha()}) < 2:
        return None
    if normalize_tr(product.name) in {"test", "deneme", "unknown", "bilinmiyor", "yok", "urun"}:
        return None
    if not (product.brand or product.nutrition or product.ingredients_text):
        return None
    for value in (product.name, product.brand, product.ingredients_text):
        if value and re.search(r"@|https?://|www\.|[0-9]{10}|<[^>]+>|\x00", value, re.I):
            return None
    if product.ingredients_text and not any(c.isalpha() for c in product.ingredients_text):
        return None
    if product.ingredients_text and len(product.ingredients_text) > 5000:
        return None
    return product


def compile_catalog(tsv: Path, pages: list[Path], stamp: datetime, target: Path) -> int:
    products: dict[str, OffProduct] = {}
    fresh = set()
    with tsv.open(encoding="utf-8", errors="replace") as stream:
        rows = csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE)
        required = {"code", "countries_tags", "product_name", "energy-kcal_100g"}
        if not required.issubset(rows.fieldnames or []):
            raise ValueError("Invalid OFF header")
        for row in rows:
            if None in row or None in row.values() or any("\ufffd" in s for s in row.values()):
                continue
            item = record(row)
            if item:
                products[item.gtin] = item
    if not products:
        raise ValueError("No Turkish products in TSV")
    # Optional OFF search pages, prefiltered by countries_tags_en=turkey.
    for page in pages:
        for row in json.loads(page.read_bytes())["products"]:
            item = record(row)
            if item:
                previous = products.get(item.gtin)
                if previous and previous.ingredients_text and not item.ingredients_text:
                    continue
                products[item.gtin] = item
                fresh.add(item.gtin)
    with gzip.GzipFile(filename=str(target), mode="wb", mtime=0) as out:
        header = {"source": "Open Food Facts", "license": "ODbL-1.0", "fetched_at": stamp.isoformat()}
        out.write((json.dumps(header) + "\n").encode())
        for code in sorted(products):
            data = asdict(products[code])
            data["api"] = code in fresh
            out.write((json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
    return len(products)


def catalog_rows(path: Path):
    with gzip.open(path, "rt", encoding="utf8") as stream:
        header = json.loads(next(stream))
        fetched = datetime.fromisoformat(header["fetched_at"])
        for line in stream:
            data = json.loads(line)
            api = data.pop("api")
            item = OffProduct(**data)
            yield dict(
                barcode=item.gtin, name=item.name, name_normalized=normalize_tr(item.name)[:200],
                brand=item.brand, ingredients_text=item.ingredients_text,
                allergens=map_off_allergens(item.allergen_tags), traces=map_off_allergens(item.trace_tags),
                allergens_confirmed=False, category=item.category, nutri_score=item.nutri_score,
                nutrition=item.nutrition, verification_status=VerificationStatus.DOGRULANMIS,
                source=ProductSource.OFF, fetched_at=fetched if api else None,
            )


async def seed_turkey(db: AsyncSession, path: Path = CATALOG) -> int:
    """Do not overwrite a previously scanned, moderated or rejected barcode."""
    rows = catalog_rows(path)
    added = 0
    while batch := list(islice(rows, 400)):
        codes = [row["barcode"] for row in batch]
        aliases = [code[1:] for code in codes if len(code) == 13 and code.startswith("0")]
        aliases.extend("0" + code for code in codes if len(code) == 12)
        existing = set(await db.scalars(select(Product.barcode).where(Product.barcode.in_(codes + aliases))))
        pending = []
        for row in batch:
            code = row["barcode"]
            if code in existing or (len(code) == 12 and "0" + code in existing):
                continue
            if len(code) == 13 and code.startswith("0") and code[1:] in existing:
                continue
            existing.add(code)
            pending.append(row)
        if pending:
            await db.execute(insert(Product.__table__), pending)
            added += len(pending)
    await db.commit()
    return added


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("tsv", type=Path)
    parser.add_argument("pages", nargs="*", type=Path)
    parser.add_argument("--timestamp", type=datetime.fromisoformat, required=True)
    args = parser.parse_args()
    print(compile_catalog(args.tsv, args.pages, args.timestamp.astimezone(UTC), CATALOG))
