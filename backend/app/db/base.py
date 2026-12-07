# backend/app/db/base.py — DB-6.1.3
"""Alembic target_metadata kaynağı: Base + tüm model import'ları.

env.py bu modülü importer; modeller Base.metadata'ya kaydolur. Import'lar
döngüsel hataya yol açmasın diye Base, base_class.py'de tanımlıdır.
"""
from app.db.base_class import Base  # noqa: F401

# Model import'ları Base.metadata'ya kaydolur; alembic autogenerate bunları görür.
from app.models import (  # noqa: E402, F401
    announcement,
    audit,
    chat,
    compat,
    consent,
    health_record,
    meal,
    plan,
    product,
    profile,
    receipt,
    token,
    user,
)
