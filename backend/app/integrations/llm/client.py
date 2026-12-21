# backend/app/integrations/llm/client.py — SI-3.3.6, NFR-5.3.12, NFR-5.4.12, CI-3.4.11
"""OpenAI uyumlu sohbet tamamlama istemcisi.

NFR-5.4.12 / TBD-6.4.5: sağlayıcı, model, adres ve anahtar ortam değişkenlerinden okunur;
OpenAI uyumlu /chat/completions sunan her sağlayıcı (OpenAI, Azure uyumlu ağ geçidi, yerel
sunucu) kullanılabilir. CI-3.4.11: sunucu tarafında 30 sn zaman aşımı.
SI-3.3.6: yanıt JSON olarak istenir ve çağıranın Pydantic şemasıyla doğrulanır; uymayan
yanıt reddedilir (LLMInvalidResponse) ve kullanıcıya gösterilmez.
NFR-5.3.12: giden her mesaj gönderilmeden önce kişisel veri için taranır (anonymizer);
bulunursa istek gönderilmez. Kullanıcı kimliği yalnızca sunucuda kota sayacında kullanılır.
Fizibilite R7: kullanıcı başına günlük çağrı sınırı ve aynı girdi için önbellek.
"""
import base64
import hashlib
import json
import logging
import threading
import time
from collections import OrderedDict
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any, TypeVar

import httpx2 as httpx
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.integrations.anonymizer import assert_no_personal_data

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


class LLMUnavailable(Exception):
    """LLM yapılandırılmamış, zaman aşımı veya sağlayıcı hatası."""


class LLMNotConfigured(LLMUnavailable):
    """LLM_API_KEY tanımlı değil ya da LLM_PROVIDER=disabled; dış servise hiç istek gitmez."""


class LLMInvalidResponse(Exception):
    """Yanıt JSON değil ya da şemaya uymuyor (SI-3.3.6)."""


class LLMQuotaExceeded(Exception):
    """Kullanıcının günlük LLM çağrı sınırı doldu (fizibilite R7)."""


_CACHE_MAX = 512
_cache: "OrderedDict[str, tuple[float, str]]" = OrderedDict()
_usage: dict[tuple[int, str], int] = {}
_lock = threading.Lock()


def reset_llm_state() -> None:
    """Test yardımcı: önbellek ve kota sayaçlarını sıfırlar."""
    with _lock:
        _cache.clear()
        _usage.clear()


def _consume_quota(user_id: int) -> None:
    settings = get_settings()
    day = datetime.now(UTC).strftime("%Y-%m-%d")
    with _lock:
        for key in [k for k in _usage if k[1] != day]:
            del _usage[key]
        count = _usage.get((user_id, day), 0)
        if count >= settings.LLM_DAILY_LIMIT_PER_USER:
            raise LLMQuotaExceeded
        _usage[(user_id, day)] = count + 1


def _cache_get(key: str) -> str | None:
    now = time.time()
    with _lock:
        item = _cache.get(key)
        if item is None:
            return None
        expires, value = item
        if expires < now:
            del _cache[key]
            return None
        _cache.move_to_end(key)
        return value


def _cache_put(key: str, value: str) -> None:
    ttl = get_settings().LLM_CACHE_TTL_SECONDS
    with _lock:
        _cache[key] = (time.time() + ttl, value)
        _cache.move_to_end(key)
        while len(_cache) > _CACHE_MAX:
            _cache.popitem(last=False)


class LLMClient:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        settings = get_settings()
        self.provider = settings.LLM_PROVIDER.strip().lower()
        self.model = settings.LLM_MODEL
        self._url = settings.LLM_BASE_URL.rstrip("/") + "/chat/completions"
        self._key = settings.LLM_API_KEY.strip()
        self._timeout = settings.LLM_TIMEOUT_SECONDS
        self._transport = transport
        if settings.PRESENTATION_MODE:
            self._key = settings.SUNUM_GROQ_API_KEY.strip()
            self.provider = "groq"
            self._url = "https://api.groq.com/openai/v1/chat/completions"
            self.model = "qwen/qwen3.8-27b"
            self._timeout = min(self._timeout, 15.0)

    @property
    def configured(self) -> bool:
        return bool(self._key) and self.provider != "disabled"

    async def complete_json(
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        user_id: int,
        image: bytes | None = None,
        image_mime: str = "image/jpeg",
        forbidden_values: Iterable[str] = (),
        use_cache: bool = True,
    ) -> T:
        """Sistem + kullanıcı mesajıyla JSON yanıt ister ve şemayla doğrular."""
        if not self.configured:
            raise LLMNotConfigured("yapılandırılmamış")
        # NFR-5.3.12: yalnızca mesaj içerikleri taranır (görüntü baytları hariç).
        assert_no_personal_data(system, user, forbidden_values=forbidden_values)

        digest = hashlib.sha256()
        for part in (self.model, system, user):
            digest.update(part.encode("utf-8"))
            digest.update(b"\x00")
        if image is not None:
            digest.update(hashlib.sha256(image).digest())
        cache_key = digest.hexdigest()

        raw = _cache_get(cache_key) if use_cache else None
        if raw is None:
            _consume_quota(user_id)
            raw = await self._request(system, user, image, image_mime)
        try:
            parsed = schema.model_validate(json.loads(raw))
        except (ValueError, ValidationError) as exc:
            logger.warning("LLM yanıtı şemaya uymuyor; reddedildi (SI-3.3.6)")
            raise LLMInvalidResponse from exc
        if use_cache:
            _cache_put(cache_key, raw)
        return parsed

    async def _request(self, system: str, user: str, image: bytes | None, mime: str) -> str:
        content: Any = user
        if image is not None:
            encoded = base64.b64encode(image).decode()
            content = [
                {"type": "text", "text": user},
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{encoded}"}},
            ]
        body = {
            "model": self.model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": content},
            ],
        }
        if self.provider == "groq":
            body["max_completion_tokens"] = 1024
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout, transport=self._transport
            ) as client:
                response = await client.post(
                    self._url, json=body, headers={"Authorization": f"Bearer {self._key}"}
                )
        except httpx.HTTPError as exc:
            raise LLMUnavailable(type(exc).__name__) from exc
        if response.status_code != 200:
            raise LLMUnavailable(str(response.status_code))
        try:
            message = response.json()["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMInvalidResponse from exc
        if not isinstance(message, str):
            raise LLMInvalidResponse
        return message


def get_llm_client() -> LLMClient:
    """FastAPI bağımlılığı; testlerde sahte transport'lu istemciyle ezilir."""
    return LLMClient()
