# backend/app/schemas/auth.py — FR-4.1.1–4.1.6, NFR-5.3.1, FR-4.13.1
"""Auth uçlarının istek/yanıt şemaları.

NFR-5.3.1: parola ≥8 karakter, en az bir harf ve bir rakam. FR-4.1.3 /
LR-6.2.2: kayıt, aydınlatma onayı ve metin sürümü olmadan reddedilir (422).
E-posta biçimi app.core.security.is_valid_email ile denetlenir.
"""
from pydantic import BaseModel, Field, field_validator

from app.core.security import is_valid_email, validate_password_policy


def _password_validator(value: str) -> str:
    # A2 akışı: kurala uymayan parola 422 ile reddedilir (FR-4.13.1 alan işaretleme
    # errors.py'deki validation handler üzerinden "password" alanına işaretlenir).
    if not validate_password_policy(value):
        raise ValueError("password_policy")
    return value


def _email_validator(value: str) -> str:
    if not is_valid_email(value):
        raise ValueError("invalid_email")
    return value


class RegisterRequest(BaseModel):
    """FR-4.1.1 + FR-4.1.3: e-posta, parola, aydınlatma onayı ve metin sürümü."""

    email: str
    password: str
    # FR-4.1.3 / LR-6.2.2: Aydınlatma Metni okundu onayı zorunlu (true olmalı).
    aydinlatma_onay: bool
    aydinlatma_metin_surumu: str = Field(min_length=1, max_length=32)

    @field_validator("password")
    @classmethod
    def _check_password(cls, value: str) -> str:
        return _password_validator(value)

    @field_validator("email")
    @classmethod
    def _check_email(cls, value: str) -> str:
        return _email_validator(value)

    @field_validator("aydinlatma_onay")
    @classmethod
    def _check_consent(cls, value: bool) -> bool:
        # FR-4.1.3: onay yoksa hesap oluşturulmaz (yol haritası: true zorunlu).
        if not value:
            raise ValueError("consent_required")
        return value


class LoginRequest(BaseModel):
    """FR-4.1.4: e-posta ve parola ile oturum açma."""

    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _check_email(cls, value: str) -> str:
        return _email_validator(value)


class RefreshRequest(BaseModel):
    """FR-4.13.4 / NFR-5.3.2: yenileme jetonuyla yeni erişim jetonu."""

    refresh_token: str


class LogoutRequest(BaseModel):
    """FR-4.1.5: çıkışta geçersiz kılınacak yenileme jetonu."""

    refresh_token: str


class PasswordResetRequest(BaseModel):
    """FR-4.1.6 / A5: e-posta adresi."""

    email: str

    @field_validator("email")
    @classmethod
    def _check_email(cls, value: str) -> str:
        return _email_validator(value)


class PasswordResetConfirmRequest(BaseModel):
    """FR-4.1.6: sıfırlama jetonu ve yeni parola (parola değişimi, NFR-5.3.2)."""

    token: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _check_password(cls, value: str) -> str:
        return _password_validator(value)


class UserOut(BaseModel):
    """Yanıttaki kullanıcı özeti; parola özeti asla döndürülmez."""

    id: int
    email: str
    role: str


class TokenResponse(BaseModel):
    """FR-4.1.4: erişim + yenileme jetonu çifti ve süreleri (saniye)."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int  # erişim jetonu ömrü (saniye)
    refresh_token: str
    refresh_expires_in: int  # yenileme jetonu ömrü (saniye)
    user: UserOut
