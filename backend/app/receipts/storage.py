# backend/app/receipts/storage.py — NFR-5.3.13, DB-6.1.5, BR-5.5.10
"""Fiş görselinin geçici dosyası.

DB-6.1.5: görsel veritabanına yazılmaz. NFR-5.3.13 / BR-5.5.10: görsel OCR biter bitmez
silinir (çağıran try/finally kullanır); hata veya çökme durumunda da en geç 5 dakika
içinde periyodik temizleyici siler. Dosya adı rastgeledir; kullanıcı bilgisi içermez.
"""
import asyncio
import contextlib
import logging
import os
import secrets
import tempfile
import time
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_PREFIX = "fis-"


def temp_dir() -> Path:
    configured = get_settings().RECEIPT_TMP_DIR
    path = Path(configured) if configured else Path(tempfile.gettempdir()) / "healthbite-receipts"
    path.mkdir(parents=True, exist_ok=True, mode=0o700)
    return path


def write_temp(content: bytes, suffix: str) -> Path:
    path = temp_dir() / f"{_PREFIX}{secrets.token_hex(16)}{suffix}"
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(content)
    return path


def delete(path: Path | None) -> None:
    if path is None:
        return
    with contextlib.suppress(FileNotFoundError):
        path.unlink()


def cleanup_stale(max_age_seconds: int | None = None, now: float | None = None) -> int:
    """max_age_seconds'tan eski geçici fiş dosyalarını siler; silinen sayıyı döner."""
    limit = max_age_seconds if max_age_seconds is not None else (
        get_settings().RECEIPT_TMP_MAX_AGE_SECONDS
    )
    current = now if now is not None else time.time()
    removed = 0
    for path in temp_dir().glob(f"{_PREFIX}*"):
        try:
            if current - path.stat().st_mtime >= limit:
                path.unlink()
                removed += 1
        except FileNotFoundError:
            continue
    return removed


async def cleanup_loop(interval_seconds: float = 60.0) -> None:
    """Uygulama ömrü boyunca dakikada bir çalışır; 5 dk'dan eski dosyaları siler."""
    while True:
        try:
            removed = cleanup_stale()
            if removed:
                logger.info("Eski fiş görselleri silindi: %d", removed)
        except OSError:
            logger.exception("Fiş geçici dosya temizliği başarısız")
        await asyncio.sleep(interval_seconds)
