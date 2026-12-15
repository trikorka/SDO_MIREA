import hashlib
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.auth.security import create_access_token, hash_password, verify_password
from app.database.connection import get_db
from app.models import Invitation, Role, User, Group
from app.schemas.auth import (
    AcceptInvitationRequest,
    CurrentUserRead,
    LoginRequest,
    TokenResponse,
)


router = APIRouter(prefix="/auth", tags=["Authentication"])


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def serialize_current_user(user: User, role_name: str, db: Session) -> dict:
    group = db.get(Group, user.group_id) if user.group_id else None
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role_name": role_name,
        "group_id": user.group_id,
        "group_name": group.name if group else None,
    }


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    username = data.username.strip()
    user = db.scalar(select(User).where(User.username == username))

    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный логин или пароль",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token, expires_in = create_access_token(user.id, user.token_version)
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.post(
    "/accept-invitation",
    response_model=CurrentUserRead,
    status_code=status.HTTP_201_CREATED,
)
def accept_invitation(
    data: AcceptInvitationRequest,
    db: Session = Depends(get_db),
):
    now = utc_now_naive()
    token_hash = hashlib.sha256(data.token.encode("utf-8")).hexdigest()
    invitation = db.scalar(
        select(Invitation).where(Invitation.token_hash == token_hash)
    )

    if invitation is None or invitation.used_at is not None or invitation.revoked_at is not None:
        raise HTTPException(status_code=400, detail="Приглашение недействительно")

    if invitation.expires_at <= now:
        raise HTTPException(status_code=400, detail="Срок действия приглашения истёк")

    if db.scalar(select(User.id).where(User.username == invitation.username)) is not None:
        raise HTTPException(status_code=409, detail="Пользователь с таким логином уже существует")

    role = db.get(Role, invitation.role_id)
    if role is None or role.name not in {"student", "teacher"}:
        raise HTTPException(status_code=400, detail="Роль приглашения недействительна")

    # Атомарно помечаем приглашение использованным. Повторный запрос не сможет
    # принять то же приглашение, даже если два запроса пришли почти одновременно.
    claim = db.execute(
        update(Invitation)
        .where(
            Invitation.id == invitation.id,
            Invitation.used_at.is_(None),
            Invitation.revoked_at.is_(None),
            Invitation.expires_at > now,
        )
        .values(used_at=now)
    )
    if claim.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=400, detail="Приглашение уже использовано или недействительно")

    user = User(
        username=invitation.username,
        full_name=invitation.full_name,
        password_hash=hash_password(data.password),
        role_id=invitation.role_id,
        group_id=invitation.group_id,
    )
    db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Не удалось создать пользователя: логин уже занят")

    return serialize_current_user(user, role.name, db)


@router.get("/me", response_model=CurrentUserRead)
def read_current_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    role = db.get(Role, current_user.role_id)
    if role is None:
        raise HTTPException(status_code=403, detail="Роль пользователя не найдена")
    return serialize_current_user(current_user, role.name, db)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Увеличение версии отзывает все ранее выданные access-токены пользователя.
    current_user.token_version += 1
    db.commit()
    return None
