# backend/tests/llm_fake.py — DB-6.1.11: LLM sağlayıcısı taklidi (ağa çıkılmaz)
"""OpenAI uyumlu /chat/completions yanıtlarını sırayla döndüren sahte transport."""
import json
from collections.abc import Callable
from typing import Any

import httpx2 as httpx

from app.integrations.llm import LLMClient, get_llm_client, reset_llm_state


class FakeLLM:
    def __init__(self, replies: list[Any] | Callable[[dict], Any]) -> None:
        self.replies = replies
        self.requests: list[dict] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        self.requests.append(body)
        reply = self.replies(body) if callable(self.replies) else self.replies.pop(0)
        if isinstance(reply, httpx.Response):
            return reply
        content = reply if isinstance(reply, str) else json.dumps(reply, ensure_ascii=False)
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    def sent_text(self) -> str:
        return json.dumps(self.requests, ensure_ascii=False)


def install(client, monkeypatch, replies) -> FakeLLM:
    monkeypatch.setenv("LLM_API_KEY", "test-anahtari")
    from app.core.config import get_settings

    get_settings.cache_clear()
    reset_llm_state()
    fake = FakeLLM(replies)
    client.app.dependency_overrides[get_llm_client] = lambda: LLMClient(
        transport=httpx.MockTransport(fake.handler)
    )
    return fake
