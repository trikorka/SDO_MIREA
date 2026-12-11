
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.connection import Base


# 1. Роли пользователей
class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(
        String(30), unique=True
    )


# 2. Учебные группы
class Group(Base):
    __tablename__ = "groups"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(
        String(50), unique=True
    )


# 3. Пользователи
class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(
        String(50), unique=True, index=True
    )
    full_name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))

    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id")
    )

    group_id: Mapped[int | None] = mapped_column(
        ForeignKey("groups.id"), nullable=True
    )


# 4. Учебные дисциплины
class Discipline(Base):
    __tablename__ = "disciplines"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(
        String(100), unique=True
    )
    description: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    teacher_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )


# 5. Связь групп с дисциплинами
class GroupDiscipline(Base):
    __tablename__ = "group_disciplines"

    __table_args__ = (
        UniqueConstraint(
            "group_id",
            "discipline_id",
            name="uq_group_discipline"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    group_id: Mapped[int] = mapped_column(
        ForeignKey("groups.id")
    )

    discipline_id: Mapped[int] = mapped_column(
        ForeignKey("disciplines.id")
    )


# 6. Задания
class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)

    discipline_id: Mapped[int] = mapped_column(
        ForeignKey("disciplines.id")
    )

    title: Mapped[str] = mapped_column(String(150))
    description: Mapped[str] = mapped_column(Text)

    deadline: Mapped[datetime] = mapped_column(DateTime)
    display_order: Mapped[int] = mapped_column(Integer)


# 7. Отправленные работы
class Submission(Base):
    __tablename__ = "submissions"

    __table_args__ = (
        UniqueConstraint(
            "task_id",
            "student_id",
            name="uq_task_student_submission"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    task_id: Mapped[int] = mapped_column(
        ForeignKey("tasks.id")
    )

    student_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    file_name: Mapped[str] = mapped_column(String(200))
    file_path: Mapped[str] = mapped_column(String(500))

    submitted_at: Mapped[datetime] = mapped_column(DateTime)

    review_status: Mapped[str] = mapped_column(
        String(30), default="submitted"
    )


# 8. Оценки
class Grade(Base):
    __tablename__ = "grades"

    id: Mapped[int] = mapped_column(primary_key=True)

    submission_id: Mapped[int] = mapped_column(
        ForeignKey("submissions.id"),
        unique=True
    )

    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    score: Mapped[float] = mapped_column(Float)
    comment: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    graded_at: Mapped[datetime] = mapped_column(DateTime)


# 9. Занятия
class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[int] = mapped_column(primary_key=True)

    discipline_id: Mapped[int] = mapped_column(
        ForeignKey("disciplines.id")
    )

    group_id: Mapped[int] = mapped_column(
        ForeignKey("groups.id")
    )

    starts_at: Mapped[datetime] = mapped_column(DateTime)
    topic: Mapped[str] = mapped_column(String(200))


# 10. Посещаемость
class Attendance(Base):
    __tablename__ = "attendance"

    __table_args__ = (
        UniqueConstraint(
            "lesson_id",
            "student_id",
            name="uq_lesson_student"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    lesson_id: Mapped[int] = mapped_column(
        ForeignKey("lessons.id")
    )

    student_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    status: Mapped[str] = mapped_column(String(30))


# 11. Уведомления
class Notification(Base):
    __tablename__ = "notifications"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "code",
            name="uq_user_notification_code"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    code: Mapped[str] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(150))
    message: Mapped[str] = mapped_column(Text)

    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now
    )


# 12. Настройки главной страницы
class DashboardSetting(Base):
    __tablename__ = "dashboard_settings"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "block_key",
            name="uq_user_dashboard_block"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id")
    )

    block_key: Mapped[str] = mapped_column(String(80))

    is_visible: Mapped[bool] = mapped_column(
        Boolean, default=True
    )

    position: Mapped[int] = mapped_column(Integer)
