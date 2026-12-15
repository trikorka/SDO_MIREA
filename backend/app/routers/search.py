import re
import unicodedata

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.auth.access import get_role_name
from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import (
    AcademicEvent,
    Discipline,
    Group,
    GroupDiscipline,
    StudyMaterial,
    Submission,
    Task,
    User,
)

router = APIRouter(prefix="/search", tags=["Search"])


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value.replace("№", " ")).casefold().replace("ё", "е")))


def search_fields(db: Session, query: str):
    tokens = normalize_text(query).split()
    if db.get_bind().dialect.name == "sqlite":
        # SQLite's built-in case conversion doesn't fold Cyrillic.
        db.connection().connection.driver_connection.create_function(
            "kontur_search_text", 1, normalize_text, deterministic=True
        )
        normalize = func.kontur_search_text
    else:
        def normalize(column):
            return func.regexp_replace(func.replace(func.lower(column), "ё", "е"), "[^[:alnum:]]+", " ", "g")

    def match(*columns):
        if not tokens:
            return False
        return and_(*(or_(*(normalize(column).contains(token, autoescape=True) for column in columns)) for token in tokens))

    return match



@router.get("/")
def search_system(
    q: str = Query(..., min_length=1, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    matches = search_fields(db, q)
    role_name = get_role_name(db, current_user)

    # 1. Disciplines
    disc_stmt = select(Discipline).where(
        matches(Discipline.name, Discipline.description)
    )
    disc_stmt = disc_stmt.order_by(Discipline.name, Discipline.id)
    if role_name == "student":
        if current_user.group_id is None:
            disciplines = []
        else:
            disciplines = db.scalars(
                disc_stmt.join(
                    GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id
                )
                .where(GroupDiscipline.group_id == current_user.group_id)
                .distinct()
                .limit(10)
            ).all()
    elif role_name == "teacher":
        disciplines = db.scalars(
            disc_stmt.join(
                GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id
            )
            .where(
                func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                == current_user.id
            )
            .distinct()
            .limit(10)
        ).all()
    else:
        disciplines = db.scalars(disc_stmt.limit(10)).all()

    # 2. Tasks
    task_stmt = (
        select(Task, Discipline.name)
        .join(Discipline, Discipline.id == Task.discipline_id)
        .where(
            matches(Task.title, Task.assignment_title, Task.description, Discipline.name)
        )
    )
    task_stmt = task_stmt.order_by(Task.id)
    if role_name == "student":
        tasks = (
            db.execute(
                task_stmt.join(
                    GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id
                )
                .where(GroupDiscipline.group_id == current_user.group_id)
                .distinct()
                .limit(10)
            ).all()
            if current_user.group_id is not None
            else []
        )
    elif role_name == "teacher":
        tasks = db.execute(
            task_stmt.join(
                GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id
            )
            .where(
                func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                == current_user.id
            )
            .distinct()
            .limit(10)
        ).all()
    else:
        tasks = db.execute(task_stmt.limit(10)).all()

    # 3. Materials
    mat_stmt = (
        select(StudyMaterial, Discipline.name)
        .join(Discipline, Discipline.id == StudyMaterial.discipline_id)
        .where(
            matches(StudyMaterial.title, StudyMaterial.description, StudyMaterial.file_name)
        )
    )
    if role_name == "student":
        materials = (
            db.execute(
                mat_stmt.join(
                    GroupDiscipline,
                    GroupDiscipline.discipline_id == StudyMaterial.discipline_id,
                )
                .where(GroupDiscipline.group_id == current_user.group_id)
                .distinct()
                .limit(10)
            ).all()
            if current_user.group_id is not None
            else []
        )
    elif role_name == "teacher":
        materials = db.execute(
            mat_stmt.join(
                GroupDiscipline,
                GroupDiscipline.discipline_id == StudyMaterial.discipline_id,
            )
            .where(
                func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                == current_user.id
            )
            .distinct()
            .limit(10)
        ).all()
    else:
        materials = db.execute(mat_stmt.limit(10)).all()

    # 4. Events
    ev_stmt = select(AcademicEvent).where(
        matches(AcademicEvent.title, AcademicEvent.description, AcademicEvent.location)
    )
    if role_name == "student":
        ev_stmt = ev_stmt.where(
            or_(
                AcademicEvent.group_id.is_(None),
                AcademicEvent.group_id == current_user.group_id,
            )
        )
    events = db.scalars(ev_stmt.order_by(AcademicEvent.starts_at.asc()).limit(10)).all()

    # 5. Submissions (for teacher / admin)
    submissions_out = []
    if role_name in {"teacher", "admin"}:
        sub_stmt = (
            select(Submission, Task.title, Discipline.name, User.full_name, Group.name)
            .join(Task, Task.id == Submission.task_id)
            .join(Discipline, Discipline.id == Task.discipline_id)
            .join(User, User.id == Submission.student_id)
            .outerjoin(Group, Group.id == User.group_id)
            .where(
                matches(Task.title, User.full_name, Submission.file_name, Discipline.name)
            )
        )
        if role_name == "teacher":
            sub_stmt = sub_stmt.join(
                GroupDiscipline,
                and_(
                    GroupDiscipline.group_id == User.group_id,
                    GroupDiscipline.discipline_id == Task.discipline_id,
                ),
            ).where(
                func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                == current_user.id
            )
        for sub, t_title, d_name, s_name, g_name in db.execute(sub_stmt.limit(10)).all():
            submissions_out.append({
                "id": sub.id,
                "task_title": t_title,
                "discipline_name": d_name,
                "student_name": s_name,
                "group_name": g_name,
                "review_status": sub.review_status.value,
            })

    return {
        "query": q.strip(),
        "disciplines": [
            {"id": d.id, "name": d.name, "description": d.description}
            for d in disciplines
        ],
        "tasks": [
            {
                "id": t.id,
                "discipline_id": t.discipline_id,
                "discipline_name": d_name,
                "title": t.title,
                "deadline": t.deadline,
            }
            for t, d_name in tasks
        ],
        "materials": [
            {
                "id": m.id,
                "discipline_id": m.discipline_id,
                "discipline_name": d_name,
                "title": m.title,
                "file_name": m.file_name,
                "external_url": m.external_url,
            }
            for m, d_name in materials
        ],
        "events": [
            {
                "id": e.id,
                "title": e.title,
                "event_type": e.event_type,
                "starts_at": e.starts_at,
                "location": e.location,
            }
            for e in events
        ],
        "submissions": submissions_out,
    }
