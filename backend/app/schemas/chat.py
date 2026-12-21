# backend/app/schemas/chat.py — FR-4.7.1, FR-4.7.4–4.7.5, SI-3.3.6
"""Sohbet şemaları. ChatLLMOutput, LLM yanıtının doğrulandığı katı şemadır."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MAX_MESSAGE_LENGTH = 500


class ChatRequest(BaseModel):
    """FR-4.7.1: 1–500 karakter."""

    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)
    profile_ids: list[int] = Field(default_factory=list, max_length=6)
    product_id: int | None = None
    use_ai: bool = False


class ChatLLMOutput(BaseModel):
    """SI-3.3.6: {kategori, yanit, kaynaklar[], kaynak_yok}; şema dışı yanıt reddedilir."""

    model_config = ConfigDict(extra="forbid")

    kategori: Literal["GIDA", "TIBBI", "KAPSAM_DISI"]
    yanit: str = Field(max_length=2000)
    kaynaklar: list[str] = Field(default_factory=list, max_length=6)
    kaynak_yok: bool
