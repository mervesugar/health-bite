# backend/app/main.py — SI-3.3.2, CI-3.4.2, CI-3.4.5, CI-3.4.6, NFR-5.3.10, NFR-5.4.11
"""FastAPI uygulaması fabrikası.

SI-3.3.2: tüm uç noktalar /api/v1 önekiyle sunulur ve FastAPI'nin otomatik ürettiği
OpenAPI (Swagger) belgesinde yer alır (NFR-5.4.11, /docs). CI-3.4.2: gövdeler UTF-8
JSON. Ara katmanlar: gövde boyutu sınırı (CI-3.4.5) ve varsayılan istek sınırı
(NFR-5.3.10, 60/dk). Hata biçimi CI-3.4.6'daki ortak JSON gövdesidir.
"""
import asyncio
import contextlib
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.api.v1 import api_v1_router
from app.core.body_limit import BodySizeLimitMiddleware
from app.core.config import get_settings
from app.core.errors import error_body, register_exception_handlers
from app.core.https import HttpsOnlyMiddleware
from app.core.i18n import t
from app.core.rate_limit import client_key, state
from app.core.security_log import configure_security_log_file
from app.receipts import storage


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


@asynccontextmanager
async def lifespan(app: FastAPI):
    """NFR-5.3.13: geçici fiş görsellerini 5 dk içinde silen temizleyici arka planda çalışır."""
    storage.cleanup_stale()
    task = asyncio.create_task(storage.cleanup_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


def create_app() -> FastAPI:
    settings = get_settings()
    if settings.SECURITY_LOG_FILE:
        configure_security_log_file(settings.SECURITY_LOG_FILE)
    # NFR-5.4.11: /docs Swagger UI açık; OpenAPI belgesi tüm uçları listeler.
    app = FastAPI(
        lifespan=lifespan,
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    # CORS yalnızca yönetici paneli alan adıyla (SPEC §5).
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

    # NFR-5.3.7: en dışta HTTPS denetimi (üretimde).
    if settings.REQUIRE_HTTPS:
        app.add_middleware(HttpsOnlyMiddleware)

    register_exception_handlers(app)

    # SI-3.3.2: tüm router'lar /api/v1 altında.
    app.include_router(api_v1_router, prefix="/api/v1")
    if settings.PRESENTATION_MODE and Path("/app/web/index.html").is_file():
        app.mount("/", StaticFiles(directory="/app/web", html=True), name="presentation")
    return app


app = create_app()
