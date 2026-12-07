# backend/app/models/receipt.py — FR-4.3.1–4.3.11, DB-6.1.5, BR-5.5.10–5.5.12
"""Fiş ve fiş satırları (Ek B: Fis ◆— FisSatiri).

DB-6.1.5: fiş görseli veritabanına hiç yazılmaz. BR-5.5.11: mağaza adı, adres, kart no,
kasiyer ve fiş numarası saklanmaz; yalnızca tarih, toplam ve ürün satırları tutulur.
Fiş silinince satırları da silinir (kompozisyon, ON DELETE CASCADE).
"""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base
from app.models.product import JSONType


class ReceiptStatus:
    OKUNDU = "OKUNDU"
    ONAYLANDI = "ONAYLANDI"


class Receipt(Base):
    __tablename__ = "receipts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    receipt_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    receipt_total: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default=ReceiptStatus.OKUNDU)
    ocr_fallback: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Onayda değerlendirilen profiller ve uyum sonuçlarını gruplayan tarama kimliği.
    profile_ids: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    scan_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ReceiptLine(Base):
    __tablename__ = "receipt_lines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    receipt_id: Mapped[int] = mapped_column(
        ForeignKey("receipts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    read_name: Mapped[str] = mapped_column(String(200), nullable=False)
    # FR-4.3.4: fiyatı okunamayan satırda fiyat boş kalır.
    price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    corrected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Onay sonrası satırın seçili üyeler için en ağır sonucu (eşleşmeyen satırda boş).
    result: Mapped[str | None] = mapped_column(String(16), nullable=True)
