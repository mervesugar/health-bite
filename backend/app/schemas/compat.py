# backend/app/schemas/compat.py — FR-4.5.1–4.5.11, NFR-5.2.1
"""Uyum değerlendirmesi istek/yanıt şemaları."""
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator


class EvaluateRequest(BaseModel):
    """FR-4.5.1: profil seçilmezse hesaptaki tüm profiller değerlendirilir."""

    model_config = ConfigDict(extra="forbid")

    product_id: int | None = None
    ingredients: list[str] | None = Field(default=None, max_length=100)
    profile_ids: list[int] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def _one_subject(self) -> "EvaluateRequest":
        if (self.product_id is None) == (not self.ingredients):
            raise ValueError("subject_required")
        return self


class EvaluateResponse(BaseModel):
    announcement: dict[str, Any] | None = None
    scan_id: str
    subject_name: str | None
    product: dict[str, Any] | None
    # BR-5.5.8: seçilen üyelerden en kötü sonuç (liste işareti).
    overall: str | None
    overall_label: str | None
    results: list[dict[str, Any]]
    # NFR-5.2.1 / BR-5.5.6: her uyum ekranında tıbbi uyarı.
    medical_disclaimer: str


class AlternativesResponse(BaseModel):
    """FR-4.5.9–4.5.10: en çok 3 alternatif veya "Uygun alternatif bulunamadı"."""

    items: list[dict[str, Any]]
    message: str | None
    medical_disclaimer: str
