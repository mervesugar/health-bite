# backend/app/core/config.py — NFR-5.3.9, LR-6.2.4
"""Uygulama yapılandırması. Tüm sırlar ortam değişkeninden (.env) okunur, koda gömülmez."""
from functools import lru_cache

from pydantic import ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MB = 1024 * 1024


class Settings(BaseSettings):
    """NFR-5.3.9: API ve şifreleme anahtarları yalnızca .env / GitHub Secrets'ta."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Genel
    PRESENTATION_MODE: bool = False
    SUNUM_GROQ_API_KEY: str = ""
    APP_NAME: str = "Health Bite"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "local"  # local | production
    # NFR-5.3.7 / CI-3.4.1: üretimde true; X-Forwarded-Proto https olmayan istek reddedilir.
    REQUIRE_HTTPS: bool = False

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
        "/api/v1/products/label-ocr",
        "/api/v1/meals/analyze",
    ]

    # Dış servis anahtarları yanıtta asla istemciye gitmez (SI-3.3.3).

    # Open Food Facts — SI-3.3.4/3.3.5, CI-3.4.11: 5 sn zaman aşımı, 30 gün önbellek.
    OFF_BASE_URL: str = "https://world.openfoodfacts.org"
    OFF_TIMEOUT_SECONDS: float = 5.0
    OFF_CACHE_DAYS: int = 30

    # Fiş OCR (FR-4.3.x, TBD-6.4.2): birincil motor vision|tesseract; Vision 15 sn sonra
    # Tesseract'a düşülür (CI-3.4.11). Anahtar yalnızca ortamdan okunur.
    OCR_PRIMARY: str = "vision"
    GOOGLE_VISION_API_KEY: str = ""
    GOOGLE_VISION_URL: str = "https://vision.googleapis.com/v1/images:annotate"
    VISION_TIMEOUT_SECONDS: float = 15.0
    # NFR-5.3.13: geçici fiş görselleri en geç 5 dk içinde silinir.
    RECEIPT_TMP_DIR: str = ""
    RECEIPT_TMP_MAX_AGE_SECONDS: int = 300

    # LLM (NFR-5.4.12, TBD-6.4.5): sağlayıcı ortamdan seçilir; anahtar yoksa LLM özellikleri
    # "şu an kullanılamıyor" yanıtı verir, diğer özellikler etkilenmez.
    LLM_PROVIDER: str = "openai"
    LLM_MODEL: str = "gpt-4o-mini"
    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_API_KEY: str = ""
    LLM_TIMEOUT_SECONDS: float = 30.0
    # Fizibilite R7: kullanıcı başına günlük çağrı sınırı ve aynı girdiye önbellek.
    LLM_DAILY_LIMIT_PER_USER: int = 60
    LLM_CACHE_TTL_SECONDS: int = 86400

    @field_validator("DATABASE_URL", "DATABASE_MIGRATION_URL", mode="before")
    @classmethod
    def _driver_scheme(cls, value: object, info: ValidationInfo) -> object:
        """Barındırma sağlayıcısının verdiği postgres:// adresine sürücü öneki eklenir
        (uygulama asyncpg, migration psycopg2 kullanır)."""
        if not isinstance(value, str):
            return value
        driver = "asyncpg" if info.field_name == "DATABASE_URL" else "psycopg2"
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return f"postgresql+{driver}://" + value[len(prefix):]
        return value

    @field_validator("LLM_MODEL", "LLM_BASE_URL", "OCR_PRIMARY", "GOOGLE_VISION_URL", mode="before")
    @classmethod
    def _blank_is_default(cls, value: object, info: ValidationInfo) -> object:
        """.env içinde boş bırakılan (ör. LLM_MODEL=) değer varsayılanı ezmesin."""
        if isinstance(value, str) and not value.strip():
            return cls.model_fields[info.field_name].default
        return value

    # FR-4.10.6 / LR-6.2.8: Bakanlık duyuru sayfası (TBD-6.4.7: elle CSV aktarımı)
    ANNOUNCEMENTS_SOURCE_URL: str = (
        "https://guvenilirgida.tarimorman.gov.tr/GuvenilirGida/gkd/TaklitVeyaTagsis"
    )
    # Yerel/sunum: hiç aktarım yoksa örnek (demo) duyurular yüklenir; üretimde hiç çalışmaz.
    SEED_DEMO_ANNOUNCEMENTS: bool = True

    # CORS: yalnızca yönetici paneli alan adı (Faz 8'de doldurulur).
    CORS_ALLOW_ORIGINS: list[str] = []

    # E-posta (TBD-6.4.9, CI-3.4.13): SMTP_HOST ve STARTTLS zorunlu.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "Health Bite <no-reply@healthbite.local>"
    SMTP_USE_TLS: bool = True

    # NFR-5.3.15: güvenlik günlüğü dosyası (boşsa yalnızca standart çıktı).
    SECURITY_LOG_FILE: str = ""

    # Parola sıfırlama bağlantısının temeli (FR-4.1.6).
    FRONTEND_BASE_URL: str = "http://localhost:8081"


@lru_cache
def get_settings() -> Settings:
    return Settings()
