# backend/app/core/security_log.py — NFR-5.3.15
"""Güvenlik günlüğü: giriş, başarısız giriş, kilit, çıkış, parola sıfırlama olayları.

NFR-5.3.15: günlüklere sağlık verisi (alerji, kronik hastalık, ilaç) yazılmaz;
bu modül yalnızca olay türü, kullanıcı kimliği ve zaman bilgisi yazar.
SECURITY_LOG_FILE tanımlıysa olaylar ayrıca gece döndürülen dosyaya yazılır; pilot
bitiminden sonraki 30 gün içinde scripts/pilot_cleanup.py bu dosyaları siler.
"""
import json
import logging
from datetime import UTC, datetime
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path
from typing import Any

security_logger = logging.getLogger("security")
security_logger.setLevel(logging.INFO)


def configure_security_log_file(path: str, retention_days: int = 90) -> None:
    """Güvenlik olaylarını günlük döndürülen dosyaya da yazar (bir kez eklenir)."""
    target = Path(path).resolve()
    for handler in security_logger.handlers:
        if isinstance(handler, TimedRotatingFileHandler) and Path(handler.baseFilename) == target:
            return
    target.parent.mkdir(parents=True, exist_ok=True)
    handler = TimedRotatingFileHandler(
        target, when="midnight", backupCount=retention_days, encoding="utf-8", utc=True
    )
    handler.setFormatter(logging.Formatter("%(message)s"))
    security_logger.addHandler(handler)


def log_security_event(event: str, user_id: int | None = None, **details: Any) -> None:
    """Sağlık verisi içermeyen yapılandırılmış güvenlik olayı yazar.

    Parola, jeton gibi sırlar da yazılmaz; `details` yalnızca sayısal/kısa
    teknik bilgi taşır (örn. reason="wrong_password").
    """
    record = {
        "ts": datetime.now(UTC).isoformat(),
        "event": event,
        "user_id": user_id,
        **details,
    }
    security_logger.info(json.dumps(record, ensure_ascii=False))


def log_login_success(user_id: int) -> None:
    log_security_event("LOGIN_SUCCESS", user_id)


def log_login_failure(user_id: int | None, reason: str) -> None:
    log_security_event("LOGIN_FAILURE", user_id, reason=reason)


def log_account_locked(user_id: int, minutes: int) -> None:
    log_security_event("ACCOUNT_LOCKED", user_id, minutes=minutes)


def log_logout(user_id: int) -> None:
    log_security_event("LOGOUT", user_id)


def log_register(user_id: int) -> None:
    log_security_event("REGISTER", user_id)


def log_password_reset_request(user_id: int | None) -> None:
    log_security_event("PASSWORD_RESET_REQUESTED", user_id)


def log_password_reset_completed(user_id: int) -> None:
    log_security_event("PASSWORD_RESET_COMPLETED", user_id)


def log_health_consent_given(user_id: int, text_version: str) -> None:
    """NFR-5.3.15: sağlık verisi içermez; yalnızca rıza olayı ve sürümü yazılır."""
    log_security_event("HEALTH_CONSENT_GIVEN", user_id, text_version=text_version)


def log_health_consent_withdrawn(user_id: int, deleted_records: int) -> None:
    """NFR-5.3.15: sağlık verisi içermez; yalnızca silinen kayıt sayısı yazılır."""
    log_security_event("HEALTH_CONSENT_WITHDRAWN", user_id, deleted_records=deleted_records)


def log_data_exported(user_id: int, file_format: str) -> None:
    """NFR-5.3.15 (Faz 5): indirme olayı; yalnızca biçim yazılır, veri yazılmaz."""
    log_security_event("DATA_EXPORTED", user_id, file_format=file_format)


def log_health_data_deleted(user_id: int, deleted_records: int) -> None:
    """NFR-5.3.15 (Faz 5): sağlık verisi silme olayı; içerik yazılmaz."""
    log_security_event("HEALTH_DATA_DELETED", user_id, deleted_records=deleted_records)


def log_account_closed(user_id: int) -> None:
    """NFR-5.3.15 (Faz 5): hesap kapatma olayı."""
    log_security_event("ACCOUNT_CLOSED", user_id)
