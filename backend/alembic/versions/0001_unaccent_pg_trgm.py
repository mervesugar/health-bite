# backend/alembic/versions/0001_unaccent_pg_trgm.py — DB-6.1.1, DB-6.1.3, DB-6.1.11
"""unaccent ve pg_trgm eklentileri

Revision ID: 0001
Revises:
Create Date: 2026-12-06

DB-6.1.3: ilk sürümlü migration. unaccent + pg_trgm, ürün adında Türkçe
aksan duyarsız arama için kullanılır (LOC-6.3.6, Faz 6). Eklentiler DDL
yetkili migrator rolüyle açılır (DB-6.1.10); her iki ortamda (Docker,
Render) aynı betik çalışır.
"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")


def downgrade() -> None:
    op.execute("DROP EXTENSION IF EXISTS pg_trgm")
    op.execute("DROP EXTENSION IF EXISTS unaccent")
