# backend/alembic/versions/0006_compat_tables.py — DB-6.1.6, FR-4.5.11, FR-4.11.8–4.11.10
"""Faz 7 tabloları: compat_rules ve compat_results

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-07

DB-6.1.6: (rule_key, version) benzersiz; eski sürümler silinmez, pasif yapılır.
FR-4.11.9 / NFR-5.2.7: created_by ≠ approved_by CHECK; onaysız kural etkin olamaz.
FR-4.11.8: kaynak boş olamaz (CHECK).
FR-4.1.15: compat_results.profile_id ON DELETE CASCADE.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_LEVELS = ("UYGUN", "DIKKAT", "UYGUN_DEGIL")


def upgrade() -> None:
    op.create_table(
        "compat_rules",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("rule_key", sa.String(length=100), nullable=False),
        sa.Column(
            "kind",
            sa.Enum("ALERJI", "KRONIK_HASTALIK", "ILAC", name="compat_rule_kind",
                    native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column("condition", sa.String(length=200), nullable=False),
        sa.Column("matched_ingredient", sa.Text(), nullable=False),
        sa.Column(
            "result_level",
            sa.Enum(*_LEVELS, name="compat_result_level", native_enum=False, length=16),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("source", sa.String(length=500), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "status",
            sa.Enum("ONAY_BEKLIYOR", "AKTIF", "PASIF", name="compat_rule_status",
                    native_enum=False, length=16),
            nullable=False,
            server_default="ONAY_BEKLIYOR",
        ),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("approved_by", sa.Integer(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["approved_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("rule_key", "version", name="uq_compat_rules_key_version"),
        sa.CheckConstraint(
            "approved_by IS NULL OR created_by IS NULL OR created_by <> approved_by",
            name="ck_compat_rules_four_eyes",
        ),
        sa.CheckConstraint("length(trim(source)) > 0", name="ck_compat_rules_source_required"),
        sa.CheckConstraint(
            "active = false OR approved_by IS NOT NULL", name="ck_compat_rules_active_approved"
        ),
    )
    op.create_index(op.f("ix_compat_rules_rule_key"), "compat_rules", ["rule_key"])
    op.create_index(op.f("ix_compat_rules_active"), "compat_rules", ["active"])

    op.create_table(
        "compat_results",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("profile_id", sa.Integer(), nullable=False),
        sa.Column("scan_id", sa.String(length=32), nullable=False),
        sa.Column(
            "subject_type",
            sa.Enum("URUN", "FIS_SATIRI", "YEMEK", "TARIF", name="compat_subject_type",
                    native_enum=False, length=16),
            nullable=False,
        ),
        sa.Column("subject_id", sa.Integer(), nullable=True),
        sa.Column("subject_name", sa.String(length=200), nullable=True),
        sa.Column(
            "result",
            sa.Enum(*_LEVELS, name="compat_result_value", native_enum=False, length=16),
            nullable=False,
        ),
        sa.Column("reasons", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'[]'::jsonb")),
        sa.Column("rule_versions", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
        sa.ForeignKeyConstraint(["profile_id"], ["profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_compat_results_profile_id"), "compat_results", ["profile_id"])
    op.create_index(op.f("ix_compat_results_scan_id"), "compat_results", ["scan_id"])
    op.create_index(op.f("ix_compat_results_subject_id"), "compat_results", ["subject_id"])
    op.create_index(op.f("ix_compat_results_created_at"), "compat_results", ["created_at"])


def downgrade() -> None:
    op.drop_table("compat_results")
    op.drop_table("compat_rules")
