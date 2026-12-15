from __future__ import annotations

from datetime import datetime
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Discipline, GroupDiscipline, Notification, Role, User


def infer_notification_kind(title: str, code: str = "") -> str:
    label = f"{title} {code}".lower()
    for kind, terms in [("schedule", ("аудитор", "расписан", "schedule")), ("comment", ("комментар", "comment")), ("grade", ("оцен", "проверена", "проверена", "grade")), ("material", ("материал", "material")), ("submission", ("отправ", "прикреп", "submission"))]:
        if any(term in label for term in terms):
            return kind
    return "general"


def create_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    code: str | None = None,
) -> Notification:
    notif_code = code or f"evt_{uuid4().hex[:16]}"
    existing = db.scalar(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.code == notif_code,
        )
    )
    if existing is not None:
        return existing
    notif = Notification(
        user_id=user_id,
        code=notif_code,
        title=title[:150],
        kind=infer_notification_kind(title, notif_code),
        message=message,
        is_read=False,
        created_at=datetime.now(),
    )
    db.add(notif)
    return notif


def get_discipline_teacher_ids(
    db: Session, group_id: int | None, discipline_id: int
) -> list[int]:
    if group_id is not None:
        rows = db.scalars(
            select(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id))
            .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
            .where(
                GroupDiscipline.group_id == group_id,
                GroupDiscipline.discipline_id == discipline_id,
            )
        ).all()
        ids = [tid for tid in rows if tid is not None]
        if ids:
            return list(dict.fromkeys(ids))
    discipline = db.get(Discipline, discipline_id)
    if discipline and discipline.teacher_id is not None:
        return [discipline.teacher_id]
    return []


def notify_discipline_teachers(
    db: Session,
    group_id: int | None,
    discipline_id: int,
    title: str,
    message: str,
) -> None:
    for teacher_id in get_discipline_teacher_ids(db, group_id, discipline_id):
        create_notification(db, teacher_id, title, message)


def notify_group_students(
    db: Session,
    group_id: int,
    title: str,
    message: str,
) -> None:
    student_ids = db.scalars(
        select(User.id)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == group_id, Role.name == "student")
    ).all()
    for student_id in student_ids:
        create_notification(db, student_id, title, message)


def notify_discipline_students(
    db: Session,
    discipline_id: int,
    title: str,
    message: str,
) -> None:
    group_ids = db.scalars(
        select(GroupDiscipline.group_id).where(
            GroupDiscipline.discipline_id == discipline_id
        )
    ).all()
    for gid in set(group_ids):
        notify_group_students(db, gid, title, message)
