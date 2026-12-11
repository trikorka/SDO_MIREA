
import pytest

from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.connection import Base

from app.models import (
    User,
    Discipline,
    Task,
    Submission,
    Lesson,
    Attendance,
    Notification,
    DashboardSetting
)

from app.seed.seed import seed_data, clear_database


@pytest.fixture
def db_session():
    """
    Создаёт отдельную временную БД для тестирования.
    """

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )

    Base.metadata.create_all(engine)

    TestingSession = sessionmaker(
        bind=engine,
        expire_on_commit=False
    )

    with TestingSession() as db:
        yield db

    engine.dispose()


def get_count(db, model):
    return db.scalar(
        select(func.count()).select_from(model)
    )


def test_seed_does_not_create_duplicates(db_session):
    # Первый запуск
    seed_data(db_session)
    db_session.commit()

    first_count = {
        "users": get_count(db_session, User),
        "disciplines": get_count(db_session, Discipline),
        "tasks": get_count(db_session, Task),
        "submissions": get_count(db_session, Submission),
        "lessons": get_count(db_session, Lesson),
        "attendance": get_count(db_session, Attendance),
        "notifications": get_count(db_session, Notification),
        "dashboard": get_count(db_session, DashboardSetting)
    }

    # Второй запуск
    seed_data(db_session)
    db_session.commit()

    second_count = {
        "users": get_count(db_session, User),
        "disciplines": get_count(db_session, Discipline),
        "tasks": get_count(db_session, Task),
        "submissions": get_count(db_session, Submission),
        "lessons": get_count(db_session, Lesson),
        "attendance": get_count(db_session, Attendance),
        "notifications": get_count(db_session, Notification),
        "dashboard": get_count(db_session, DashboardSetting)
    }

    assert first_count == second_count


def test_seed_can_be_reset(db_session):
    seed_data(db_session)
    db_session.commit()

    clear_database(db_session)
    db_session.commit()

    assert get_count(db_session, User) == 0
    assert get_count(db_session, Task) == 0
    assert get_count(db_session, Attendance) == 0

    seed_data(db_session)
    db_session.commit()

    assert get_count(db_session, User) > 0
    assert get_count(db_session, Task) > 0
    assert get_count(db_session, Attendance) > 0
