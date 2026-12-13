from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, get_role_name
from app.auth.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models import Discipline, GroupDiscipline, User
from app.schemas.discipline import DisciplineCreate, DisciplineUpdate, DisciplineRead

router = APIRouter(prefix="/disciplines", tags=["Disciplines"])


@router.get("/", response_model=list[DisciplineRead])
def get_disciplines(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    query = select(Discipline).order_by(Discipline.name)
    if role_name == "student":
        if current_user.group_id is None:
            return []
        query = (
            query.join(GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id)
            .where(GroupDiscipline.group_id == current_user.group_id)
        )
    elif role_name == "teacher":
        query = (
            query.join(GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id)
            .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_user.id)
        )
    return db.scalars(query.distinct()).all()


@router.get("/{discipline_id}", response_model=DisciplineRead)
def get_discipline(
    discipline_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    if not can_access_discipline(db, current_user, discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
    return discipline


@router.post("/", response_model=DisciplineRead, status_code=status.HTTP_201_CREATED)
def create_discipline(
    data: DisciplineCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Название дисциплины не может быть пустым")
    if data.teacher_id is not None:
        teacher = db.get(User, data.teacher_id)
        if teacher is None:
            raise HTTPException(status_code=404, detail="Преподаватель не найден")
        from app.auth.access import get_role_name
        if get_role_name(db, teacher) != "teacher":
            raise HTTPException(status_code=422, detail="Пользователь не является преподавателем")
    discipline = Discipline(name=name, description=data.description, teacher_id=data.teacher_id)
    db.add(discipline)
    try:
        db.commit()
        db.refresh(discipline)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Дисциплина с таким названием уже существует")
    return discipline


@router.patch("/{discipline_id}", response_model=DisciplineRead)
def update_discipline(
    discipline_id: int,
    data: DisciplineUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Не переданы данные для изменения")
    if "name" in changes:
        if changes["name"] is None or not changes["name"].strip():
            raise HTTPException(status_code=422, detail="Название дисциплины не может быть пустым")
        changes["name"] = changes["name"].strip()
    if "teacher_id" in changes and changes["teacher_id"] is not None:
        teacher = db.get(User, changes["teacher_id"])
        if teacher is None:
            raise HTTPException(status_code=404, detail="Преподаватель не найден")
        if get_role_name(db, teacher) != "teacher":
            raise HTTPException(status_code=422, detail="Пользователь не является преподавателем")
    for key, value in changes.items():
        setattr(discipline, key, value)
    try:
        db.commit()
        db.refresh(discipline)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Дисциплина с таким названием уже существует")
    return discipline


@router.delete("/{discipline_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_discipline(
    discipline_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    db.delete(discipline)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Нельзя удалить дисциплину: с ней связаны другие записи")
    return None
