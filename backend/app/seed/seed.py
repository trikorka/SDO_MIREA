
import argparse
import json
import os
import secrets
from datetime import datetime, date, time, timedelta
from pathlib import Path

from pwdlib import PasswordHash
from sqlalchemy import select, delete

from app.database.connection import SessionLocal
from app.models import (
    Role,
    Group,
    User,
    Discipline,
    GroupDiscipline,
    Task,
    Submission,
    Grade,
    Lesson,
    Attendance,
    Notification,
    DashboardSetting,
    Invitation,
    AcademicEvent,
    StudyMaterial,
    SubmissionAttempt,
    SubmissionAttachment,
    SubmissionComment,
)


password_hasher = PasswordHash.recommended()

SEED_FILES_DIR = Path(__file__).resolve().parent / "files"


def get_or_create(db, model, lookup, defaults=None):
    """
    Находит существующую запись или создаёт новую.

    Если запись уже есть, обновляет её подготовленные поля.
    """

    defaults = defaults or {}

    obj = db.scalar(
        select(model).filter_by(**lookup)
    )

    if obj is None:
        obj = model(**lookup, **defaults)
        db.add(obj)
        db.flush()
    else:
        for key, value in defaults.items():
            setattr(obj, key, value)

    return obj


def ensure_user(
    db,
    username,
    full_name,
    password: str | None,
    role_id,
    group_id=None
):
    """
    Создаёт пользователя, если его ещё нет.
    Пароль сохраняется только в виде хеша.
    """

    user = db.scalar(
        select(User).where(User.username == username)
    )

    if user is None:
        if not password:
            password = secrets.token_urlsafe(18)
            print(
                f"Создан тестовый аккаунт {username}. "
                f"Временный пароль (сохраните его сейчас): {password}"
            )
        user = User(
            username=username,
            full_name=full_name,
            password_hash=password_hasher.hash(password),
            role_id=role_id,
            group_id=group_id
        )
        db.add(user)
        db.flush()
    else:
        user.full_name = full_name
        user.role_id = role_id
        user.group_id = group_id

    return user


def prepare_files():
    """
    Создаёт тестовые файлы, если их ещё нет.
    """

    SEED_FILES_DIR.mkdir(parents=True, exist_ok=True)

    files = {
        "lab1.txt": "Тестовая лабораторная работа №1.",
        "lab2.txt": "Тестовая лабораторная работа №2."
    }

    for filename, content in files.items():
        path = SEED_FILES_DIR / filename

        if not path.exists():
            path.write_text(content, encoding="utf-8")


def seed_data(db):
    """
    Заполняет базу данными для пяти историй MVP.
    """

    # 1. Создание ролей
    student_role = get_or_create(
        db,
        Role,
        {"name": "student"}
    )

    teacher_role = get_or_create(
        db,
        Role,
        {"name": "teacher"}
    )

    # 2. Создание учебных групп
    group_1 = get_or_create(
        db,
        Group,
        {"name": "ИС-01"}
    )

    group_2 = get_or_create(
        db,
        Group,
        {"name": "ИС-02"}
    )

    # 3. Создание пользователей
    teacher_1 = ensure_user(
        db,
        "teacher1",
        "Иванов Иван Иванович",
        os.getenv("SEED_TEACHER_PASSWORD"),
        teacher_role.id
    )

    teacher_2 = ensure_user(
        db,
        "teacher2",
        "Петров Пётр Петрович",
        os.getenv("SEED_TEACHER_PASSWORD"),
        teacher_role.id
    )

    student_1 = ensure_user(
        db,
        "student1",
        "Сидоров Алексей Олегович",
        os.getenv("SEED_STUDENT_PASSWORD"),
        student_role.id,
        group_1.id
    )

    student_2 = ensure_user(
        db,
        "student2",
        "Смирнова Анна Сергеевна",
        os.getenv("SEED_STUDENT_PASSWORD"),
        student_role.id,
        group_1.id
    )

    student_3 = ensure_user(
        db,
        "student3",
        "Кузнецов Максим Андреевич",
        os.getenv("SEED_STUDENT_PASSWORD"),
        student_role.id,
        group_2.id
    )

    student_4 = ensure_user(
        db,
        "student4",
        "Волкова Мария Александровна",
        os.getenv("SEED_STUDENT_PASSWORD"),
        student_role.id,
        group_2.id
    )

    # 4. Создание дисциплин
    programming = get_or_create(
        db,
        Discipline,
        {"name": "Программирование"},
        {
            "description": "Основы программирования",
            "teacher_id": teacher_1.id
        }
    )

    databases = get_or_create(
        db,
        Discipline,
        {"name": "Базы данных"},
        {
            "description": "Работа с базами данных",
            "teacher_id": teacher_2.id
        }
    )

    mathematics = get_or_create(
        db,
        Discipline,
        {"name": "Математика"},
        {
            "description": "Математический анализ",
            "teacher_id": teacher_1.id
        }
    )

    # Demo metadata, not imported university records.
    for disc, department, assessment in [(programming, "Кафедра программной инженерии", "Экзамен"), (databases, "Кафедра программной инженерии", "Зачёт"), (mathematics, "Кафедра высшей математики", "Экзамен")]:
        disc.department = department
        disc.assessment_type = assessment
        disc.academic_year = f"{date.today().year}/{str(date.today().year+1)[-2:]}"
        disc.semester = 5
        disc.semester_index = 1
        disc.semester_count = 1
        disc.brs_policy = json.dumps({"attendance":20,"employment":5,"achievements":10,"extra":10,"threshold":40})

    # 5. Связываем группы и дисциплины
    group_discipline_data = [
        (group_1, programming),
        (group_1, databases),
        (group_1, mathematics),
        (group_2, programming),
        (group_2, databases)
    ]

    for group, discipline in group_discipline_data:
        get_or_create(
            db,
            GroupDiscipline,
            {
                "group_id": group.id,
                "discipline_id": discipline.id
            }
        )


    # 6. Создание заданий
    today = date.today()

    task_1 = get_or_create(
        db,
        Task,
        {
            "discipline_id": programming.id,
            "title": "Лабораторная работа №1"
        },
        {
            "description": "Основы Python",
            "deadline": datetime.combine(
                today - timedelta(days=3),
                time(23, 59)
            ),
            "display_order": 1
        }
    )

    task_2 = get_or_create(
        db,
        Task,
        {
            "discipline_id": programming.id,
            "title": "Лабораторная работа №2"
        },
        {
            "description": "Работа со списками",
            "deadline": datetime.combine(
                today + timedelta(days=1),
                time(23, 59)
            ),
            "display_order": 2
        }
    )

    task_3 = get_or_create(
        db,
        Task,
        {
            "discipline_id": programming.id,
            "title": "Курсовой проект"
        },
        {
            "description": "Разработка небольшого приложения",
            "deadline": datetime.combine(
                today + timedelta(days=7),
                time(23, 59)
            ),
            "display_order": 3
        }
    )

    task_4 = get_or_create(
        db,
        Task,
        {
            "discipline_id": databases.id,
            "title": "Лабораторная работа по SQL"
        },
        {
            "description": "Основы SQL",
            "deadline": datetime.combine(
                today + timedelta(days=2),
                time(23, 59)
            ),
            "display_order": 1
        }
    )


    task_1.category = "current"
    task_2.category = "current"
    task_3.category = "semester"
    task_4.category = "current"

    # 7. Создание отправленных работ
    submission_1 = get_or_create(
        db,
        Submission,
        {
            "task_id": task_1.id,
            "student_id": student_1.id
        },
        {
            "file_name": "lab1.txt",
            "file_path": "app/seed/files/lab1.txt",
            "submitted_at": datetime.combine(
                today - timedelta(days=4),
                time(12, 0)
            ),
            "review_status": "reviewed"
        }
    )

    submission_2 = get_or_create(
        db,
        Submission,
        {
            "task_id": task_1.id,
            "student_id": student_2.id
        },
        {
            "file_name": "lab1.txt",
            "file_path": "app/seed/files/lab1.txt",
            "submitted_at": datetime.combine(
                today - timedelta(days=3),
                time(15, 0)
            ),
            "review_status": "in_review"
        }
    )

    submission_3 = get_or_create(
        db,
        Submission,
        {
            "task_id": task_2.id,
            "student_id": student_3.id
        },
        {
            "file_name": "lab2.txt",
            "file_path": "app/seed/files/lab2.txt",
            "submitted_at": datetime.now(),
            "review_status": "revision_requested"
        }
    )


    # 8. Оценки
    get_or_create(
        db,
        Grade,
        {"submission_id": submission_1.id},
        {
            "teacher_id": teacher_1.id,
            "score": 90,
            "comment": "Хорошая работа",
            "graded_at": datetime.now()
        }
    )

    get_or_create(
        db,
        Grade,
        {"submission_id": submission_3.id},
        {
            "teacher_id": teacher_1.id,
            "score": 45,
            "comment": "Необходимо исправить ошибки",
            "graded_at": datetime.now()
        }
    )


    # 9. Занятия
    lesson_1 = get_or_create(
        db,
        Lesson,
        {
            "discipline_id": programming.id,
            "group_id": group_1.id,
            "starts_at": datetime.combine(
                today - timedelta(days=14),
                time(10, 0)
            )
        },
        {"topic": "Введение в Python"}
    )

    lesson_2 = get_or_create(
        db,
        Lesson,
        {
            "discipline_id": programming.id,
            "group_id": group_1.id,
            "starts_at": datetime.combine(
                today - timedelta(days=7),
                time(10, 0)
            )
        },
        {"topic": "Типы данных"}
    )

    lesson_3 = get_or_create(
        db,
        Lesson,
        {
            "discipline_id": programming.id,
            "group_id": group_1.id,
            "starts_at": datetime.combine(
                today + timedelta(days=3),
                time(10, 0)
            )
        },
        {"topic": "Работа со списками"}
    )



    for lesson, number, kind, room in [(lesson_1, 2, "ЛК", "Г-206"), (lesson_2, 2, "ПР", "Д-124"), (lesson_3, 2, "ПР", "Д-124")]:
        lesson.ends_at = lesson.starts_at + timedelta(minutes=90)
        lesson.pair_number = number
        lesson.lesson_type = kind
        lesson.room = room

    # 10. Посещаемость
    attendance_data = [
        (lesson_1, student_1, "present"),
        (lesson_1, student_2, "absent"),
        (lesson_2, student_1, "present"),
        (lesson_2, student_2, "present")
    ]

    for lesson, student, status in attendance_data:
        get_or_create(
            db,
            Attendance,
            {
                "lesson_id": lesson.id,
                "student_id": student.id
            },
            {"status": status}
        )



    # 11. Уведомления
    notification_data = [
        {
            "user_id": student_1.id,
            "code": "deadline_lab2",
            "title": "Приближается срок сдачи",
            "message": "Скоро заканчивается срок сдачи лабораторной №2.",
            "is_read": False,
            "created_at": datetime.now()
        },
        {
            "user_id": student_2.id,
            "code": "grade_lab1",
            "title": "Работа проверена",
            "message": "Преподаватель проверил вашу работу.",
            "is_read": False,
            "created_at": datetime.now()
        },
        {
            "user_id": student_3.id,
            "code": "revision_lab2",
            "title": "Работу необходимо исправить",
            "message": "Преподаватель оставил замечания.",
            "is_read": False,
            "created_at": datetime.now()
        }
    ]

    for item in notification_data:
        lookup = {
            "user_id": item["user_id"],
            "code": item["code"]
        }

        defaults = {
            key: value
            for key, value in item.items()
            if key not in lookup
        }

        get_or_create(
            db,
            Notification,
            lookup,
            defaults
        )



    # 12. Настройки главной страницы
    # Figma dashboard defaults; leave existing personal settings intact.
    from app.routers.dashboard import DEFAULT_SETTINGS
    dashboard_data = [
        (user, key, visible, position)
        for user in (student_1, student_2, student_3)
        for key, visible, position in DEFAULT_SETTINGS
    ]

    for user, block_key, visible, position in dashboard_data:
        existing = db.scalar(select(DashboardSetting).where(
            DashboardSetting.user_id == user.id,
            DashboardSetting.block_key == block_key,
        ))
        if existing is None:
            db.add(DashboardSetting(user_id=user.id, block_key=block_key, is_visible=visible, position=position))

    # Учебные материалы
    material_data = [
        (
            programming,
            teacher_1,
            "Методические указания к лабораторным работам",
            "Требования к оформлению кода, отчёта и защите лабораторных работ по Python.",
            "lab1.txt",
            "app/seed/files/lab1.txt",
            None,
        ),
        (
            databases,
            teacher_2,
            "Справочник по SQL и нормализации БД",
            "Примеры сложных запросов SELECT, JOIN, индексов и транзакций.",
            "lab2.txt",
            "app/seed/files/lab2.txt",
            "https://www.postgresql.org/docs/current/",
        ),
    ]
    for disc, author, m_title, m_desc, m_fname, m_fpath, m_url in material_data:
        get_or_create(
            db,
            StudyMaterial,
            {"discipline_id": disc.id, "title": m_title},
            {
                "uploaded_by_id": author.id,
                "category": "Практические занятия" if disc.id == programming.id else "Литература и источники",
                "description": m_desc,
                "file_name": m_fname,
                "file_path": m_fpath,
                "external_url": m_url,
            },
        )

    # Учебные мероприятия
    now = datetime.now()
    events_data = [
        (
            "Консультация перед рубежным контролем",
            "Разбор типовых задач по программированию и ответы на вопросы.",
            "consultation",
            now + timedelta(days=3, hours=2),
            "Аудитория А-204 (кампус на Вернадского)",
            programming.id,
            group_1.id,
        ),
        (
            "Дополнительный день пересдачи лабораторных",
            "Приём долгов и работ, возвращённых на доработку.",
            "retake",
            now + timedelta(days=6, hours=4),
            "Аудитория Г-312",
            databases.id,
            group_1.id,
        ),
        (
            "Студенческая олимпиада МИРЭА по алгоритмам",
            "Командный отборочный этап для студентов 1–3 курсов.",
            "olympiad",
            now + timedelta(days=10),
            "Актовый зал / онлайн",
            None,
            None,
        ),
    ]
    for e_title, e_desc, e_type, e_start, e_loc, e_disc, e_grp in events_data:
        get_or_create(
            db,
            AcademicEvent,
            {"title": e_title},
            {
                "description": e_desc,
                "event_type": e_type,
                "starts_at": e_start,
                "location": e_loc,
                "discipline_id": e_disc,
                "group_id": e_grp,
            },
        )

    # Убедимся, что у существующих отправок есть записи в истории попыток
    for sub in db.scalars(select(Submission)).all():
        get_or_create(
            db,
            SubmissionAttempt,
            {"submission_id": sub.id, "attempt_number": sub.attempt_number or 1},
            {
                "text_answer": sub.text_answer,
                "file_name": sub.file_name,
                "file_path": sub.file_path,
                "submitted_at": sub.submitted_at,
            },
        )

    print("Тестовые данные успешно подготовлены.")






def seed_figma_demo(db):
    """Optional extra fictional data for UI acceptance on a dedicated test database."""
    role = db.scalar(select(Role).where(Role.name == "student"))
    group = db.scalar(select(Group).where(Group.name == "ИС-01"))
    discipline = db.scalar(select(Discipline).where(Discipline.name == "Программирование"))
    # Use stable identifiers; never overwrite existing marks in the extended fixture.
    for i in range(1, 27):
        ensure_user(db, f"figma_demo_{i:02d}", f"{['Рябцев','Сафонов','Жданов','Котов','Сурков','Тарасов','Крылов','Рогов','Фомин','Белов','Орлов','Морозов','Павлов'][((i-1)//2)%13]}{'а' if i%2==0 else ''} {'Анна Сергеевна' if i%2==0 else 'Александр Игоревич'}", os.getenv("SEED_STUDENT_PASSWORD"), role.id, group.id)
    today = date.today()
    for i in range(14):
        start = datetime.combine(today - timedelta(days=21 + i * 7), time(10, 40))
        lookup = {"discipline_id": discipline.id, "group_id": group.id, "starts_at": start}
        if db.scalar(select(Lesson).filter_by(**lookup)) is None:
            get_or_create(db, Lesson, lookup, {"topic": f"Практическое занятие {i+1}", "ends_at": start + timedelta(minutes=90), "pair_number": 2, "lesson_type": "ПР", "room": "Д-124"})
    students = db.scalars(select(User).where(User.group_id == group.id, User.role_id == role.id).order_by(User.id)).all()
    lessons = db.scalars(select(Lesson).where(Lesson.group_id == group.id, Lesson.discipline_id == discipline.id).order_by(Lesson.starts_at)).all()
    for i, lesson in enumerate(lessons):
        if lesson.starts_at >= datetime.now():
            continue
        for j, student in enumerate(students):
            if db.scalar(select(Attendance).filter_by(lesson_id=lesson.id, student_id=student.id)) is None:
                status = "present" if j == 0 or (i+j)%7 else "absent" if (i+j)%2 else "excused"
                get_or_create(db, Attendance, {"lesson_id":lesson.id,"student_id":student.id}, {"status":status})


def clear_database(db):
    """
    Удаляет тестовые записи.

    Таблицы удаляются в порядке,
    учитывающем зависимости внешних ключей.
    """

    tables = [
        Invitation,
        DashboardSetting,
        Notification,
        Attendance,
        Grade,
        SubmissionAttachment,
        SubmissionComment,
        SubmissionAttempt,
        StudyMaterial,
        AcademicEvent,
        Submission,
        Lesson,
        Task,
        GroupDiscipline,
        Discipline,
        User,
        Group,
        Role
    ]

    for model in tables:
        db.execute(delete(model))

    db.flush()



def main():
    parser = argparse.ArgumentParser(
        description="Инициализация тестовой базы СДО"
    )

    parser.add_argument(
        "--reset",
        action="store_true",
        help="Очистить тестовые данные перед заполнением"
    )

    parser.add_argument("--figma-demo", action="store_true", help="Дополнительные вымышленные данные для проверки таблиц в тестовой БД")
    parser.add_argument("--demo", action="store_true", help="Подготовить чистую базу для конкурсного демо")
    parser.add_argument("--figma-prototypes", action="store_true", dest="demo", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.demo and (args.reset or args.figma_demo):
        parser.error("--demo нельзя сочетать с --reset или --figma-demo")

    # Подготавливаем тестовые файлы
    prepare_files()

    # Открываем соединение с базой
    with SessionLocal() as db:
        try:
            if args.reset:
                existing_admin = db.scalar(
                    select(User)
                    .join(Role, User.role_id == Role.id)
                    .where(Role.name == "admin")
                )
                if existing_admin is not None:
                    raise RuntimeError(
                        "Сброс отменён: в этой базе есть администратор. "
                        "--reset удаляет все тестовые данные; используйте отдельную тестовую БД."
                    )
                print("Очистка тестовой базы...")
                clear_database(db)

            print("Заполнение тестовой базы...")

            if args.demo:
                from app.seed.figma_prototypes import seed_prototypes
                def make_user(username, full_name, role_id, group_id, interactive):
                    password = os.getenv("SEED_TEACHER_PASSWORD" if username.startswith("teacher") else "SEED_STUDENT_PASSWORD") if interactive else secrets.token_urlsafe(24)
                    return ensure_user(db, username, full_name, password, role_id, group_id)
                seed_prototypes(db, make_user)
            else:
                seed_data(db)
                if args.figma_demo:
                    seed_figma_demo(db)

            db.commit()

            print("База успешно подготовлена!")

        except Exception:
            db.rollback()
            raise


if __name__ == "__main__":
    main()
