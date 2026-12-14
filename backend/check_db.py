
import sqlite3
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent

db_path = BASE_DIR / "sdo_test.db"

if not db_path.exists():
    print("ОШИБКА: файл базы данных не найден!")
    raise SystemExit(1)

connection = sqlite3.connect(db_path)
cursor = connection.cursor()

print("База данных найдена:", db_path.resolve())

# Получаем список таблиц
cursor.execute("""
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
    AND name NOT LIKE 'sqlite_%'
    ORDER BY name
""")

tables = cursor.fetchall()

print("\nТаблицы в базе данных:")

for (table_name,) in tables:
    cursor.execute(f'SELECT COUNT(*) FROM "{table_name}"')
    count = cursor.fetchone()[0]
    print(f"- {table_name}: {count} записей")

# Проверяем внешние ключи
cursor.execute("PRAGMA foreign_key_check")
errors = cursor.fetchall()

if errors:
    print("\nОШИБКА: обнаружены нарушения внешних ключей:")
    for error in errors:
        print(error)
else:
    print("\nПроверка внешних ключей пройдена!")

connection.close()
