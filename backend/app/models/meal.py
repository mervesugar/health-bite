# backend/app/models/meal.py — FR-4.6.1–4.6.6
"""Yemek fotoğrafı analizi (Ek B: YemekAnalizi). Fotoğraf saklanmaz; yalnızca LLM'in
tahmini ve kullanıcının onayladığı içerik listesi tutulur."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base_class import Base
from app.models.product import JSONType


class MealAnalysis(Base):
    __tablename__ = "meal_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    dish_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ingredients: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    confirmed_ingredients: Mapped[list | None] = mapped_column(JSONType, nullable=True)
    unrecognized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
