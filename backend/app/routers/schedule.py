from app.services.figma_data import lesson_meta, discipline_meta, attachments, task_meta
from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.access import get_role_name
from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Discipline, Group, GroupDiscipline, Lesson, User

router = APIRouter(prefix="/schedule", tags=["Schedule"])


@router.get("/")
def get_schedule(
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    query = (
        select(Lesson, Discipline.name, Group.name)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .join(Group, Group.id == Lesson.group_id)
    )
    if role_name == "student":
        query = query.where(Lesson.group_id == current_user.group_id)
    elif role_name == "teacher":
        query = (
            query.join(
                GroupDiscipline,
                (GroupDiscipline.group_id == Lesson.group_id)
                & (GroupDiscipline.discipline_id == Lesson.discipline_id),
            )
            .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_user.id)
        )
    elif role_name != "admin":
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Недостаточно прав")

    if date_from is not None:
        query = query.where(Lesson.starts_at >= date_from)
    if date_to is not None:
        query = query.where(Lesson.starts_at <= date_to)

    rows = db.execute(query.distinct().order_by(Lesson.starts_at)).all()
    return [
        {
            "id": lesson.id,
            "discipline_id": lesson.discipline_id,
            "discipline_name": discipline_name,
            "discipline_url": f"/student/disciplines/{lesson.discipline_id}",
            "group_id": lesson.group_id,
            "group_name": group_name,
            "starts_at": lesson.starts_at,
            "topic": lesson.topic,
                **lesson_meta(db, lesson, current_user),
        }
        for lesson, discipline_name, group_name in rows
    ]
