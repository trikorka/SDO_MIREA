
"""Improve tasks teachers and indexes

Revision ID: 191f6345978b
Revises: cbc6f2e65817
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "191f6345978b"
down_revision: Union[str, Sequence[str], None] = "cbc6f2e65817"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Добавляем преподавателя к связи группы и дисциплины.
    # Batch mode необходим для корректной работы с SQLite.
    with op.batch_alter_table(
        "group_disciplines",
        recreate="always"
    ) as batch_op:
        batch_op.add_column(
            sa.Column("teacher_id", sa.Integer(), nullable=True)
        )
        batch_op.create_foreign_key(
            "fk_group_disciplines_teacher_id_users",
            "users",
            ["teacher_id"],
            ["id"]
        )

    # Переносим прежние назначения преподавателей
    # из disciplines.teacher_id в group_disciplines.teacher_id.
    op.execute("""
        UPDATE group_disciplines
        SET teacher_id = (
            SELECT teacher_id
            FROM disciplines
            WHERE disciplines.id = group_disciplines.discipline_id
        )
        WHERE teacher_id IS NULL
    """)

    # Индексы существующих таблиц.
    op.create_index(
        "ix_attendance_student_id",
        "attendance",
        ["student_id"]
    )
    op.create_index(
        "ix_disciplines_teacher_id",
        "disciplines",
        ["teacher_id"]
    )
    op.create_index(
        "ix_grades_teacher_id",
        "grades",
        ["teacher_id"]
    )

    op.create_index(
        "ix_group_disciplines_discipline_id",
        "group_disciplines",
        ["discipline_id"]
    )
    op.create_index(
        "ix_group_disciplines_teacher_id",
        "group_disciplines",
        ["teacher_id"]
    )

    op.create_index(
        "ix_lessons_discipline_id",
        "lessons",
        ["discipline_id"]
    )
    op.create_index(
        "ix_lessons_group_id",
        "lessons",
        ["group_id"]
    )
    op.create_index(
        "ix_lessons_starts_at",
        "lessons",
        ["starts_at"]
    )

    op.create_index(
        "ix_notifications_created_at",
        "notifications",
        ["created_at"]
    )
    op.create_index(
        "ix_notifications_user_id",
        "notifications",
        ["user_id"]
    )

    op.create_index(
        "ix_submissions_review_status",
        "submissions",
        ["review_status"]
    )
    op.create_index(
        "ix_submissions_student_id",
        "submissions",
        ["student_id"]
    )

    # Добавляем максимальный балл.
    # Существующие задания получат 100 баллов.
    op.add_column(
        "tasks",
        sa.Column(
            "max_score",
            sa.Float(),
            nullable=False,
            server_default="100.0"
        )
    )

    op.create_index(
        "ix_tasks_deadline",
        "tasks",
        ["deadline"]
    )
    op.create_index(
        "ix_tasks_discipline_id",
        "tasks",
        ["discipline_id"]
    )

    op.create_index(
        "ix_users_group_id",
        "users",
        ["group_id"]
    )
    op.create_index(
        "ix_users_role_id",
        "users",
        ["role_id"]
    )


def downgrade() -> None:
    # Удаляем индексы.
    op.drop_index("ix_users_role_id", table_name="users")
    op.drop_index("ix_users_group_id", table_name="users")

    op.drop_index("ix_tasks_discipline_id", table_name="tasks")
    op.drop_index("ix_tasks_deadline", table_name="tasks")

    op.drop_column("tasks", "max_score")

    op.drop_index(
        "ix_submissions_student_id",
        table_name="submissions"
    )
    op.drop_index(
        "ix_submissions_review_status",
        table_name="submissions"
    )

    op.drop_index(
        "ix_notifications_user_id",
        table_name="notifications"
    )
    op.drop_index(
        "ix_notifications_created_at",
        table_name="notifications"
    )

    op.drop_index(
        "ix_lessons_starts_at",
        table_name="lessons"
    )
    op.drop_index(
        "ix_lessons_group_id",
        table_name="lessons"
    )
    op.drop_index(
        "ix_lessons_discipline_id",
        table_name="lessons"
    )

    op.drop_index(
        "ix_group_disciplines_teacher_id",
        table_name="group_disciplines"
    )
    op.drop_index(
        "ix_group_disciplines_discipline_id",
        table_name="group_disciplines"
    )

    # Удаляем внешний ключ и колонку в SQLite через batch mode.
    with op.batch_alter_table(
        "group_disciplines",
        recreate="always"
    ) as batch_op:
        batch_op.drop_constraint(
            "fk_group_disciplines_teacher_id_users",
            type_="foreignkey"
        )
        batch_op.drop_column("teacher_id")

    op.drop_index(
        "ix_grades_teacher_id",
        table_name="grades"
    )
    op.drop_index(
        "ix_disciplines_teacher_id",
        table_name="disciplines"
    )
    op.drop_index(
        "ix_attendance_student_id",
        table_name="attendance"
    )
