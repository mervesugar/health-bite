# backend/app/core/config.py — NFR-5.3.9, LR-6.2.4
"""Uygulama yapılandırması. Tüm sırlar ortam değişkeninden (.env) okunur, koda gömülmez."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

MB = 1024 * 1024


class Settings(BaseSettings):
    """NFR-5.3.9: API ve şifreleme anahtarları yalnızca .env / GitHub Secrets'ta."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Genel
    APP_NAME: str = "Health Bite"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "local"  # local | production

    # Veritabanı — SI-3.3.8 / DB-6.1.10: uygulama DML rolüyle, migration DDL rolüyle bağlanır.
    # DB-6.1.9: zaman damgaları UTC saklanır (timestamaptz), istemcide Europe/Istanbul gösterilir.
    DATABASE_URL: str = "postgresql+asyncpg://healthbite_app:app_pass@localhost:5432/healthbite"
    DATABASE_MIGRATION_URL: str = (
        "postgresql+psycopg2://healthbite_migrator:migrator_pass@localhost:5432/healthbite"
    )

    # Güvenlik (Faz 2+ bu değerleri kullanır)
    SECRET_KEY: str = "dev-only-secret-key-change-me-32-bytes-min!"
    HEALTH_DATA_KEY: str = ""  # base64, 32 bayt (NFR-5.3.8, Faz 4)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # İstek sınırları — NFR-5.3.10: kullanıcı başına 60/dk, OCR ve LLM uçları 10/dk.
    RATE_LIMIT_PER_MINUTE: int = 60
    RATE_LIMIT_OCR_LLM_PER_MINUTE: int = 10

    # Gövde sınırları — CI-3.4.5: görüntü uçları 10 MB, diğerleri 1 MB → 413.
    MAX_BODY_BYTES: int = 1 * MB
    MAX_IMAGE_BODY_BYTES: int = 10 * MB
    # Görüntü beklenen uç önekleri (multipart görüntü yüklemeleri).
    IMAGE_BODY_PATH_PREFIXES: list[str] = [
        "/api/v1/receipts",
        "/api/v1/products/decode",
        "/api/v1/meals/analyze",
    ]

    # Dış servisler (TBD-6.4.5 / NFR-5.4.12) — anahtarlar yanıtta asla istemciye gitmez (SI-3.3.3).
    LLM_PROVIDER: str = "openai"
    LLM_MODEL: str = ""
    LLM_BASE_URL: str = ""
    LLM_API_KEY: str = ""
    GOOGLE_VISION_API_KEY: str = ""

    # CORS: yalnızca yönetici paneli alan adı (Faz 8'de doldurulur).
    CORS_ALLOW_ORIGINS: list[str] = []

    # E-posta (TBD-6.4.9, CI-3.4.13): SMTP_HOST boşsa konsola yazan sahte gönderici.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "Health Bite <no-reply@healthbite.local>"
    SMTP_USE_TLS: bool = True

    # Parola sıfırlama bağlantısının temeli (FR-4.1.6).
    FRONTEND_BASE_URL: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
