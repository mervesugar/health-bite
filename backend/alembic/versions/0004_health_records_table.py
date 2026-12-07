# backend/alembic/versions/0004_health_records_table.py — FR-4.2.3–4.2.9, NFR-5.3.8, DB-6.1.2, DB-6.1.5, DB-6.1.9
"""Faz 4 tablosu: health_records (AES-256-GCM şifreli sağlık kayıtları)

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-07

DB-6.1.2: profile_id FK + ON DELETE CASCADE ile referans bütünlüğü korunur.
DB-6.1.5 / NFR-5.3.8: value_encrypted sütunu BYTEA (LargeBinary) olarak şifreli
saklanır; düz metin DB'ye yazılmaz.
DB-6.1.9: zaman damgaları timestamptz (UTC).
DB-6.1.10: DDL, migrator rolüyle bu betik üzerinden uygulanır.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "health_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("profile_id", sa.Integer(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "ALERJI",
                "KRONIK_HASTALIK",
                "ILAC",
                name="health_record_kind",
                native_enum=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("value_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column(
            "source",
            sa.Enum(
                "SABLON",
                "ELLE",
                name="health_record_source",
                native_enum=False,
                length=16,
            ),
            nullable=False,
            server_default="ELLE",
        ),
        sa.Column("has_rule", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["profile_id"], ["profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_health_records_profile_id"), "health_records", ["profile_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_health_records_profile_id"), table_name="health_records")
    op.drop_table("health_records")
