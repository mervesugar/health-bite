# backend/app/core/body_limit.py — CI-3.4.5, FR-4.13.9
"""Gövde boyutu sınırı: görüntü uçları 10 MB, diğer uçlar 1 MB → HTTP 413.

CI-3.4.5: sunucu, görüntü yükleme isteklerinde 10 MB'tan, diğer isteklerde
1 MB'tan büyük gövdeyi 413 ile reddeder. Hata gövdesi ortak biçimdedir (CI-3.4.6).
Görüntü yolları app/core/config.py → IMAGE_BODY_PATH_PREFIXES içinde tanımlıdır.
"""
import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import get_settings
from app.core.i18n import t


def _is_image_path(path: str, prefixes: list[str]) -> bool:
    return any(path == p or path.startswith(p + "/") or path.startswith(p + "?") for p in prefixes)


async def _send_413(send: Send, code: str, message: str) -> None:
    body = json.dumps({"code": code, "message": message, "field": None}, ensure_ascii=False)
    payload = body.encode("utf-8")
    await send(
        {
            "type": "http.response.start",
            "status": 413,
            "headers": [
                (b"content-type", b"application/json; charset=utf-8"),
                (b"content-length", str(len(payload)).encode("ascii")),
            ],
        }
    )
    await send({"type": "http.response.body", "body": payload})


class BodySizeLimitMiddleware:
    """Content-Length başlığını ve akan gövdeyi izler; sınır aşılırsa 413 döner."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        settings = get_settings()
        path: str = scope.get("path", "")
        limit = (
            settings.MAX_IMAGE_BODY_BYTES
            if _is_image_path(path, settings.IMAGE_BODY_PATH_PREFIXES)
            else settings.MAX_BODY_BYTES
        )

        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in scope.get("headers", [])
        }
        content_length = headers.get("content-length")

        if content_length is not None:
            try:
                if int(content_length) > limit:
                    await _send_413(send, "PAYLOAD_TOO_LARGE", t("errors.payload_too_large"))
                    return
            except ValueError:
                pass

        # Content-Length yoksa (chunked): gövdeyi sayarak izle.
        received = 0
        response_started = False

        async def tracking_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                if not response_started:
                    await _send_413(send, "PAYLOAD_TOO_LARGE", t("errors.payload_too_large"))
                # Kalan gövde parçalarını yut; yanıt zaten gönderildi (veya başladı).
                raise _BodyTooLarge()
            return message

        try:
            await self.app(scope, limited_receive, tracking_send)
        except _BodyTooLarge:
            pass


class _BodyTooLarge(Exception):
    """Dahili: gövde sınırı aşıldı, 413 yanıtı zaten gönderildi."""
