# backend/app/models/announcement.py — FR-4.10.1–4.10.9, FR-4.11.11, BR-5.5.15, LR-6.2.8
"""Bakanlık gıda duyuruları (Ek B: BakanlikDuyurusu) ve aktarım kayıtları.

LR-6.2.8: duyuru alanları değiştirilmeden saklanır; aramada kullanılan normalize alanlar
ayrı sütunlardadır. FR-4.11.11 / FR-4.10.9: başarılı aktarım önceki listeyi siler ve yenisini
yazar; listede olmayan kayıt kullanıcıya gösterilmez. Duyurular diğer tablolarla ilişki
kurmaz; marka adıyla eşlenir (FR-4.10.5).
"""
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base


class Announcement(Base):
    __tablename__ = "announcements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    import_id: Mapped[int] = mapped_column(
        ForeignKey("announcement_imports.id", ondelete="CASCADE"), index=True, nullable=False
    )
    announced_at: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    company: Mapped[str] = mapped_column(String(300), nullable=False)
    brand: Mapped[str] = mapped_column(String(200), nullable=False)
    product_name: Mapped[str] = mapped_column(String(300), nullable=False)
    nonconformity: Mapped[str] = mapped_column(Text, nullable=False)
    nonconformity_type: Mapped[str] = mapped_column(String(200), nullable=False)
    batch_no: Mapped[str | None] = mapped_column(String(200), nullable=True)
    province: Mapped[str | None] = mapped_column(String(100), nullable=True)
    district: Mapped[str | None] = mapped_column(String(100), nullable=True)
    product_group: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # LOC-6.3.6: aksan/büyük-küçük harf duyarsız arama ve marka eşleşmesi için.
    brand_normalized: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    search_text: Mapped[str] = mapped_column(Text, nullable=False)


class AnnouncementImport(Base):
    __tablename__ = "announcement_imports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    imported_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    row_count: Mapped[int] = mapped_column(Integer, nullable=False)
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
