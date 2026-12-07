# backend/app/schemas/plan.py — FR-4.8.1–4.8.8, SI-3.3.6
"""Plan şemaları. Recipe/Plan LLM çıktıları katı şemalarla doğrulanır."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Slot = Literal["KAHVALTI", "OGLE", "AKSAM"]


class RecipeLLM(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tarif_adi: str = Field(min_length=1, max_length=200)
    malzemeler: list[str] = Field(min_length=1, max_length=30)
    adimlar: list[str] = Field(min_length=1, max_length=20)


class MealLLM(RecipeLLM):
    ogun: Slot


class DayLLM(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gun: int = Field(ge=1, le=7)
    ogunler: list[MealLLM] = Field(min_length=3, max_length=3)

    @model_validator(mode="after")
    def _three_slots(self) -> "DayLLM":
        if sorted(m.ogun for m in self.ogunler) != ["AKSAM", "KAHVALTI", "OGLE"]:
            raise ValueError("her gün kahvaltı, öğle ve akşam içermeli")
        return self


class PlanLLM(BaseModel):
    """FR-4.8.1: 7 gün × 3 öğün; eksik/fazla gün veya öğün → yanıt reddedilir."""

    model_config = ConfigDict(extra="forbid")

    gunler: list[DayLLM] = Field(min_length=7, max_length=7)

    @model_validator(mode="after")
    def _seven_days(self) -> "PlanLLM":
        if sorted(d.gun for d in self.gunler) != list(range(1, 8)):
            raise ValueError("günler 1–7 olmalı")
        return self


class PlanCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_ids: list[int] = Field(default_factory=list, max_length=6)
    # 4.8.2 A: sağlık bilgisi olmayan üye varsa kullanıcı onayıyla devam edilir.
    confirm_without_health: bool = False


class ShoppingItemCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)


class ShoppingItemPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checked: bool
