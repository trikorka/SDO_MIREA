"""Add token version for logout and indexes for MVP access queries.

Revision ID: b52d7f0a91c4
Revises: 4a79c2e1f6b3
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b52d7f0a91c4"
down_revision: Union[str, Sequence[str], None] = "4a79c2e1f6b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_group_disciplines_group_id", "group_disciplines", ["group_id"])
    op.create_index("ix_submissions_task_id", "submissions", ["task_id"])
    op.create_index("ix_attendance_lesson_id", "attendance", ["lesson_id"])
    op.add_column(
        "dashboard_settings",
        sa.Column("settings_json", sa.Text(), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_index("ix_attendance_lesson_id", table_name="attendance")
    op.drop_index("ix_submissions_task_id", table_name="submissions")
    op.drop_index("ix_group_disciplines_group_id", table_name="group_disciplines")
    op.drop_column("dashboard_settings", "settings_json")
    op.drop_column("users", "token_version")
