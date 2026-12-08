# backend/app/seed/__main__.py — DB-6.1.11
"""`python -m app.seed`: sentetik başlangıç verilerini (uyum kuralları, örnek duyurular) yükler."""
import asyncio
import logging

from app.db.session import AsyncSessionLocal
from app.seed.compat_rules import seed_compat_rules
from app.seed.demo_announcements import seed_demo_announcements

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed")


async def _main() -> None:
    async with AsyncSessionLocal() as session:
        added = await seed_compat_rules(session)
        announcements = await seed_demo_announcements(session)
    logger.info("Seed tamamlandı: %s yeni uyum kuralı, %s örnek duyuru", added, announcements)


if __name__ == "__main__":
    asyncio.run(_main())
