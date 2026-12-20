# backend/app/api/v1/auth.py — FR-4.1.1–4.1.6, NFR-5.3.1–5.3.3, FR-4.13.2–4.13.4, LR-6.2.2
"""Kimlik doğrulama uçları (/api/v1/auth).

FR-4.1.1 kayıt · FR-4.1.2 e-posta tekrarı 409 · FR-4.1.3 aydınlatma onayı
zorunlu · FR-4.1.4 giriş (jeton çifti) · FR-4.1.5 çıkış (iki jeton geçersiz)
· FR-4.1.6 parola sıfırlama (30 dk, tek kullanımlık). NFR-5.3.3: 5 hatalı
girişte 15 dk kilit, yanıtta kalan saniye. A5: sıfırlama isteği kayıtlı olsun
olmasın aynı yanıt. CI-3.4.13: e-postada yalnızca sıfırlama bağlantısı.
"""
from datetime import UTC, datetime, timedelta
from math import ceil
from secrets import token_urlsafe
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.security import (
    ACCESS_TOKEN_LIFETIME,
    REFRESH_TOKEN_LIFETIME,
    create_access_token,
    generate_refresh_token,
    get_current_user,
    hash_password,
    hash_token,
    normalize_email,
    verify_dummy_password,
    verify_password,
)
from app.core.security_log import (
    log_account_locked,
    log_login_failure,
    log_login_success,
    log_logout,
    log_password_reset_completed,
    log_password_reset_request,
    log_register,
)
from app.db.session import get_db
from app.integrations.email import EmailSender, build_reset_url, deliver_reset, get_email_sender
from app.models.consent import Consent, ConsentType
from app.models.token import PasswordResetToken, RefreshToken, TokenBlacklist
from app.models.user import Role, User
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# NFR-5.3.3: 5 başarısız girişte 15 dakika kilit.
LOCK_THRESHOLD = 5
LOCK_MINUTES = 15
# FR-4.1.6: sıfırlama bağlantısı 30 dakika geçerli.
RESET_TOKEN_MINUTES = 30


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(value: datetime | None) -> datetime | None:
    """SQLite test ortamında naif dönebilen damgaları UTC'ye taşır (DB-6.1.9)."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


def _token_response(user: User, access_token: str, refresh_token: str) -> TokenResponse:
    return TokenResponse(
        access_token=access_token,
        expires_in=int(ACCESS_TOKEN_LIFETIME.total_seconds()),
        refresh_token=refresh_token,
        refresh_expires_in=int(REFRESH_TOKEN_LIFETIME.total_seconds()),
        user=UserOut(id=user.id, email=user.email, role=user.role),
    )


async def _issue_tokens(db: AsyncSession, user: User) -> TokenResponse:
    """Erişim + yenileme jetonu çifti üretir ve yenileme özetini DB'ye yazar."""
    access_token, _, _ = create_access_token(user)
    refresh_plain, refresh_hash, refresh_exp = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id, token_hash=refresh_hash, expires_at=refresh_exp
        )
    )
    await db.flush()
    return _token_response(user, access_token, refresh_plain)


async def _load_user_by_email(db: AsyncSession, email: str) -> User | None:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


# --- FR-4.1.1, FR-4.1.2, FR-4.1.3 / LR-6.2.2, A1, A2, A3 ---
@router.post("/register", status_code=201, response_model=TokenResponse)
async def register(
    payload: RegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Hesap oluşturur ve oturumu açar.

    A1: kayıtlı e-posta → 409 ve giriş yapmaya yönlendiren mesaj.
    A2: parola kurala uymaz → 422, parola alanı işaretli.
    A3: zorunlu alan boş/geçersiz → 422, hatalı alan işaretli (FR-4.13.1).
    """
    email = normalize_email(payload.email)
    existing = await _load_user_by_email(db, email)
    if existing is not None:
        # A1: hesap oluşturulmaz; kullanıcı giriş ekranına yönlendirilir.
        raise AppException(409, "EMAIL_ALREADY_EXISTS", "errors.email_taken", field="email")

    user = User(
        email=email,
        password_hash=hash_password(payload.password),  # NFR-5.3.1: Argon2id
        role=Role.KULLANICI,
    )
    db.add(user)
    await db.flush()
    # FR-4.1.3 / LR-6.2.2: aydınlatma onayı sürümüyle kaydedilir.
    db.add(
        Consent(
            user_id=user.id,
            consent_type=ConsentType.AYDINLATMA,
            text_version=payload.aydinlatma_metin_surumu,
        )
    )
    response = await _issue_tokens(db, user)
    try:
        await db.commit()
    except IntegrityError:
        # FR-4.1.2: eşzamanlı kayıtta unique kısıtı — yine 409.
        await db.rollback()
        raise AppException(409, "EMAIL_ALREADY_EXISTS", "errors.email_taken", field="email")
    log_register(user.id)
    return response


# --- FR-4.1.4, NFR-5.3.3, A4 ---
@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """E-posta ve parola doğruysa jeton çifti verir (FR-4.1.4).

    A4: art arda 5 yanlış parola → 15 dk kilit, yanıtta kalan süre saniye
    (NFR-5.3.3). Kayıtlı olmayan e-posta ile yanlış parola aynı yanıtı alır.
    """
    now = _utcnow()
    email = normalize_email(payload.email)
    user = await _load_user_by_email(db, email)
    if user is None:
        # Zamanlama sızıntısını azalt: kullanıcı yoksa da özet doğrulaması yapılır.
        verify_dummy_password(payload.password)
        log_login_failure(None, "unknown_email")
        raise AppException(401, "INVALID_CREDENTIALS", "errors.invalid_credentials")

    locked_until = _as_utc(user.locked_until)
    if locked_until is not None and locked_until > now:
        remaining = ceil((locked_until - now).total_seconds())
        log_login_failure(user.id, "account_locked")
        raise AppException(
            423,
            "ACCOUNT_LOCKED",
            "errors.account_locked",
            headers={"Retry-After": str(remaining)},
            message_kwargs={"seconds": remaining},
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_count += 1
        if user.failed_login_count >= LOCK_THRESHOLD:
            # NFR-5.3.3 / A4: 5. denemede hesap 15 dakika kilitlenir ve kalan
            # süre saniye cinsinden yanıtla bildirilir.
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_login_count = 0
            await db.commit()
            log_account_locked(user.id, LOCK_MINUTES)
            log_login_failure(user.id, "account_locked")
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
        raise AppException(401, "INVALID_CREDENTIALS", "errors.invalid_credentials")

    user.failed_login_count = 0
    user.locked_until = None
    response = await _issue_tokens(db, user)
    await db.commit()
    log_login_success(user.id)
    return response


# --- FR-4.13.4, NFR-5.3.2: yenileme (rotasyon) ---
@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    payload: RefreshRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Yenileme jetonunu rotasyonla yeniler; eski jeton geçersiz kalır."""
    now = _utcnow()
    token_hash = hash_token(payload.refresh_token)
    result = await db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    )
    row = result.scalar_one_or_none()
    if (
        row is None
        or row.revoked_at is not None
        or (_as_utc(row.expires_at) or now) < now
    ):
        raise AppException(401, "INVALID_REFRESH_TOKEN", "errors.invalid_refresh_token")

    user_result = await db.execute(select(User).where(User.id == row.user_id))
    user = user_result.scalar_one_or_none()
    if user is None:
        raise AppException(401, "INVALID_REFRESH_TOKEN", "errors.invalid_refresh_token")

    # Rotasyon: eski jeton iptal edilir, yeni çift verilir (NFR-5.3.2).
    row.revoked_at = now
    response = await _issue_tokens(db, user)
    await db.commit()
    return response


# --- FR-4.1.5: çıkış — iki jeton da geçersiz ---
@router.post("/logout")
async def logout(
    request: Request,
    payload: LogoutRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Çıkış: erişim jetonunun jti'si kara listeye, yenileme jetonu iptale girer.

    FR-4.13.2: geçersiz erişim jetonuyla çıkış denemesi 401 alır.
    """
    now = _utcnow()
    token_hash = hash_token(payload.refresh_token)
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.user_id == current_user.id,
        )
    )
    row = result.scalar_one_or_none()
    if row is not None and row.revoked_at is None:
        row.revoked_at = now

    # get_current_user geçerli jetonu çözdüğünde jti/exp'i request.state'e koyar.
    jti = getattr(request.state, "token_jti", None)
    token_exp = _as_utc(getattr(request.state, "token_exp", None))
    if jti and token_exp:
        db.add(TokenBlacklist(jti=jti, user_id=current_user.id, expires_at=token_exp))

    await db.commit()
    log_logout(current_user.id)
    return {"message": t("auth.logout_success")}


# --- FR-4.1.6, A5: parola sıfırlama isteği ---
@router.post("/password-reset/request")
async def password_reset_request(
    payload: PasswordResetRequest,
    background_tasks: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
    sender: Annotated[EmailSender, Depends(get_email_sender)],
) -> dict[str, Any]:
    """A5: adres kayıtlı olsun olmasın aynı mesaj; kayıtlıysa bağlantı gönderilir.

    CI-3.4.13: e-postada yalnızca sıfırlama bağlantısı vardır, sağlık verisi yok.
    """
    email = normalize_email(payload.email)
    user = await _load_user_by_email(db, email)
    if user is not None:
        plain = token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(plain),
                expires_at=_utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES),
            )
        )
        await db.commit()
        # FR-4.1.6: 30 dk geçerli, tek kullanımlık bağlantı.
        background_tasks.add_task(deliver_reset, sender, email, build_reset_url(plain))
    log_password_reset_request(user.id if user else None)
    return {"message": t("auth.password_reset_sent")}


# --- FR-4.1.6, NFR-5.3.2 / SPEC karar 12: onay = parola değişimi ---
@router.post("/password-reset/confirm")
async def password_reset_confirm(
    payload: PasswordResetConfirmRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Sıfırlama jetonunu tüketir, parolayı değiştirir, tüm jetonları iptal eder."""
    now = _utcnow()
    token_hash = hash_token(payload.token)
    result = await db.execute(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )
    row = result.scalar_one_or_none()
    if (
        row is None
        or row.used_at is not None
        or (_as_utc(row.expires_at) or now) < now
    ):
        raise AppException(400, "INVALID_RESET_TOKEN", "errors.invalid_reset_token")

    user_result = await db.execute(select(User).where(User.id == row.user_id))
    user = user_result.scalar_one_or_none()
    if user is None:
        raise AppException(400, "INVALID_RESET_TOKEN", "errors.invalid_reset_token")

    user.password_hash = hash_password(payload.new_password)  # NFR-5.3.1
    # NFR-5.3.2: tüm erişim jetonları geçersiz (gen artışı) ...
    user.token_generation += 1
    user.failed_login_count = 0
    user.locked_until = None
    # ... ve tüm yenileme jetonları iptal.
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    row.used_at = now  # FR-4.1.6: tek kullanımlık.
    await db.commit()
    log_password_reset_completed(user.id)
    return {"message": t("auth.password_changed")}
