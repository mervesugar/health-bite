# backend/app/core/errors.py — CI-3.4.6, FR-4.13.1, FR-4.13.8, FR-4.13.11
"""Ortak hata biçimi: her hata yanıtı {"code", "message", "field"} gövdesiyle döner.

CI-3.4.6: 400/422 geçersiz girdi, 401 kimlik doğrulanmadı, 403 yetki yok, 404 kayıt
bulunamadı, 409 çakışma, 413 dosya büyük, 429 istek sınırı, 500/503 sunucu hatası.
FR-4.13.11: 5xx'te kullanıcıya yığın izi/DB hatası gösterilmez; hata zaman damgalı
günlüğe yazılır. Mesajlar app/i18n/tr.json'dan okunur (LOC-6.3.2).
"""
import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.i18n import t

logger = logging.getLogger(__name__)

# HTTP durum kodu → hata kodu + i18n anahtarı (CI-3.4.6)
_STATUS_MAP: dict[int, tuple[str, str]] = {
    400: ("VALIDATION_ERROR", "errors.validation"),
    401: ("UNAUTHORIZED", "errors.unauthorized"),
    403: ("FORBIDDEN", "errors.forbidden"),
    404: ("NOT_FOUND", "errors.not_found"),
    405: ("METHOD_NOT_ALLOWED", "errors.method_not_allowed"),
    409: ("CONFLICT", "errors.conflict"),
    413: ("PAYLOAD_TOO_LARGE", "errors.payload_too_large"),
    422: ("VALIDATION_ERROR", "errors.validation"),
    429: ("RATE_LIMITED", "errors.rate_limited"),
    500: ("INTERNAL_ERROR", "errors.server_error"),
    503: ("SERVICE_UNAVAILABLE", "errors.service_unavailable"),
}


def error_body(code: str, message: str, field: str | None = None) -> dict[str, Any]:
    """CI-3.4.6 ortak hata gövdesi."""
    return {"code": code, "message": message, "field": field}


class AppException(Exception):
    """Uygulama genelinde raisable hata; ortak biçimde yanıtlanır.

    `message_key` app/i18n/tr.json anahtarıdır (LOC-6.3.2); `headers` ile ek başlık
    (örn. 429'da Retry-After, FR-4.13.8) taşınabilir.
    """

    def __init__(
        self,
        status_code: int,
        code: str,
        message_key: str,
        field: str | None = None,
        headers: dict[str, str] | None = None,
        message_kwargs: dict[str, Any] | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(code)
        self.status_code = status_code
        self.code = code
        self.message_key = message_key
        self.field = field
        self.headers = headers
        # i18n mesajındaki yer tutucular (örn. kalan kilit saniyesi, NFR-5.3.3).
        self.message_kwargs = message_kwargs or {}
        # Ortak gövdeye eklenen ek alanlar (örn. FR-4.11.3 çakışmada mevcut ürün).
        self.extra = extra or {}


def _as_json(status_code: int, code: str, message_key: str, field: str | None = None,
             headers: dict[str, str] | None = None,
             message_kwargs: dict[str, Any] | None = None,
             extra: dict[str, Any] | None = None) -> JSONResponse:
    # CI-3.4.2: gövdeler UTF-8 JSON.
    return JSONResponse(
        status_code=status_code,
        content={
            **error_body(code, t(message_key, **(message_kwargs or {})), field),
            **(extra or {}),
        },
        headers=headers or {},
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
        return _as_json(
            exc.status_code, exc.code, exc.message_key, exc.field, exc.headers,
            exc.message_kwargs, jsonable_encoder(exc.extra),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code, message_key = _STATUS_MAP.get(
            exc.status_code, ("INTERNAL_ERROR", "errors.server_error")
        )
        # Detay olarak taşınan metin kullanıcıya sızmaz (FR-4.13.11 ruhu); yalnızca kod biçimlenir.
        return _as_json(exc.status_code, code, message_key)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # FR-4.13.1: kayıt yapılmaz, hatalı alan işaretlenir; mesaj tr.json'dan gelir.
        # Şema doğrulayıcıları ValueError("<kod>") ile alan özel mesaj bildirebilir
        # (örn. parola kuralı — NFR-5.3.1, aydınlatma onayı — FR-4.1.3).
        custom_keys = {
            "password_policy": "errors.password_policy",
            "consent_required": "errors.consent_required",
            "invalid_email": "errors.validation",
            "subject_required": "errors.subject_required",
            "invalid_barcode": "errors.invalid_barcode",
            "invalid_allergen": "errors.invalid_allergen",
        }
        message_key = "errors.validation"
        field: str | None = None
        for error in exc.errors():
            loc = error.get("loc") or ()
            parts = [str(p) for p in loc if p not in ("body", "query", "path")]
            if parts and field is None:
                field = ".".join(parts)
            msg = str(error.get("msg", ""))
            if msg.startswith("Value error, "):
                code = msg.removeprefix("Value error, ").strip()
                if code in custom_keys:
                    message_key = custom_keys[code]
                    field = ".".join(parts) if parts else field
                    break
        return _as_json(422, "VALIDATION_ERROR", message_key, field)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        # FR-4.13.11: yığın izi yalnızca günlüğe (zaman damgalı), yanıtta genel mesaj.
        logger.exception(
            "Beklenmeyen hata: %s %s (hata: %s)",
            request.method,
            request.url.path,
            type(exc).__name__,
        )
        return _as_json(500, "INTERNAL_ERROR", "errors.server_error")
