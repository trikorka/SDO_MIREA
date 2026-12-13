from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, can_access_group, get_role_name
from app.auth.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models import Discipline, Group, GroupDiscipline, User
from app.schemas.group_discipline import (
    GroupDisciplineCreate,
    GroupDisciplineUpdate,
    GroupDisciplineRead,
)

router = APIRouter(prefix="/group-disciplines", tags=["Group Disciplines"])


def check_teacher(teacher_id: int | None, db: Session) -> None:
    if teacher_id is None:
        return
    teacher = db.get(User, teacher_id)
    if teacher is None:
        raise HTTPException(status_code=404, detail="Преподаватель не найден")
    if get_role_name(db, teacher) != "teacher":
        raise HTTPException(status_code=422, detail="Указанный пользователь не является преподавателем")


def assignment_visible(db: Session, assignment: GroupDiscipline, user: User) -> bool:
    role_name = get_role_name(db, user)
    if role_name == "admin":
        return True
    if role_name == "student":
        return assignment.group_id == user.group_id
    if role_name == "teacher":
        discipline = db.get(Discipline, assignment.discipline_id)
        assigned_teacher_id = assignment.teacher_id or (discipline.teacher_id if discipline else None)
        return assigned_teacher_id == user.id
    return False


@router.get("/", response_model=list[GroupDisciplineRead])
def get_group_disciplines(
    group_id: int | None = None,
    discipline_id: int | None = None,
    teacher_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    query = select(GroupDiscipline)
    if group_id is not None:
        query = query.where(GroupDiscipline.group_id == group_id)
    if discipline_id is not None:
        query = query.where(GroupDiscipline.discipline_id == discipline_id)
    if teacher_id is not None:
        query = query.where(GroupDiscipline.teacher_id == teacher_id)

    if role_name == "student":
        query = query.where(GroupDiscipline.group_id == current_user.group_id)
    elif role_name == "teacher":
        query = (
            query.join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
            .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_user.id)
        )

    return db.scalars(query.order_by(GroupDiscipline.id)).all()


@router.get("/{assignment_id}", response_model=GroupDisciplineRead)
def get_group_discipline(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assignment = db.get(GroupDiscipline, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Назначение не найдено")
    if not assignment_visible(db, assignment, current_user):
        raise HTTPException(status_code=403, detail="Нет доступа к этому назначению")
    return assignment


@router.post("/", response_model=GroupDisciplineRead, status_code=status.HTTP_201_CREATED)
def create_group_discipline(
    data: GroupDisciplineCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    if db.get(Group, data.group_id) is None:
        raise HTTPException(status_code=404, detail="Группа не найдена")
    if db.get(Discipline, data.discipline_id) is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    check_teacher(data.teacher_id, db)
    existing = db.scalar(select(GroupDiscipline).where(
        GroupDiscipline.group_id == data.group_id,
        GroupDiscipline.discipline_id == data.discipline_id,
    ))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Эта дисциплина уже назначена данной группе")
    assignment = GroupDiscipline(**data.model_dump())
    db.add(assignment)
    try:
        db.commit()
        db.refresh(assignment)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Не удалось создать назначение")
    return assignment


@router.patch("/{assignment_id}", response_model=GroupDisciplineRead)
def update_group_discipline(
    assignment_id: int,
    data: GroupDisciplineUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    assignment = db.get(GroupDiscipline, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Назначение не найдено")
    changes = data.model_dump(exclude_unset=True)
    if "teacher_id" not in changes:
        raise HTTPException(status_code=422, detail="Не передан преподаватель для изменения")
    check_teacher(changes["teacher_id"], db)
    assignment.teacher_id = changes["teacher_id"]
    db.commit()
    db.refresh(assignment)
    return assignment


@router.delete("/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group_discipline(
    assignment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    assignment = db.get(GroupDiscipline, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Назначение не найдено")
    db.delete(assignment)
    db.commit()
    return None
