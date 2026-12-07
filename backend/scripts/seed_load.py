# backend/scripts/seed_load.py — NFR-5.1.6, NFR-5.1.7 (yük testi verisi)
"""Süre hedeflerini ölçmek için 100.000 ürün ve 10.000 fiş satırı ekler.

Kayıtlar sentetiktir; gerçek kişi verisi içermez. Ürünler "YUK-TESTI" markasıyla, test hesabı
LOAD_TEST_EMAIL ile işaretlenir ve --clean ile geri alınır.

    LOAD_TEST_PASSWORD=... python -m scripts.seed_load
    python -m scripts.seed_load --clean
Barkodlar 869 + 9 hane + kontrol hanesi biçimindedir: locustfile.py aynı kuralla üretir.
"""
import argparse
import asyncio
import logging
import os
import random
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.i18n import t
from app.core.security import hash_password, normalize_email
from app.core.text import normalize_tr
from app.db.session import AsyncSessionLocal
from app.models.product import Product, ProductSource, VerificationStatus
from app.models.receipt import Receipt, ReceiptLine, ReceiptStatus
from app.models.user import Role, User
from app.services.plans import delete_user_plans

BRAND = "YUK-TESTI"
DEFAULT_EMAIL = "yuk-testi@example.invalid"
BATCH = 2000
WORDS = ["Tam Buğday", "Yulaf", "Pirinç", "Domates", "Süzme", "Organik", "Kepekli", "Ezme",
         "Bisküvi", "Makarna", "Yoğurt", "Peynir", "Sos", "Çorba", "Gofret", "Kraker"]
ALLERGENS = ["gluten_iceren_tahillar", "sut", "yumurta", "soya", "sert_kabuklu_meyveler",
             "susam", "yerfistigi"]


def ean13(n: int) -> str:
    """n → 869 önekli geçerli EAN-13 (sentetik)."""
    body = f"869{n:09d}"
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(body))
    return body + str((10 - total % 10) % 10)


def product_rows(count: int, rng: random.Random) -> list[dict]:
    now = datetime.now(UTC)
    rows = []
    for i in range(count):
        name = f"{rng.choice(WORDS)} {rng.choice(WORDS)} {i}"
        allergens = rng.sample(ALLERGENS, rng.randint(0, 2))
        rows.append({
            "barcode": ean13(i),
            "name": name,
            "name_normalized": normalize_tr(name),
            "brand": BRAND,
            "ingredients_text": ", ".join(rng.sample(WORDS, 4)).lower(),
            "allergens": allergens,
            "traces": [],
            "category": rng.choice(["Tahıl", "Süt ürünü", "Atıştırmalık", "Hazır yemek"]),
            "nutri_score": rng.choice("ABCDE"),
            "source": ProductSource.YONETICI,
            "verification_status": VerificationStatus.DOGRULANMIS,
            "created_at": now,
            "updated_at": now,
        })
    return rows


async def seed(db: AsyncSession, *, products: int, lines: int, email: str, password: str,
               rng: random.Random) -> tuple[int, int]:
    rows = product_rows(products, rng)
    for start in range(0, len(rows), BATCH):
        await db.execute(insert(Product), rows[start:start + BATCH])
    user = User(email=email, password_hash=hash_password(password), role=Role.KULLANICI)
    db.add(user)
    await db.flush()
    per_receipt = 50
    today = datetime.now(UTC).date()
    line_rows: list[dict] = []
    for r in range((lines + per_receipt - 1) // per_receipt):
        count = min(per_receipt, lines - r * per_receipt)
        receipt_date: date = today - timedelta(days=r % 120)
        receipt = Receipt(user_id=user.id, receipt_date=receipt_date,
                          status=ReceiptStatus.ONAYLANDI, receipt_total=Decimal("0"),
                          profile_ids=[], confirmed_at=datetime.now(UTC))
        db.add(receipt)
        await db.flush()
        total = Decimal("0")
        for pos in range(count):
            price = Decimal(rng.randint(500, 25000)) / 100
            total += price
            line_rows.append({"receipt_id": receipt.id, "position": pos,
                              "read_name": rng.choice(WORDS).upper(), "price": price,
                              "confidence": 0.95, "corrected": False})
        receipt.receipt_total = total
    for start in range(0, len(line_rows), BATCH):
        await db.execute(insert(ReceiptLine), line_rows[start:start + BATCH])
    await db.commit()
    return products, len(line_rows)


async def clean(db: AsyncSession, email: str) -> None:
    user_id = (await db.execute(select(User.id).where(User.email == email))).scalar_one_or_none()
    if user_id is not None:
        await delete_user_plans(db, user_id)
        await db.execute(delete(User).where(User.id == user_id))
    await db.execute(delete(Product).where(Product.brand == BRAND))
    await db.commit()


async def _main(args: argparse.Namespace) -> None:
    email = normalize_email(os.environ.get("LOAD_TEST_EMAIL", DEFAULT_EMAIL))
    async with AsyncSessionLocal() as db:
        if args.clean:
            await clean(db, email)
            return
        password = os.environ.get("LOAD_TEST_PASSWORD", "")
        if len(password) < 8:
            raise SystemExit(t("errors.password_policy"))
        products, lines = await seed(db, products=args.products, lines=args.lines, email=email,
                                     password=password, rng=random.Random(args.seed))
        logging.getLogger("seed_load").info(t("scripts.seed_load_done", products=products,
                                               lines=lines))


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    parser = argparse.ArgumentParser(description="Yük testi verisi")
    parser.add_argument("--products", type=int, default=100_000)
    parser.add_argument("--lines", type=int, default=10_000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--clean", action="store_true")
    asyncio.run(_main(parser.parse_args(argv)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
