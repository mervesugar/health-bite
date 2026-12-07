# backend/app/services/reauth.py — NFR-5.3.3, NFR-5.3.4, FR-4.9 A1
"""Hassas işlemler öncesi parola yeniden doğrulaması.

NFR-5.3.4: "Verilerimi indir", "Sağlık Verisini Sil" ve hesap kapatma
işlemleri kullanıcının parolasını yeniden girmeden başlamaz.
4.9.2 A1 / NFR-5.3.3: parola denemeleri giriş kilidi sayacını
(failed_login_count / locked_until) paylaşır; art arda 5 yanlış denemede
hesap 15 dakika kilitlenir.
"""
from datetime import UTC, datetime, timedelta
from math import ceil

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.security import verify_password
from app.core.security_log import log_account_locked, log_login_failure
from app.models.user import User

LOCK_THRESHOLD = 5
LOCK_MINUTES = 15


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


async def verify_password_or_raise(
    db: AsyncSession, user: User, password: str
) -> None:
    """Parolayı doğrular; yanlışsa kilide sayan, kilitliyse reddeder.

    Başarısız denemeler user.failed_login_count sayaçını artırır (giriş
    kilidiyle paylaşımlı — A1). Doğrulama başarılıysa sayaç sıfırlanır ve
    tek başına commit edilir; asıl işlem kendi transaction'ında kalır.
    """
    now = _utcnow()
    locked_until = _as_utc(user.locked_until)
    if locked_until is not None and locked_until > now:
        remaining = ceil((locked_until - now).total_seconds())
        raise AppException(
            423,
            "ACCOUNT_LOCKED",
            "errors.account_locked",
            headers={"Retry-After": str(remaining)},
            message_kwargs={"seconds": remaining},
        )

    if not verify_password(password, user.password_hash):
        user.failed_login_count += 1
        if user.failed_login_count >= LOCK_THRESHOLD:
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_login_count = 0
            await db.commit()
            log_account_locked(user.id, LOCK_MINUTES)
            remaining = ceil((user.locked_until - now).total_seconds())
            raise AppException(
                423,
                "ACCOUNT_LOCKED",
                "errors.account_locked",
                headers={"Retry-After": str(remaining)},
                message_kwargs={"seconds": remaining},
            )
        await db.commit()
        log_login_failure(user.id, "wrong_password")
        raise AppException(
            401, "INVALID_CREDENTIALS", "errors.invalid_credentials", field="password"
        )

    user.failed_login_count = 0
    user.locked_until = None
    await db.commit()
