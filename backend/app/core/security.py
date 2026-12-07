# backend/app/core/security.py — NFR-5.3.1, NFR-5.3.2, FR-4.13.2, FR-4.13.3, CI-3.4.7
"""Parola özetleme, JWT üretimi/dojoğrulaması ve kimlik doğrulama bağımlılıkları.

NFR-5.3.1: parola en az 8 karakter, en az bir harf ve bir rakam; Argon2id ile
özetlenir. NFR-5.3.2: erişim jetonu (JWT) 15 dk, yenileme jetonu 7 gün; jti
iptal listesi ve parola değişiminde token_generation artışı ile tüm jetonlar
geçersiz kılınır. FR-4.13.2: geçersiz jeton → 401. FR-4.13.3 / NFR-5.3.5:
rol denetimi require_role ile. CI-3.4.7: jeton yalnızca Authorization: Bearer
başlığında okunur.
"""
import hashlib
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import jwt as pyjwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppException
from app.db.session import get_db
from app.models.token import TokenBlacklist
from app.models.user import User

# Argon2id (NFR-5.3.1). Varsayılan parametreler OWASP önerileriyle uyumludur.
password_hasher = PasswordHasher()

_bearer_scheme = HTTPBearer(auto_error=False, description="Authorization: Bearer <jwt>")

# Zaman aşımı sabitleri — test edilebilirlik için modül düzeyinde.
ACCESS_TOKEN_LIFETIME = timedelta(minutes=15)  # NFR-5.3.2
REFRESH_TOKEN_LIFETIME = timedelta(days=7)  # NFR-5.3.2


def validate_password_policy(password: str) -> bool:
    """NFR-5.3.1: ≥8 karakter, en az bir harf ve bir rakam."""
    return (
        len(password) >= 8
        and any(ch.isalpha() for ch in password)
        and any(ch.isdigit() for ch in password)
    )


def hash_password(password: str) -> str:
    """Argon2id özeti üretir (NFR-5.3.1)."""
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Parolayı Argon2id özetiyle karşılaştırır."""
    try:
        return password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        # Bozuk/else özet biçimi: doğrulama başarısız sayılır.
        return False


# Kayıtlı olmayan e-posta için zamanlama sızıntısını azaltan sahte özet.
_DUMMY_HASH = password_hasher.hash("zamanlama-dengesi-000")


def verify_dummy_password(password: str) -> None:
    """Kullanıcı bulunamadığında da aynı miktarda özet doğrulaması yapar."""
    try:
        password_hasher.verify(_DUMMY_HASH, password)
    except Exception:
        pass


def _utcnow() -> datetime:
    return datetime.now(UTC)


def create_access_token(user: User) -> tuple[str, str, datetime]:
    """Erişim jetonu üretir. Döner: (jwt, jti, exp).

    NFR-5.3.2: 15 dakika geçerli; içinde sub, role, jti ve token_generation
    (gen) talepleri taşır.
    """
    settings = get_settings()
    now = _utcnow()
    exp = now + ACCESS_TOKEN_LIFETIME
    jti = uuid.uuid4().hex
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "jti": jti,
        "gen": user.token_generation,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "type": "access",
    }
    token = pyjwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")
    return token, jti, exp


def generate_refresh_token() -> tuple[str, str, datetime]:
    """Yenileme jetonu üretir. Döner: (düz jeton, sha256 özeti, exp).

    NFR-5.3.2: 7 gün geçerli. Düz jeton yalnızca istemciye verilir; DB'ye
    özeti yazılır.
    """
    token = uuid.uuid4().hex + uuid.uuid4().hex  # 256 bit öz varlık
    return token, hash_token(token), _utcnow() + REFRESH_TOKEN_LIFETIME


def hash_token(token: str) -> str:
    """Jetonun SHA-256 özeti (hex) — DB'ye yazılan tek şey budur."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def _load_user_by_id(db: AsyncSession, user_id: int) -> User | None:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """Geçerli erişim jetonunu taşıyan isteğin kullanıcısını döner.

    FR-4.13.2: jeton yoksa/geçersizse/süresi doldysa 401. CI-3.4.7: jeton
    yalnızca Authorization: Bearer başlığından okunur. Çözülen jetonun jti ve
    exp değerleri request.state'e yazılır; çıkış ucı (FR-4.1.5) jti'yi kara
    listeye almak için kullanır.
    """
    if credentials is None or not credentials.credentials:
        raise AppException(401, "UNAUTHORIZED", "errors.unauthorized")
    user, jti, exp = await _resolve_access_token(db, credentials.credentials)
    if user is None:
        raise AppException(401, "UNAUTHORIZED", "errors.unauthorized")
    request.state.token_jti = jti
    request.state.token_exp = exp
    return user


async def _resolve_access_token(
    db: AsyncSession, token: str
) -> tuple[User | None, str | None, datetime | None]:
    """JWT'yi doğrular; (kullanıcı, jti, exp) döner. Kara liste ve gen denetler."""
    settings = get_settings()
    try:
        payload: dict[str, Any] = pyjwt.decode(
            token, settings.SECRET_KEY, algorithms=["HS256"]
        )
    except pyjwt.PyJWTError:
        return None, None, None
    if payload.get("type") != "access":
        return None, None, None
    jti = payload.get("jti")
    if not jti:
        return None, None, None
    exp_ts = payload.get("exp")
    exp = datetime.fromtimestamp(exp_ts, tz=UTC) if exp_ts else None
    # NFR-5.3.2: çıkışta kara listeye alınan jti reddedilir.
    blacklisted = await db.execute(select(TokenBlacklist).where(TokenBlacklist.jti == jti))
    if blacklisted.scalar_one_or_none() is not None:
        return None, None, None
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        return None, None, None
    user = await _load_user_by_id(db, user_id)
    if user is None:
        return None, None, None
    # NFR-5.3.2 / SPEC karar 12: parola değişiminde tüm eski erişim jetonları geçersiz.
    if payload.get("gen", 0) != user.token_generation:
        return None, None, None
    return user, jti, exp


def require_role(*roles: str):
    """FR-4.13.3 / NFR-5.3.5: istenen rollere sahip olmayan kullanıcıya 403 verir.

    Yanıt kaynağın içeriği hakkında bilgi vermez (FR-4.13.11 ruhu).
    """

    async def _checker(
        current_user: Annotated[User, Depends(get_current_user)],
    ) -> User:
        if current_user.role not in roles:
            raise AppException(403, "FORBIDDEN", "errors.forbidden")
        return current_user

    return _checker


def password_policy_error() -> AppException:
    """A2 akışı: parola kuralı — alan altında mesaj (FR-4.13.1, NFR-5.3.1)."""
    return AppException(422, "PASSWORD_POLICY", "errors.password_policy", field="password")


def normalize_email(email: str) -> str:
    """E-posta adresini küçük harfe çevirip kenar boşluklarını kırpar."""
    return email.strip().lower()


def is_valid_email(email: str) -> bool:
    """Basit e-posta biçim denetimi (tam RFC değil; kayıt formu için yeterli)."""
    return bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email))
