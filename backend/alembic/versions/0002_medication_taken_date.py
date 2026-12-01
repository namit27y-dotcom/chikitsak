"""Add medications.taken_date for daily dose-tracking reset

Revision ID: 0002_medication_taken_date
Revises: 0001_initial_schema
Create Date: 2026-12-01 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_medication_taken_date"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("medications", sa.Column("taken_date", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("medications", "taken_date")
