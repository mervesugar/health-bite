# backend/alembic/versions/0005_products_table.py — DB-6.1.4, DB-6.1.7, SI-3.3.5, LOC-6.3.6
"""Faz 6 tablosu: products

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-07

DB-6.1.4: barcode benzersiz indeks; ad araması için name_normalized üzerinde pg_trgm
GIN indeksi (0001'de etkinleştirilen eklenti).
DB-6.1.7: source ve verification_status sütunları.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "products",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("barcode", sa.String(length=14), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("name_normalized", sa.String(length=200), nullable=False),
        sa.Column("brand", sa.String(length=200), nullable=True),
        sa.Column("ingredients_text", sa.Text(), nullable=True),
        sa.Column(
            "allergens", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "traces", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column("category", sa.String(length=200), nullable=True),
        sa.Column("nutri_score", sa.String(length=1), nullable=True),
        sa.Column(
            "source",
            sa.Enum("OFF", "KULLANICI", "YONETICI", name="product_source", native_enum=False,
                    length=16),
            nullable=False,
        ),
        sa.Column(
            "verification_status",
            sa.Enum("DOGRULANMAMIS", "DOGRULANMIS", "REDDEDILMIS", name="verification_status",
                    native_enum=False, length=16),
            nullable=False,
            server_default="DOGRULANMAMIS",
        ),
        sa.Column("rejection_reason", sa.String(length=500), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_products_barcode"), "products", ["barcode"], unique=True)
    op.create_index(op.f("ix_products_name_normalized"), "products", ["name_normalized"])
    op.create_index(op.f("ix_products_category"), "products", ["category"])
    op.create_index(
        op.f("ix_products_verification_status"), "products", ["verification_status"]
    )
    # LOC-6.3.6 / DB-6.1.4: LIKE '%...%' aramaları için trigram indeksi.
    op.execute(
        "CREATE INDEX ix_products_name_trgm ON products "
        "USING gin (name_normalized gin_trgm_ops)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_products_name_trgm")
    op.drop_index(op.f("ix_products_verification_status"), table_name="products")
    op.drop_index(op.f("ix_products_category"), table_name="products")
    op.drop_index(op.f("ix_products_name_normalized"), table_name="products")
    op.drop_index(op.f("ix_products_barcode"), table_name="products")
    op.drop_table("products")
