# backend/app/core/rate_limit.py — NFR-5.3.10, FR-4.13.8
"""İstek sınırı: kullanıcı/IP başına 60/dk; OCR ve LLM uçları için 10/dk dekoratörü.

NFR-5.3.10: sınır aşılırsa HTTP 429. FR-4.13.8: yanıtta yeniden deneme için
beklenecek süre saniye cinsinden Retry-After başlığıyla verilir.

Pilotta tek instance olduğu için sayaç bellek içinde tutulur (SPEC karar 9; Redis yok).
Kimlik doğrulama fazından (Faz 2) itibaren anahtar kullanıcı kimliğine geçecektir;
şimdilik anahtar yetkilendirme başlığı (varsa) veya istemci IP'sidir.
"""
import threading
import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
from functools import wraps
from typing import Any

from app.core.errors import AppException


class RateLimiter:
    """Kayan pencere (sliding window) sayaç. `limit` çalışma anında değiştirilebilir."""

    def __init__(self, limit: int, window_seconds: float = 60.0) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()

    def allow(self, key: str, now: float | None = None) -> tuple[bool, int]:
        """Anahtar için istek kabul edilir mi? -> (kabul, retry_after_saniye)."""
        current = time.monotonic() if now is None else now
        with self._lock:
            hits = self._hits[key]
            cutoff = current - self.window_seconds
            while hits and hits[0] <= cutoff:
                hits.popleft()
            if len(hits) >= self.limit:
                # FR-4.13.8: kalan bekleme süresi (en eski vuruşın pencere dışına çıkması).
                retry_after = int(hits[0] + self.window_seconds - current) + 1
                return False, retry_after
            hits.append(current)
            return True, 0


class _RateLimitState:
    """Modül genelindeki limiterler; testlerde sıfırlanabilir."""

    def __init__(self) -> None:
        from app.core.config import get_settings

        settings = get_settings()
        # NFR-5.3.10: kullanıcı başına 60/dk (tüm uçlar, ara katman uygular).
        self.default_limiter = RateLimiter(settings.RATE_LIMIT_PER_MINUTE)
        # OCR ve LLM uçları: 10/dk (dekoratör uygular).
        self.ocr_llm_limiter = RateLimiter(settings.RATE_LIMIT_OCR_LLM_PER_MINUTE)

    def reset(self) -> None:
        from app.core.config import get_settings

        settings = get_settings()
        self.default_limiter.limit = settings.RATE_LIMIT_PER_MINUTE
        self.default_limiter.clear()
        self.ocr_llm_limiter.limit = settings.RATE_LIMIT_OCR_LLM_PER_MINUTE
        self.ocr_llm_limiter.clear()


state = _RateLimitState()


def client_key(request: Any) -> str:
    """Sayaç anahtarı: Authorization başlığı (anonim hash) yoksa istemci IP'si.

    Faz 2'de get_current_user geldiğinde kullanıcı kimliği kullanılacak. Proxy
    arkasında (Render) X-Forwarded-For'un ilk adresi alınır.
    """
    auth = request.headers.get("authorization")
    if auth:
        return f"auth:{auth}"
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return f"ip:{forwarded.split(',')[0].strip()}"
    client = getattr(request, "client", None)
    host = getattr(client, "host", None) if client else None
    return f"ip:{host or 'unknown'}"


def _too_many_requests(retry_after: int) -> AppException:
    # FR-4.13.8: 429 + saniye cinsinden Retry-After.
    return AppException(
        status_code=429,
        code="RATE_LIMITED",
        message_key="errors.rate_limited",
        headers={"Retry-After": str(retry_after)},
    )


def rate_limit(limit: int = 10, window_seconds: float = 60.0,
               limiter: RateLimiter | None = None) -> Callable:
    """Endpoint dekoratörü. OCR/LLM uçları için: @rate_limit(10).

    Dekore edilen fonksiyonun imzasında `request: Request` bulunmalıdır.
    """
    own_limiter = limiter or RateLimiter(limit, window_seconds)

    def decorator(fn: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
        @wraps(fn)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            request = kwargs.get("request")
            if request is None:
                raise TypeError(
                    "rate_limit: uç fonksiyonunda 'request: Request' parametresi bulunmalı"
                )
            allowed, retry_after = own_limiter.allow(client_key(request))
            if not allowed:
                raise _too_many_requests(retry_after)
            return await fn(*args, **kwargs)

        return wrapper

    return decorator


def rate_limit_ocr_llm() -> Callable:
    """NFR-5.3.10: OCR ve LLM uçları için dakikada 10 istek."""
    return rate_limit(limiter=state.ocr_llm_limiter)
