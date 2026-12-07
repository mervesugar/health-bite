# backend/app/db/base_class.py — DB-6.1.2
"""Declarative Base. Modeller bu sınıftan türer (döngüsel import olmadan)."""
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Tüm tabloların ortak tabanı (DB-6.1.2: sınıf → tablo, ilişkiler FK ile)."""
