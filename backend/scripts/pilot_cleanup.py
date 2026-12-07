# backend/scripts/pilot_cleanup.py — NFR-5.3.15, BR-5.5.18, LR-6.2.3, 2.6 Pilot planı
"""Pilot bitiminden sonra pilot verisini siler ve güvenlik günlüklerini temizler.

- Tüm KULLANICI hesapları, hesap kapatma ile aynı yoldan silinir (planlar açıkça, kalan veri
  ON DELETE CASCADE ile: profiller, sağlık kayıtları, rızalar, fişler, sohbet, yemek analizleri).
- Yönetici işlem günlüğünde (audit_logs) hesap bağlantısı kaldırılır (anonimleştirme); ürün ve
  kural geçmişi korunur.
- SECURITY_LOG_FILE ve döndürülmüş kopyaları silinir.
Yönetici hesapları ve ürün/kural/duyuru katalogları silinmez.

Kullanım:
    python -m scripts.pilot_cleanup --pilot-end 2027-03-31 --dry-run
    python -m scripts.pilot_cleanup --pilot-end 2027-03-31 --yes
NFR-5.3.15: pilot bitişinden sonraki 30 gün içinde çalıştırılmalıdır.
"""
import argparse
import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.i18n import t
from app.db.session import AsyncSessionLocal
from app.models.audit import AuditLog
from app.models.user import Role, User
from app.services.plans import delete_user_plans

DEADLINE_DAYS = 30
logger = logging.getLogger("pilot_cleanup")


@dataclass
class CleanupReport:
    users: int
    audit_logs: int
    log_files: list[Path]


def security_log_files(path: str) -> list[Path]:
    """SECURITY_LOG_FILE ve TimedRotatingFileHandler'ın ürettiği tarihli kopyaları."""
    if not path:
        return []
    base = Path(path)
    if not base.parent.exists():
        return []
    return sorted(p for p in base.parent.glob(f"{base.name}*") if p.is_file())


async def run_cleanup(db: AsyncSession, *, dry_run: bool, log_path: str) -> CleanupReport:
    user_ids = (
        await db.execute(select(User.id).where(User.role == Role.KULLANICI))
    ).scalars().all()
    audit_count = (
        await db.execute(select(func.count(AuditLog.id)).where(AuditLog.actor_id.is_not(None)))
    ).scalar_one()
    files = security_log_files(log_path)
    if dry_run:
        return CleanupReport(len(user_ids), audit_count, files)
    try:
        for user_id in user_ids:
            await delete_user_plans(db, user_id)
        if user_ids:
            await db.execute(
                delete(User).where(User.id.in_(user_ids)).execution_options(
                    synchronize_session=False
                )
            )
        await db.execute(
            update(AuditLog).where(AuditLog.actor_id.is_not(None)).values(actor_id=None)
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    for file in files:
        file.unlink(missing_ok=True)
    return CleanupReport(len(user_ids), audit_count, files)


def check_window(pilot_end: date, today: date) -> int:
    """Pilot bitmeden çalıştırılmaz; 30 günü geçtiyse yine çalışır ama uyarı verir."""
    days = (today - pilot_end).days
    if days < 0:
        raise SystemExit(t("scripts.pilot_not_ended", date=pilot_end.strftime("%d.%m.%Y")))
    if days > DEADLINE_DAYS:
        logger.warning(t("scripts.pilot_cleanup_late", days=days))
    return days


async def _main(args: argparse.Namespace) -> CleanupReport:
    async with AsyncSessionLocal() as db:
        return await run_cleanup(
            db, dry_run=args.dry_run, log_path=get_settings().SECURITY_LOG_FILE
        )


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    parser = argparse.ArgumentParser(description="Pilot verisi ve güvenlik günlüğü temizliği")
    parser.add_argument("--pilot-end", required=True, type=date.fromisoformat)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--dry-run", action="store_true")
    group.add_argument("--yes", action="store_true", help="geri alınamaz silmeyi onayla")
    args = parser.parse_args(argv)
    check_window(args.pilot_end, datetime.now(UTC).date())
    report = asyncio.run(_main(args))
    key = "scripts.pilot_cleanup_dry_run" if args.dry_run else "scripts.pilot_cleanup_done"
    logger.info(t(key, users=report.users, logs=report.audit_logs, files=len(report.log_files)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
