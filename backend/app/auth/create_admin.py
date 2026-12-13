from getpass import getpass

from sqlalchemy import select

from app.auth.security import get_jwt_secret, hash_password
from app.database.connection import SessionLocal
from app.models import Role, User


def main() -> None:
    # Проверяем секрет до создания учётной записи, чтобы администратор
    # не оказался заблокирован из-за отсутствующей настройки JWT.
    get_jwt_secret()

    username = input("Логин администратора: ").strip()
    full_name = input("ФИО администратора: ").strip()
    if not 3 <= len(username) <= 50:
        raise SystemExit("Логин должен содержать от 3 до 50 символов.")
    if not 2 <= len(full_name) <= 100:
        raise SystemExit("ФИО должно содержать от 2 до 100 символов.")

    password = getpass("Пароль (не менее 10 символов): ")
    confirmation = getpass("Повторите пароль: ")
    if len(password) < 10:
        raise SystemExit("Пароль должен содержать не менее 10 символов.")
    if password != confirmation:
        raise SystemExit("Пароли не совпадают.")

    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.username == username))
        if existing is not None:
            raise SystemExit("Пользователь с таким логином уже существует.")

        role = db.scalar(select(Role).where(Role.name == "admin"))
        if role is None:
            role = Role(name="admin")
            db.add(role)
            db.flush()

        admin = User(
            username=username,
            full_name=full_name,
            password_hash=hash_password(password),
            role_id=role.id,
            group_id=None,
        )
        db.add(admin)
        db.commit()

    print(f"Администратор {username!r} успешно создан.")


if __name__ == "__main__":
    main()
