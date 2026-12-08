# backend/app/services/llm_guard.py — NFR-5.3.12, SI-3.3.6, NFR-5.4.6, FR-4.13.11
"""LLM hatalarını kullanıcıya gösterilecek ortak hata yanıtlarına çevirir.

Hiçbir durumda LLM'in ham çıktısı veya sağlayıcı hata metni kullanıcıya gitmez
(FR-4.13.11). Kişisel veri tespit edilen istek gönderilmez ve genel hata döner.
"""
import logging
from collections.abc import Awaitable
from typing import TypeVar

from app.core.errors import AppException
from app.integrations.anonymizer import PersonalDataLeak
from app.integrations.llm import (
    LLMInvalidResponse,
    LLMNotConfigured,
    LLMQuotaExceeded,
    LLMUnavailable,
)

logger = logging.getLogger(__name__)

T = TypeVar("T")


async def guarded(call: Awaitable[T]) -> T:
    try:
        return await call
    except LLMNotConfigured as exc:
        # Anahtar tanımlı değil: geçici arıza değil, kurulum eksiği; kullanıcıya açıkça söylenir.
        raise AppException(503, "LLM_NOT_CONFIGURED", "errors.llm_not_configured") from exc
    except LLMUnavailable as exc:
        logger.warning("LLM kullanılamadı: %s", exc)
        raise AppException(503, "LLM_UNAVAILABLE", "errors.llm_unavailable") from exc
    except LLMInvalidResponse as exc:
        raise AppException(503, "LLM_INVALID_RESPONSE", "errors.llm_invalid") from exc
    except LLMQuotaExceeded as exc:
        raise AppException(429, "LLM_QUOTA_EXCEEDED", "errors.llm_quota",
                           headers={"Retry-After": "3600"}) from exc
    except PersonalDataLeak as exc:
        logger.error("LLM isteği kişisel veri nedeniyle engellendi: %s", exc)
        raise AppException(503, "LLM_UNAVAILABLE", "errors.llm_unavailable") from exc
