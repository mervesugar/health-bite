# backend/app/models/user.py — FR-4.1.1, FR-4.1.2, NFR-5.3.3, NFR-5.3.5
"""Kullanıcı tablosu.

FR-4.1.1: e-posta + parolayla hesap. FR-4.1.2: e-posta UNIQUE — ikinci hesap
reddedilir. NFR-5.3.3: 5 başarısız girişte 15 dk kilit (failed_login_count +
locked_until). NFR-5.3.5: roller yalnızca KULLANICI ve SISTEM_YONETICISI.
DB-6.1.9: zaman damgaları UTC (timestamptz).
"""
from datetime import datetime

from sqlalchemy import DateTime, Enum, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base


class Role:
    """NFR-5.3.5: sistemde yalnızca bu iki rol vardır."""

    KULLANICI = "KULLANICI"
    SISTEM_YONETICISI = "SISTEM_YONETICISI"

    ALL = (KULLANICI, SISTEM_YONETICISI)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # FR-4.1.2: kayıtlı e-postayla ikinci hesap veritabanı düzeyinde de reddedilir.
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    # NFR-5.3.1: Argon2id özeti; düz metin parola asla saklanmaz.
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        Enum(*Role.ALL, name="user_role", native_enum=False, length=32),
        default=Role.KULLANICI,
        nullable=False,
    )
    # NFR-5.3.3: art arda 5 başarısız girişte locked_until = now + 15 dk.
    failed_login_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # NFR-5.3.2 / SPEC karar 12: parola değişiminde bu değer artırılır; eski
    # erişim jetonlarının gen claim'i eşleşmez ve tüm jetonlar geçersiz olur.
    token_generation: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # DB-6.1.9: UTC saklanır.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
