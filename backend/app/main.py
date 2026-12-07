# backend/app/main.py — SI-3.3.2, CI-3.4.2, CI-3.4.5, CI-3.4.6, NFR-5.3.10, NFR-5.4.11
"""FastAPI uygulaması fabrikası.

SI-3.3.2: tüm uç noktalar /api/v1 önekiyle sunulur ve FastAPI'nin otomatik ürettiği
OpenAPI (Swagger) belgesinde yer alır (NFR-5.4.11, /docs). CI-3.4.2: gövdeler UTF-8
JSON. Ara katmanlar: gövde boyutu sınırı (CI-3.4.5) ve varsayılan istek sınırı
(NFR-5.3.10, 60/dk). Hata biçimi CI-3.4.6'daki ortak JSON gövdesidir.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.api.v1 import api_v1_router
from app.core.body_limit import BodySizeLimitMiddleware
from app.core.config import get_settings
from app.core.errors import error_body, register_exception_handlers
from app.core.i18n import t
from app.core.rate_limit import client_key, state


class DefaultRateLimitMiddleware(BaseHTTPMiddleware):
    """NFR-5.3.10: kullanıcı/IP başına dakikada 60 istek → 429 + Retry-After.

    Not: özel exception handler'lar ara katmanları sarmadığı için 429 yanıtı
    burada doğrudan ortak hata gövdesiyle (CI-3.4.6) üretilir.
    """

    async def dispatch(self, request: Request, call_next):
        allowed, retry_after = state.default_limiter.allow(client_key(request))
        if not allowed:
            # FR-4.13.8: yeniden deneme süresi saniye cinsinden Retry-After başlığında.
            return JSONResponse(
                status_code=429,
                content=error_body("RATE_LIMITED", t("errors.rate_limited")),
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)


def create_app() -> FastAPI:
    settings = get_settings()
    # NFR-5.4.11: /docs Swagger UI açık; OpenAPI belgesi tüm uçları listeler.
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    # CORS yalnızca panel alan adıyla (Faz 8'de doldurulur).
    if settings.CORS_ALLOW_ORIGINS:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.CORS_ALLOW_ORIGINS,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    app.add_middleware(DefaultRateLimitMiddleware)
    # CI-3.4.5: görüntü uçları 10 MB, diğerleri 1 MB → 413.
    app.add_middleware(BodySizeLimitMiddleware)

    register_exception_handlers(app)

    # SI-3.3.2: tüm router'lar /api/v1 altında.
    app.include_router(api_v1_router, prefix="/api/v1")
    return app


app = create_app()
