"""Baseline for the existing ISHARA AI database (no schema changes).

Revision ID: 20261112_01
Revises:

SAFETY NOTE
-----------
An earlier version of this file dropped and recreated the ``users`` table,
which would have permanently deleted every account. It has been neutralised.

The live database already contains the users table and the columns the
application expects, so this revision is now an empty baseline: running it
(or stamping it) records the starting point without touching any data.
"""

revision = "20261112_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Intentionally empty: the existing schema is the baseline.
    pass


def downgrade() -> None:
    # Intentionally empty: never drop the existing users table.
    pass
