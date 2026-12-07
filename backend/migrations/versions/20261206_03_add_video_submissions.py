"""Add video_submissions and video_access_log tables (additive).

Revision ID: 20261206_03
Revises: 20261206_02

Creates two NEW tables only. Existing tables and data are not touched.
Each table is created only if it does not already exist (the app's
create_all may have created it first).
"""
from alembic import op
import sqlalchemy as sa

revision = "20261206_03"
down_revision = "20261206_02"
branch_labels = None
depends_on = None


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    existing = _tables()
    if "video_submissions" not in existing:
        op.create_table(
            "video_submissions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("file_key", sa.String(length=200), nullable=False, unique=True),
            sa.Column("file_ext", sa.String(length=10), nullable=False),
            sa.Column("size_bytes", sa.BigInteger(), nullable=False),
            sa.Column("duration_seconds", sa.Float(), nullable=True),
            sa.Column("width", sa.Integer(), nullable=True),
            sa.Column("height", sa.Integer(), nullable=True),
            sa.Column("quality_score", sa.Float(), nullable=True),
            sa.Column("quality_check", sa.JSON(), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="accepted"),
            sa.Column("source", sa.String(length=20), nullable=False),
            sa.Column("original_filename", sa.String(length=255), nullable=True),
            sa.Column("consent_given", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("consent_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.CheckConstraint("status IN ('accepted', 'under_review', 'approved', 'rejected')",
                               name="ck_video_submissions_status"),
            sa.CheckConstraint("source IN ('camera', 'upload')", name="ck_video_submissions_source"),
        )
        op.create_index("ix_video_submissions_id", "video_submissions", ["id"])
        op.create_index("ix_video_submissions_user_id", "video_submissions", ["user_id"])
        op.create_index("ix_video_submissions_status", "video_submissions", ["status"])
        op.create_index("ix_video_submissions_created_at", "video_submissions", ["created_at"])

    if "video_access_log" not in existing:
        op.create_table(
            "video_access_log",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("submission_id", sa.Integer(),
                      sa.ForeignKey("video_submissions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("actor_role", sa.String(length=20), nullable=True),
            sa.Column("action", sa.String(length=30), nullable=False),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_video_access_log_id", "video_access_log", ["id"])
        op.create_index("ix_video_access_log_submission_id", "video_access_log", ["submission_id"])
        op.create_index("ix_video_access_log_actor_id", "video_access_log", ["actor_id"])
        op.create_index("ix_video_access_log_created_at", "video_access_log", ["created_at"])


def downgrade() -> None:
    # Drops ONLY the two tables added above (their rows are video metadata
    # and audit entries). Back up first if you need them.
    existing = _tables()
    if "video_access_log" in existing:
        op.drop_table("video_access_log")
    if "video_submissions" in existing:
        op.drop_table("video_submissions")
