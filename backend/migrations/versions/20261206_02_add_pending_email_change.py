"""Add pending email-change columns to users (additive, nullable).

Revision ID: 20261206_02
Revises: 20261112_01

Adds three NULLABLE columns. Existing rows and data are not modified.
Each column is only added if it does not already exist.
"""
from alembic import op
import sqlalchemy as sa

revision = "20261206_02"
down_revision = "20261112_01"
branch_labels = None
depends_on = None

NEW_COLUMNS = (
    ("pending_email", sa.String(length=254)),
    ("pending_email_token_hash", sa.String(length=255)),
    ("pending_email_token_expires", sa.DateTime(timezone=True)),
)


def _existing_columns() -> set[str]:
    inspector = sa.inspect(op.get_bind())
    return {column["name"] for column in inspector.get_columns("users")}


def upgrade() -> None:
    existing = _existing_columns()
    for name, column_type in NEW_COLUMNS:
        if name not in existing:
            op.add_column("users", sa.Column(name, column_type, nullable=True))


def downgrade() -> None:
    # Removes only the three columns added above (pending email requests).
    existing = _existing_columns()
    for name, _ in reversed(NEW_COLUMNS):
        if name in existing:
            op.drop_column("users", name)
