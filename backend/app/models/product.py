# backend/app/models/product.py — FR-4.4.3–4.4.7, DB-6.1.4, DB-6.1.7, SI-3.3.5, LOC-6.3.6
"""Ürün tablosu (Ek B: Urun).

DB-6.1.4: barkod benzersiz indeksli; ürün adı için arama indeksi (name_normalized
üzerinde PostgreSQL'de pg_trgm GIN indeksi, migration 0005).
DB-6.1.7: her kayıtta kaynak (OFF / KULLANICI / YONETICI) ve doğrulama durumu tutulur.
SI-3.3.5: OFF kaydı fetched_at ile saklanır; 30 gün içinde yeniden sorgulanmaz.
LOC-6.3.6: name_normalized aksan ve büyük/küçük harf duyarsız aramayı sağlar ("sut" → "süt").
Alerjenler ve iz listesi Türk Gıda Kodeksi anahtarlarıyla saklanır (LOC-6.3.8, LR-6.2.5).
"""
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base

# PostgreSQL'de JSONB, testlerde (SQLite) JSON.
JSONType = JSON().with_variant(JSONB(), "postgresql")


class ProductSource:
    OFF = "OFF"
    KULLANICI = "KULLANICI"
    YONETICI = "YONETICI"

    ALL = (OFF, KULLANICI, YONETICI)


class VerificationStatus:
    """BR-5.5.9 / FR-4.11.5–4.11.6: kullanıcı ürünü onaylanana kadar DOGRULANMAMIS."""

    DOGRULANMAMIS = "DOGRULANMAMIS"
    DOGRULANMIS = "DOGRULANMIS"
    REDDEDILMIS = "REDDEDILMIS"

    ALL = (DOGRULANMAMIS, DOGRULANMIS, REDDEDILMIS)


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # DB-6.1.4 / FR-4.11.3: benzersiz barkod; fişten eşleşen ürünlerde boş olabilir.
    barcode: Mapped[str | None] = mapped_column(String(14), unique=True, index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # LOC-6.3.6: arama için normalleştirilmiş ad (uygulama katmanında doldurulur).
    name_normalized: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    brand: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ingredients_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Kodeks alerjen anahtarları (örn. ["sut", "gluten_iceren_tahillar"]).
    allergens_confirmed: Mapped[bool] = mapped_column(default=False, server_default="false")
    allergens: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    # "İçerebilir / eser miktarda" alerjenleri (BR-5.5.5).
    traces: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    # FR-4.5.9: OFF kategori etiketi (alternatif önerisi aynı kategoriden yapılır).
    category: Mapped[str | None] = mapped_column(String(200), index=True, nullable=True)
    nutrition: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    nutri_score: Mapped[str | None] = mapped_column(String(1), nullable=True)
    source: Mapped[str] = mapped_column(
        Enum(*ProductSource.ALL, name="product_source", native_enum=False, length=16),
        nullable=False,
    )
    verification_status: Mapped[str] = mapped_column(
        Enum(*VerificationStatus.ALL, name="verification_status", native_enum=False, length=16),
        default=VerificationStatus.DOGRULANMAMIS,
        nullable=False,
        index=True,
    )
    # FR-4.11.6: ret gerekçesi.
    rejection_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Kullanıcı ürününü ekleyen hesap (onay kuyruğu); hesap silinirse NULL olur.
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # SI-3.3.5: OFF'tan son alınma zamanı (30 günlük önbellek).
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
