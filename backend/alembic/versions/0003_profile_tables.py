# backend/alembic/versions/0003_profile_tables.py — FR-4.1.7–4.1.15, DB-6.1.2, DB-6.1.9
"""Faz 3 tabloları: profiles ve weight_history

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-07

DB-6.1.2: sınıflar ayrı tablo, ilişkiler FK + CASCADE ile; aralık kısıtları
veritabanı düzeyinde de korunur. DB-6.1.9: zaman damgaları timestamptz (UTC).
DB-6.1.10: DDL, migrator rolüyle bu betik üzerinden uygulanır.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # FR-4.1.7–4.1.9, FR-4.1.12–4.1.15
    op.create_table(
        "profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("birth_date", sa.Date(), nullable=False),
        sa.Column("relation", sa.String(length=50), nullable=True),
        sa.Column("height_cm", sa.Float(), nullable=False),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.Column("bmi", sa.Float(), nullable=False),
        sa.Column("is_owner", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("declaration_given", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "guardian_declaration_given",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("height_cm >= 30 AND height_cm <= 250", name="ck_profiles_height_range"),
        sa.CheckConstraint("weight_kg >= 2 AND weight_kg <= 300", name="ck_profiles_weight_range"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_profiles_user_id"), "profiles", ["user_id"])

    # FR-4.1.10–4.1.11
    op.create_table(
        "weight_history",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("profile_id", sa.Integer(), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.Column("bmi", sa.Float(), nullable=False),
        sa.CheckConstraint(
            "weight_kg >= 2 AND weight_kg <= 300", name="ck_weight_history_weight_range"
        ),
        sa.ForeignKeyConstraint(["profile_id"], ["profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_weight_history_profile_id"), "weight_history", ["profile_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_weight_history_profile_id"), table_name="weight_history")
    op.drop_table("weight_history")
    op.drop_index(op.f("ix_profiles_user_id"), table_name="profiles")
    op.drop_table("profiles")
