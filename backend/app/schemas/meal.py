# backend/app/schemas/meal.py — FR-4.6.2–4.6.5, SI-3.3.6
"""Yemek analizi şemaları. MealLLMOutput, LLM yanıtının doğrulandığı katı şemadır."""
from pydantic import BaseModel, ConfigDict, Field


class MealLLMOutput(BaseModel):
    """SI-3.3.6: {yemek_adi, icerikler[], taninamadi}; fazla/eksik alan → ret."""

    model_config = ConfigDict(extra="forbid")

    yemek_adi: str | None = Field(default=None, max_length=200)
    icerikler: list[str] = Field(default_factory=list, max_length=40)
    taninamadi: bool


class MealEvaluateRequest(BaseModel):
    """FR-4.6.4: kullanıcının onayladığı (düzenlediği) içerik listesi."""

    model_config = ConfigDict(extra="forbid")

    ingredients: list[str] = Field(min_length=1, max_length=40)
    profile_ids: list[int] = Field(default_factory=list, max_length=6)
