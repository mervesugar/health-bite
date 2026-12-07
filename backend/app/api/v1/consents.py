# backend/app/api/v1/consents.py — FR-4.2.1–4.2.2, FR-4.2.10, BR-5.5.2, NFR-5.3.6, LR-6.2.1
"""Sağlık verisi açık rıza uçları (/api/v1/consents).

FR-4.2.1–4.2.2: açık rıza onay tarihi ve metin sürümüyle saklanır; onay olmadan
sağlık bilgisi ekranı/uçları açılmaz.
FR-4.2.10 / BR-5.5.2: açık rıza geri çekildiğinde parola doğrulanır ve tek bir
transaction içinde hesabın tüm sağlık kayıtları silinir.
NFR-5.3.6: SISTEM_YONETICISI rolü bu uçlara erişemez (403).
NFR-5.3.11 / LR-6.2.1 / LR-6.2.3: açık rıza kaydı tarih ve sürümle saklanır.
"""
from datetime import UTC, datetime, timedelta
from math import ceil
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.security import require_role, verify_password
from app.core.security_log import (
    log_account_locked,
    log_health_consent_given,
    log_health_consent_withdrawn,
    log_login_failure,
)
from app.db.session import get_db
from app.models.consent import Consent, ConsentType
from app.models.health_record import HealthRecord
from app.models.profile import Profile
from app.models.user import Role, User
from app.schemas.consent import (
    CURRENT_HEALTH_CONSENT_VERSION,
    HealthConsentCreate,
    HealthConsentStatusOut,
    HealthConsentWithdrawOut,
    HealthConsentWithdrawRequest,
)

router = APIRouter(prefix="/consents", tags=["consents"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]

_LOCK_THRESHOLD = 5
_LOCK_MINUTES = 15


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


async def get_active_health_consent(db: AsyncSession, user_id: int) -> Consent | None:
    """Kullanıcının geri çekilmemiş aktif sağlık açık rızasını döner."""
    result = await db.execute(
        select(Consent)
        .where(
            Consent.user_id == user_id,
            Consent.consent_type == ConsentType.SAGLIK_ACIK_RIZA,
            Consent.withdrawn_at.is_(None),
        )
        .order_by(Consent.given_at.desc(), Consent.id.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def require_health_consent(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Consent:
    """FR-4.2.1 / BR-5.5.2 / NFR-5.3.11: aktif rıza yoksa 403 CONSENT_REQUIRED döner."""
    consent = await get_active_health_consent(db, current_user.id)
    if consent is None:
        raise AppException(403, "CONSENT_REQUIRED", "errors.health_consent_required")
    return consent


def _consent_status_out(consent: Consent | None) -> HealthConsentStatusOut:
    if consent is None:
        return HealthConsentStatusOut(
            consent_type=ConsentType.SAGLIK_ACIK_RIZA,
            active=False,
            text_version=None,
            given_at=None,
            withdrawn_at=None,
            current_version=CURRENT_HEALTH_CONSENT_VERSION,
            consent_text_summary=t("consents.health_consent_summary"),
        )
    return HealthConsentStatusOut(
        consent_type=consent.consent_type,
        active=consent.withdrawn_at is None,
        text_version=consent.text_version,
        given_at=consent.given_at,
        withdrawn_at=consent.withdrawn_at,
        current_version=CURRENT_HEALTH_CONSENT_VERSION,
        consent_text_summary=t("consents.health_consent_summary"),
    )


# --- FR-4.2.1, FR-4.2.2, LR-6.2.1, LR-6.2.3, NFR-5.3.6 ---
@router.get("/health", response_model=HealthConsentStatusOut)
async def get_health_consent_status(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthConsentStatusOut:
    """Kullanıcının sağlık açık rıza durumunu ve aydınlatıcı rıza özetini döner."""
    result = await db.execute(
        select(Consent)
        .where(
            Consent.user_id == current_user.id,
            Consent.consent_type == ConsentType.SAGLIK_ACIK_RIZA,
        )
        .order_by(Consent.given_at.desc(), Consent.id.desc())
        .limit(1)
    )
    latest = result.scalar_one_or_none()
    return _consent_status_out(latest)


# --- FR-4.2.1, FR-4.2.2, BR-5.5.2, NFR-5.3.11, LR-6.2.1, LR-6.2.3 ---
@router.post("/health", status_code=201, response_model=HealthConsentStatusOut)
async def grant_health_consent(
    payload: HealthConsentCreate,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthConsentStatusOut:
    """Sağlık verisi açık rızasını onay tarihi ve metin sürümüyle kaydeder."""
    if not payload.approved:
        raise AppException(
            422, "VALIDATION_ERROR", "errors.health_consent_required", field="approved"
        )
    version = payload.text_version.strip()
    if not version or len(version) > 32:
        raise AppException(422, "VALIDATION_ERROR", "errors.validation", field="text_version")

    existing = await get_active_health_consent(db, current_user.id)
    if existing is not None and existing.text_version == version:
        return _consent_status_out(existing)

    now = _utcnow()
    if existing is not None:
        existing.withdrawn_at = now

    consent = Consent(
        user_id=current_user.id,
        consent_type=ConsentType.SAGLIK_ACIK_RIZA,
        text_version=version,
        given_at=now,
    )
    db.add(consent)
    await db.commit()
    await db.refresh(consent)
    log_health_consent_given(current_user.id, version)
    return _consent_status_out(consent)


# --- FR-4.2.10, BR-5.5.2, NFR-5.3.4, DB-6.1.8 ---
@router.delete("/health", response_model=HealthConsentWithdrawOut)
async def withdraw_health_consent(
    payload: HealthConsentWithdrawRequest,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthConsentWithdrawOut:
    """Açık rızayı parola doğrulamasıyla geri çeker ve tüm sağlık kayıtlarını tek işlemde siler."""
    if not payload.confirmed:
        raise AppException(
            422,
            "VALIDATION_ERROR",
            "errors.consent_withdraw_confirmation_required",
            field="confirmed",
        )

    now = _utcnow()
    locked_until = _as_utc(current_user.locked_until)
    if locked_until is not None and locked_until > now:
        remaining = ceil((locked_until - now).total_seconds())
        raise AppException(
            423,
            "ACCOUNT_LOCKED",
            "errors.account_locked",
            headers={"Retry-After": str(remaining)},
            message_kwargs={"seconds": remaining},
        )

    if not verify_password(payload.password, current_user.password_hash):
        current_user.failed_login_count += 1
        if current_user.failed_login_count >= _LOCK_THRESHOLD:
            current_user.locked_until = now + timedelta(minutes=_LOCK_MINUTES)
            current_user.failed_login_count = 0
            await db.commit()
            log_account_locked(current_user.id, _LOCK_MINUTES)
            remaining = ceil((current_user.locked_until - now).total_seconds())
            raise AppException(
                423,
                "ACCOUNT_LOCKED",
                "errors.account_locked",
                headers={"Retry-After": str(remaining)},
                message_kwargs={"seconds": remaining},
            )
        await db.commit()
        log_login_failure(current_user.id, "wrong_password")
        raise AppException(
            401, "INVALID_CREDENTIALS", "errors.invalid_credentials", field="password"
        )

    current_user.failed_login_count = 0
    current_user.locked_until = None

    active_result = await db.execute(
        select(Consent).where(
            Consent.user_id == current_user.id,
            Consent.consent_type == ConsentType.SAGLIK_ACIK_RIZA,
            Consent.withdrawn_at.is_(None),
        )
    )
    active_consents = list(active_result.scalars().all())
    if not active_consents:
        await db.commit()
        raise AppException(404, "NOT_FOUND", "errors.health_consent_not_active")

    try:
        for item in active_consents:
            item.withdrawn_at = now

        profile_ids_subq = select(Profile.id).where(Profile.user_id == current_user.id)
        del_result = await db.execute(
            delete(HealthRecord).where(HealthRecord.profile_id.in_(profile_ids_subq))
        )
        deleted_count = int(del_result.rowcount or 0)
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    log_health_consent_withdrawn(current_user.id, deleted_count)
    return HealthConsentWithdrawOut(
        message=t("consents.health_withdrawn"),
        withdrawn_at=now,
        deleted_records=deleted_count,
    )
