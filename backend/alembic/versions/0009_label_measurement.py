# backend/alembic/versions/0009_label_measurement.py
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade() -> None:
    op.add_column("products", sa.Column("nutrition", sa.JSON().with_variant(JSONB(), "postgresql")))
    op.add_column("profiles", sa.Column("measured_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    op.drop_column("profiles", "measured_at")
    op.drop_column("products", "nutrition")
