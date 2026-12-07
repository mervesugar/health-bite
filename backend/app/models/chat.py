# backend/app/models/chat.py — FR-4.7.1–4.7.8
"""Sohbet mesajları (Ek B: SohbetMesaji). Ekranda son 20 mesaj gösterilir (FR-4.7.7)."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base
from app.models.product import JSONType


class ChatRole:
    KULLANICI = "KULLANICI"
    ASISTAN = "ASISTAN"


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    sources: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    no_source: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    refused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Yanıtın nasıl üretildiği: ON_FILTRE, UYUM_MOTORU, LLM, KAPSAM_DISI.
    origin: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
