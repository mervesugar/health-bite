# backend/app/models/token.py — FR-4.1.6, NFR-5.3.2
"""Jeton tabloları.

NFR-5.3.2: erişim jetonu JWT (15 dk, jti ile iptal listesi — TokenBlacklist),
yenileme jetonu 7 gün geçerli, hash'li ve iptal edilebilir (RefreshToken).
FR-4.1.6: parola sıfırlama bağlantısı 30 dk geçerli, tek kullanımlık, hash'li
(PasswordResetToken). Jetonun kendisi asla saklanmaz; yalnızca SHA-256 özeti.
"""
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Yenileme jetonunun SHA-256 özeti (hex). Düz jeton DB'ye yazılmaz.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    # NFR-5.3.2: 7 gün geçerli.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # Rotasyonda (/auth/refresh) ve çıkışta doldurulur; NULL = geçerli.
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Sıfırlama jetonunun SHA-256 özeti (hex); düz jeton yalnızca e-postadaki bağlantıda.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    # FR-4.1.6: 30 dakika geçerli.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # Tek kullanımlık: kullanıldığında doldurulur; NULL = kullanılmadı.
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class TokenBlacklist(Base):
    """Erişim jetonu (JWT) jti iptal listesi (NFR-5.3.2).

    Çıkışta jetonun jti'si kara listeye girer; erişim jetonu zaten kısa ömürlü
    (15 dk) olduğu için kayıtlar exp anında anlamını yitirir.
    """

    __tablename__ = "token_blacklist"

    jti: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Kara liste kaydının kendisi erişim jetonunun exp'siyle birlikte düşer.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
