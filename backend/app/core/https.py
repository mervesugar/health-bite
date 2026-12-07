# backend/app/core/https.py — NFR-5.3.7, CI-3.4.1, SPEC §7.13
"""HTTPS zorunluluğu.

Pilotta TLS, Render'ın önündeki vekil sunucuda sonlandırılır ve istek uygulamaya
X-Forwarded-Proto başlığıyla gelir. REQUIRE_HTTPS=true iken başlığı "https" olmayan istek
ortak hata gövdesiyle reddedilir (CI-3.4.6). Platformun iç sağlık denetimi yolu muaftır.
Yerel geliştirmede (REQUIRE_HTTPS=false) ara katman devre dışıdır.
"""
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.errors import error_body
from app.core.i18n import t

EXEMPT_PATHS = ("/api/v1/health",)


class HttpsOnlyMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("path") not in EXEMPT_PATHS:
            headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
            proto = headers.get("x-forwarded-proto", scope.get("scheme", "http"))
            if proto.split(",")[0].strip().lower() != "https":
                response = JSONResponse(
                    status_code=403,
                    content=error_body("HTTPS_REQUIRED", t("errors.https_required")),
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
