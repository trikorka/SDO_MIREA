"""Persist academic metadata and multiple attachments from Figma."""
from alembic import op
import sqlalchemy as sa
revision = "f192_figma_contract"
down_revision = "c91e4a7f2b01"
branch_labels = None
depends_on = None

COLUMNS = {
    "study_materials": [("category", sa.String(80))],
    "disciplines": [("department", sa.String(150)), ("assessment_type", sa.String(30)), ("academic_year", sa.String(20)), ("semester", sa.Integer()), ("semester_index", sa.Integer()), ("semester_count", sa.Integer()), ("brs_policy", sa.Text())],
    "tasks": [("passing_score", sa.Float()), ("examples_json", sa.Text())],
    "lessons": [("ends_at", sa.DateTime()), ("pair_number", sa.Integer()), ("lesson_type", sa.String(12)), ("room", sa.String(80))],
}

def upgrade():
    for table, columns in COLUMNS.items():
        for name, kind in columns:
            op.add_column(table, sa.Column(name, kind, nullable=True))
    op.add_column("tasks", sa.Column("category", sa.String(30), server_default="current", nullable=False))
    op.create_table("submission_attachments", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("submission_id", sa.Integer(), sa.ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False), sa.Column("attempt_number", sa.Integer(), nullable=False), sa.Column("file_name", sa.String(200), nullable=False), sa.Column("file_path", sa.String(500), nullable=False), sa.Column("size_bytes", sa.Integer(), nullable=False))
    op.create_index("ix_submission_attachments_submission_id", "submission_attachments", ["submission_id"])

def downgrade():
    op.drop_index("ix_submission_attachments_submission_id", table_name="submission_attachments")
    op.drop_table("submission_attachments")
    with op.batch_alter_table("tasks") as batch:
        batch.drop_column("category")
    for table, columns in COLUMNS.items():
        with op.batch_alter_table(table) as batch:
            for name, _ in reversed(columns):
                batch.drop_column(name)
