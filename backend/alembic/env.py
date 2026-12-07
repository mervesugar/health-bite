# backend/alembic/env.py — DB-6.1.3, DB-6.1.10, NFR-5.3.9
"""Alembic ortamı. Migration'lar DDL yetkili healthbite_migrator rolüyle çalışır;
bağlantı URL'si DATABASE_MIGRATION_URL ortam değişkeninden okunur (koda gömülmez).
Uygulama modelleri Faz 2'den itibaren app.db.base üzerinden buraya eklenir.
"""
from logging.config import fileConfig

from sqlalchemy import engine_from_config, pool

from alembic import context
from app.core.config import get_settings

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# NFR-5.3.9: sırlar ortam değişkeninde.
config.set_main_option("sqlalchemy.url", get_settings().DATABASE_MIGRATION_URL)

# DB-6.1.2 / DB-6.1.3: modeller Base.metadata üzerinden tanımlıdır.
from app.db.base import Base  # noqa: E402

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Çevrimdışı kip: SQL betiği üretir."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Çevrimiçi kip: DB'ye bağlanıp migration'ları uygular."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
