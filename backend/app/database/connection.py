import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session
from collections.abc import Generator


# Корневая папка backend
BASE_DIR = Path(__file__).resolve().parents[2]

# Загружаем настройки из backend/.env
load_dotenv(BASE_DIR / ".env")

# Путь к базе по умолчанию
DEFAULT_DB_PATH = (
    BASE_DIR / "sdo_test.db"
).as_posix()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{DEFAULT_DB_PATH}"
)

# Относительные SQLite-пути привязываем к backend, независимо от cwd.
if DATABASE_URL.startswith("sqlite:///"):
    sqlite_path = DATABASE_URL.removeprefix("sqlite:///")
    if sqlite_path not in ("", ":memory:"):
        configured_path = Path(sqlite_path)
        if not configured_path.is_absolute():
            absolute_db_path = (BASE_DIR / configured_path).resolve()
            DATABASE_URL = f"sqlite:///{absolute_db_path.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False}
    if DATABASE_URL.startswith("sqlite")
    else {}
)


# Включаем поддержку внешних ключей SQLite
if DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False
)


class Base(DeclarativeBase):
    pass

# Получение сессии базы данных для API-запросов
def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()