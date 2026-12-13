from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from fastapi import HTTPException, status

from app.models import (
    Discipline,
    Group,
    GroupDiscipline,
    Role,
    Submission,
    Task,
    User,
)


def get_role_name(db: Session, user: User) -> str:
    role = db.get(Role, user.role_id)
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Роль пользователя не найдена",
        )
    return role.name


def teacher_assignment_exists(
    db: Session,
    teacher_id: int,
    group_id: int,
    discipline_id: int,
) -> bool:
    stmt = (
        select(GroupDiscipline.id)
        .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
        .where(
            GroupDiscipline.group_id == group_id,
            GroupDiscipline.discipline_id == discipline_id,
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == teacher_id,
        )
    )
    return db.scalar(stmt) is not None


def teacher_owns_group(db: Session, teacher_id: int, group_id: int) -> bool:
    stmt = (
        select(GroupDiscipline.id)
        .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
        .where(
            GroupDiscipline.group_id == group_id,
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == teacher_id,
        )
    )
    return db.scalar(stmt) is not None


def teacher_owns_discipline(db: Session, teacher_id: int, discipline_id: int) -> bool:
    stmt = (
        select(GroupDiscipline.id)
        .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
        .where(
            GroupDiscipline.discipline_id == discipline_id,
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == teacher_id,
        )
    )
    return db.scalar(stmt) is not None


def can_access_discipline(db: Session, user: User, discipline_id: int) -> bool:
    role_name = get_role_name(db, user)
    if role_name == "admin":
        return db.get(Discipline, discipline_id) is not None
    if role_name == "student":
        if user.group_id is None:
            return False
        stmt = select(GroupDiscipline.id).where(
            GroupDiscipline.group_id == user.group_id,
            GroupDiscipline.discipline_id == discipline_id,
        )
        return db.scalar(stmt) is not None
    if role_name == "teacher":
        return teacher_owns_discipline(db, user.id, discipline_id)
    return False


def can_access_group(db: Session, user: User, group_id: int) -> bool:
    role_name = get_role_name(db, user)
    if role_name == "admin":
        return db.get(Group, group_id) is not None
    if role_name == "student":
        return user.group_id == group_id
    if role_name == "teacher":
        return teacher_owns_group(db, user.id, group_id)
    return False


def get_accessible_task(db: Session, user: User, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задание не найдено")
    if not can_access_discipline(db, user, task.discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этому заданию")
    return task


def get_accessible_submission(db: Session, user: User, submission_id: int) -> Submission:
    submission = db.get(Submission, submission_id)
    if submission is None:
        raise HTTPException(status_code=404, detail="Отправка не найдена")

    role_name = get_role_name(db, user)
    if role_name == "admin":
        return submission
    if role_name == "student":
        if submission.student_id != user.id:
            raise HTTPException(status_code=403, detail="Можно просматривать только собственные работы")
        return submission
    if role_name == "teacher":
        student = db.get(User, submission.student_id)
        task = db.get(Task, submission.task_id)
        if (
            student is None
            or student.group_id is None
            or task is None
            or not teacher_assignment_exists(
                db, user.id, student.group_id, task.discipline_id
            )
        ):
            raise HTTPException(status_code=403, detail="Нет доступа к этой работе")
        return submission

    raise HTTPException(status_code=403, detail="Недостаточно прав")
