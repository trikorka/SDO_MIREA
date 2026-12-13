from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import can_access_group, get_role_name
from app.auth.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models import Group, GroupDiscipline, Discipline, User
from app.schemas.group import GroupCreate, GroupUpdate, GroupRead

router = APIRouter(prefix="/groups", tags=["Groups"])


@router.get("/", response_model=list[GroupRead])
def get_groups(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    query = select(Group).order_by(Group.name)
    if role_name == "student":
        if current_user.group_id is None:
            return []
        query = query.where(Group.id == current_user.group_id)
    elif role_name == "teacher":
        query = (
            query.join(GroupDiscipline, GroupDiscipline.group_id == Group.id)
            .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
            .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_user.id)
            .distinct()
        )
    return db.scalars(query).all()


@router.get("/{group_id}", response_model=GroupRead)
def get_group(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Группа не найдена")
    if not can_access_group(db, current_user, group_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой группе")
    return group


@router.post("/", response_model=GroupRead, status_code=status.HTTP_201_CREATED)
def create_group(
    data: GroupCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Название группы не может быть пустым")
    group = Group(name=name)
    db.add(group)
    try:
        db.commit()
        db.refresh(group)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Группа с таким названием уже существует")
    return group


@router.patch("/{group_id}", response_model=GroupRead)
def update_group(
    group_id: int,
    data: GroupUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Группа не найдена")
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Не переданы данные для изменения")
    if "name" in changes:
        if changes["name"] is None or not changes["name"].strip():
            raise HTTPException(status_code=422, detail="Название группы не может быть пустым")
        group.name = changes["name"].strip()
    try:
        db.commit()
        db.refresh(group)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Группа с таким названием уже существует")
    return group


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(
    group_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Группа не найдена")
    db.delete(group)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Нельзя удалить группу: с ней связаны другие записи")
    return None
