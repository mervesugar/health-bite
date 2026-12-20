# backend/app/schemas/receipt.py — FR-4.3.4–4.3.6
"""Fiş istek şemaları."""
from datetime import date

from pydantic import BaseModel, ConfigDict, Field

MAX_LINES = 100


class ConfirmLine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: int | None = Field(default=None, gt=0)
    read_name: str = Field(min_length=1, max_length=200)
    # FR-4.3.4: fiyatı okunamayan satır boş fiyatla onaylanabilir.
    price: float | None = Field(default=None, ge=0, le=1_000_000)


class ConfirmRequest(BaseModel):
    """FR-4.3.5: kullanıcı satırları düzeltir/siler/ekler ve onaylar."""

    model_config = ConfigDict(extra="forbid")

    lines: list[ConfirmLine] = Field(max_length=MAX_LINES)
    profile_ids: list[int] = Field(default_factory=list, max_length=6)
    receipt_total: float | None = Field(default=None, ge=0, le=10_000_000)
    receipt_date: date | None = None
