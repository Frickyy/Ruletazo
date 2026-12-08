"""Nombres, descripciones e íconos de los logros de cada juego, guardados para no pedírselos a
Steam cada vez que alguien abre los logros de la tarjeta.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "achievement_schemas",
        sa.Column("appid", sa.Integer(), primary_key=True),
        sa.Column("achievements", sa.JSON(), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("achievement_schemas")
