# backend/app/seed/__main__.py — DB-6.1.11
"""`python -m app.seed`: sentetik başlangıç verilerini (uyum kuralları) yükler."""
import asyncio
import logging

from app.db.session import AsyncSessionLocal
from app.seed.compat_rules import seed_compat_rules

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed")


async def _main() -> None:
    async with AsyncSessionLocal() as session:
        added = await seed_compat_rules(session)
    logger.info("Seed tamamlandı: %s yeni uyum kuralı", added)


if __name__ == "__main__":
    asyncio.run(_main())
