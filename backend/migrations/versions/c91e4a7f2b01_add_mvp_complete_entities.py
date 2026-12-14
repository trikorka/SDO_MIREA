"""Add text answers, submission attempts, comments, study materials, and academic events.

Revision ID: c91e4a7f2b01
Revises: b52d7f0a91c4
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c91e4a7f2b01"
down_revision: Union[str, Sequence[str], None] = "b52d7f0a91c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("submissions") as batch_op:
        batch_op.alter_column("file_name", existing_type=sa.String(length=200), nullable=True)
        batch_op.alter_column("file_path", existing_type=sa.String(length=500), nullable=True)
        batch_op.add_column(sa.Column("text_answer", sa.Text(), nullable=True))
        batch_op.add_column(
            sa.Column("attempt_number", sa.Integer(), nullable=False, server_default="1")
        )

    op.create_table(
        "submission_attempts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "submission_id",
            sa.Integer(),
            sa.ForeignKey("submissions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("attempt_number", sa.Integer(), nullable=False),
        sa.Column("text_answer", sa.Text(), nullable=True),
        sa.Column("file_name", sa.String(length=200), nullable=True),
        sa.Column("file_path", sa.String(length=500), nullable=True),
        sa.Column("submitted_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint(
            "submission_id", "attempt_number", name="uq_submission_attempt_number"
        ),
    )
    op.create_index(
        "ix_submission_attempts_submission_id", "submission_attempts", ["submission_id"]
    )

    op.create_table(
        "submission_comments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "submission_id",
            sa.Integer(),
            sa.ForeignKey("submissions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("author_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index(
        "ix_submission_comments_submission_id", "submission_comments", ["submission_id"]
    )
    op.create_index(
        "ix_submission_comments_author_id", "submission_comments", ["author_id"]
    )
    op.create_index(
        "ix_submission_comments_created_at", "submission_comments", ["created_at"]
    )

    op.create_table(
        "study_materials",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "discipline_id", sa.Integer(), sa.ForeignKey("disciplines.id"), nullable=False
        ),
        sa.Column(
            "uploaded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("file_name", sa.String(length=200), nullable=True),
        sa.Column("file_path", sa.String(length=500), nullable=True),
        sa.Column("external_url", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_study_materials_discipline_id", "study_materials", ["discipline_id"])
    op.create_index("ix_study_materials_uploaded_by_id", "study_materials", ["uploaded_by_id"])
    op.create_index("ix_study_materials_created_at", "study_materials", ["created_at"])

    op.create_table(
        "academic_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "event_type", sa.String(length=50), nullable=False, server_default="general"
        ),
        sa.Column("starts_at", sa.DateTime(), nullable=False),
        sa.Column("location", sa.String(length=200), nullable=True),
        sa.Column(
            "discipline_id", sa.Integer(), sa.ForeignKey("disciplines.id"), nullable=True
        ),
        sa.Column("group_id", sa.Integer(), sa.ForeignKey("groups.id"), nullable=True),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_academic_events_starts_at", "academic_events", ["starts_at"])
    op.create_index("ix_academic_events_discipline_id", "academic_events", ["discipline_id"])
    op.create_index("ix_academic_events_group_id", "academic_events", ["group_id"])
    op.create_index("ix_academic_events_created_by_id", "academic_events", ["created_by_id"])


def downgrade() -> None:
    op.drop_index("ix_academic_events_created_by_id", table_name="academic_events")
    op.drop_index("ix_academic_events_group_id", table_name="academic_events")
    op.drop_index("ix_academic_events_discipline_id", table_name="academic_events")
    op.drop_index("ix_academic_events_starts_at", table_name="academic_events")
    op.drop_table("academic_events")

    op.drop_index("ix_study_materials_created_at", table_name="study_materials")
    op.drop_index("ix_study_materials_uploaded_by_id", table_name="study_materials")
    op.drop_index("ix_study_materials_discipline_id", table_name="study_materials")
    op.drop_table("study_materials")

    op.drop_index("ix_submission_comments_created_at", table_name="submission_comments")
    op.drop_index("ix_submission_comments_author_id", table_name="submission_comments")
    op.drop_index("ix_submission_comments_submission_id", table_name="submission_comments")
    op.drop_table("submission_comments")

    op.drop_index("ix_submission_attempts_submission_id", table_name="submission_attempts")
    op.drop_table("submission_attempts")

    with op.batch_alter_table("submissions") as batch_op:
        batch_op.drop_column("attempt_number")
        batch_op.drop_column("text_answer")
        batch_op.alter_column("file_path", existing_type=sa.String(length=500), nullable=False)
        batch_op.alter_column("file_name", existing_type=sa.String(length=200), nullable=False)
