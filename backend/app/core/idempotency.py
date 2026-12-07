# backend/app/core/idempotency.py — FR-4.13.10
"""Idempotency-Key: aynı istek kimliğiyle gelen yinelenen kayıt isteği ikinci kez işlenmez.

FR-4.13.10: POST uçlarına `Idempotency-Key` başlığıyla gönderilen istek, aynı
anahtarla tekrar geldiğinde ilk yanıt aynen döndürülür; uç yeniden çalıştırılmaz.
Anahtar kapsamı: kullanıcı/IP + uç yolu + Idempotency-Key. Pilotta tek instance
olduğu için depo bellek içindedir (SPEC karar 9); TTL 24 saattir.
"""
import threading
import time
from collections.abc import Awaitable, Callable
from functools import wraps
from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse, Response

from app.core.rate_limit import client_key

_STORE: dict[str, tuple[float, int, bytes]] = {}
_LOCK = threading.Lock()
_TTL_SECONDS = 24 * 60 * 60


def _purge(now: float) -> None:
    expired = [k for k, (expires_at, _, _) in _STORE.items() if expires_at <= now]
    for k in expired:
        _STORE.pop(k, None)


def reset_store() -> None:
    """Test yardımcı: depoyu boşaltır."""
    with _LOCK:
        _STORE.clear()


def _cache_key(request: Request, idempotency_key: str) -> str:
    return f"{client_key(request)}:{request.url.path}:{request.method}:{idempotency_key}"


def idempotent(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
    """POST uçları için dekoratör; uç imzasında `request: Request` bulunmalı.

    Başlık yoksa istek olduğu gibi işlenir (davranış değişmez).
    """

    @wraps(fn)
    async def wrapper(*args: Any, **kwargs: Any) -> Any:
        request = kwargs.get("request")
        if not isinstance(request, Request):
            raise TypeError("idempotent: uç fonksiyonunda 'request: Request' parametresi bulunmalı")
        key_header = request.headers.get("idempotency-key")
        if not key_header:
            return await fn(*args, **kwargs)

        cache_key = _cache_key(request, key_header)
        now = time.time()
        with _LOCK:
            _purge(now)
            cached = _STORE.get(cache_key)
            if cached is not None:
                _, status_code, body = cached
                return Response(
                    content=body,
                    status_code=status_code,
                    media_type="application/json",
                    # FR-4.13.10: yinelenen istek aynen yanıtlanır, uç çalışmaz.
                    headers={"Idempotency-Replayed": "true"},
                )

        result = await fn(*args, **kwargs)

        status_code = 200
        body: bytes = b""
        if isinstance(result, Response):
            status_code = result.status_code
            body = getattr(result, "body", b"")
        else:
            body = JSONResponse(content=result).body
            status_code = 200

        with _LOCK:
            _STORE[cache_key] = (now + _TTL_SECONDS, status_code, body)
        return result

    return wrapper
