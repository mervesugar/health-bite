# backend/app/db/base.py — DB-6.1.3
"""Alembic target_metadata kaynağı: Base + tüm model import'ları.

env.py bu modülü importer; modeller Base.metadata'ya kaydolur. Import'lar
döngüsel hataya yol açmasın diye Base, base_class.py'de tanımlıdır.
"""
from app.db.base_class import Base  # noqa: F401

# Model import'ları Base.metadata'ya kaydolur; alembic autogenerate bunları görür.
from app.models import consent, health_record, profile, token, user  # noqa: E402, F401
