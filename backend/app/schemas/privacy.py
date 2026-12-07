# backend/app/schemas/privacy.py — FR-4.9.1–4.9.8, NFR-5.3.4, BR-5.5.17–5.5.18
"""KVKK gizlilik işlemleri (/api/v1/privacy) istek ve yanıt şemaları.

NFR-5.3.4: "Verilerimi indir", "Sağlık Verisini Sil" ve hesap kapatma
işlemlerinin tamamı parola yeniden doğrulaması ister.
FR-4.9.2: silme işlemleri geri alınamaz onayı (confirmed) taşır.
FR-4.9.6: veri indirme biçimi JSON veya PDF seçilebilir.
"""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class PrivacyExportRequest(BaseModel):
    """FR-4.9.6, NFR-5.3.4: "Verilerimi indir" isteği (parola + biçim)."""

    model_config = ConfigDict(extra="forbid")

    password: str
    format: Literal["json", "pdf"] = "json"


class HealthDataDeleteRequest(BaseModel):
    """FR-4.9.1–4.9.2, NFR-5.3.4: "Sağlık Verisini Sil" isteği.

    profile_ids: silinecek profiller (kendi profili ve/veya aile üyeleri).
    confirmed: işlemin geri alınamayacağına dair açık onay (FR-4.9.2).
    """

    model_config = ConfigDict(extra="forbid")

    password: str
    profile_ids: list[int] = Field(default_factory=list)
    confirmed: bool = True


class DeletedProfileOut(BaseModel):
    """FR-4.9.4: onay mesajında belirtilen silinmiş profil."""

    id: int
    name: str


class HealthDataDeleteOut(BaseModel):
    """FR-4.9.4, A5: silme sonucu (silinen profiller + kayıt sayısı)."""

    message: str
    deleted_profiles: list[DeletedProfileOut]
    deleted_records: int


class AccountCloseRequest(BaseModel):
    """FR-4.9.8, NFR-5.3.4, BR-5.5.18: hesabı kapatma isteği."""

    model_config = ConfigDict(extra="forbid")

    password: str
    confirmed: bool = True


class AccountCloseOut(BaseModel):
    """FR-4.9.8: hesap kapatma onayı."""

    message: str
