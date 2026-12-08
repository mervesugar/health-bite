# backend/app/seed/demo_announcements.py — FR-4.10.1–4.10.6, FR-4.11.11, DB-6.1.11
"""Geliştirme/sunum ortamı için örnek duyuru listesi.

TBD-6.4.7: gerçek liste yönetici panelinden CSV ile aktarılır. Hiç aktarım yapılmamışsa
Duyurular ekranı boş kalır; yerel kurulumda ekranın gösterilebilmesi için bu modül
`app/seed/data/ornek_duyurular.csv` dosyasını (sentetik veri, firma adları "(demo)" ekli)
yönetici CSV aktarımıyla AYNI doğrulama ve yazma yolundan (parse_csv + replace_announcements)
yükler.

- Yalnızca hiç aktarım yoksa çalışır; yöneticinin yüklediği liste asla ezilmez ve yönetici
  yeni CSV aktardığında örnek kayıtlar silinir (FR-4.11.11).
- ENVIRONMENT=production ya da SEED_DEMO_ANNOUNCEMENTS=false ise hiç çalışmaz.
"""
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.announcement import AnnouncementImport
from app.services.announcements import parse_csv, replace_announcements

DEMO_FILE = Path(__file__).parent / "data" / "ornek_duyurular.csv"


async def seed_demo_announcements(session: AsyncSession) -> int:
    """Örnek duyuruları yükler; eklenen kayıt sayısını (ya da 0) döner."""
    settings = get_settings()
    if settings.ENVIRONMENT == "production" or not settings.SEED_DEMO_ANNOUNCEMENTS:
        return 0
    existing = (await session.execute(select(AnnouncementImport.id).limit(1))).first()
    if existing is not None:
        return 0
    rows = parse_csv(DEMO_FILE.read_bytes())
    await replace_announcements(session, rows, imported_by=None, file_name=DEMO_FILE.name)
    await session.commit()
    return len(rows)
