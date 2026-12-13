from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models import User, Role
from app.schemas.user import UserRead
from app.schemas.auth import CurrentUserRead


router = APIRouter(prefix="/users", tags=["Users"])


def serialize_user(user: User, role_name: str):
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role_id": user.role_id,
        "role_name": role_name,
        "group_id": user.group_id,
    }


@router.get("/me", response_model=CurrentUserRead)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    role = db.get(Role, current_user.role_id)
    if role is None:
        raise HTTPException(status_code=403, detail="Роль пользователя не найдена")
    return {
        "id": current_user.id,
        "username": current_user.username,
        "full_name": current_user.full_name,
        "role_name": role.name,
        "group_id": current_user.group_id,
    }


# Полный список пользователей доступен только администраторам.
@router.get("/", response_model=list[UserRead])
def get_users(
    role: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    query = (
        select(User, Role.name)
        .join(Role, User.role_id == Role.id)
        .order_by(User.id)
    )
    if role is not None:
        query = query.where(func.lower(Role.name) == role.strip().lower())
    rows = db.execute(query).all()
    return [serialize_user(user, role_name) for user, role_name in rows]


# Список преподавателей доступен только вошедшим в систему пользователям.
@router.get("/teachers", response_model=list[UserRead])
def get_teachers(
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
):
    query = (
        select(User, Role.name)
        .join(Role, User.role_id == Role.id)
        .where(func.lower(Role.name) == "teacher")
        .order_by(User.full_name)
    )
    rows = db.execute(query).all()
    return [serialize_user(user, role_name) for user, role_name in rows]


@router.get("/{user_id}", response_model=UserRead)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_role = db.get(Role, current_user.role_id)
    if current_user.id != user_id and (current_role is None or current_role.name != "admin"):
        raise HTTPException(status_code=403, detail="Можно просматривать только собственный профиль")

    query = (
        select(User, Role.name)
        .join(Role, User.role_id == Role.id)
        .where(User.id == user_id)
    )
    row = db.execute(query).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    user, role_name = row
    return serialize_user(user, role_name)
