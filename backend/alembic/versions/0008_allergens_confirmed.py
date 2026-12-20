# backend/alembic/versions/0008_allergens_confirmed.py — FR-4.5.3
import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"


def upgrade() -> None:
    op.add_column("products", sa.Column("allergens_confirmed", sa.Boolean(),
                                      nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("products", "allergens_confirmed")
