"""Metadata required by the Figma task, event and notification components."""
from alembic import op
import sqlalchemy as sa
revision = "f193_audit_metadata"
down_revision = "f192_figma_contract"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("tasks", sa.Column("assignment_title", sa.String(200), nullable=True))
    op.add_column("tasks", sa.Column("work_type", sa.String(30), nullable=True))
    op.add_column("notifications", sa.Column("kind", sa.String(30), nullable=True))
    op.add_column("academic_events", sa.Column("ends_at", sa.DateTime(), nullable=True))

def downgrade():
    for table, names in [("tasks", ("assignment_title", "work_type")), ("notifications", ("kind",)), ("academic_events", ("ends_at",))]:
        with op.batch_alter_table(table) as batch:
            for name in names:
                batch.drop_column(name)
