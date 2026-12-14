import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_admin
from app.auth.security import hash_password
from app.database.connection import get_db
from app.models import Group, Invitation, Role, User
from app.schemas.invitation import InvitationCreate, InvitationCreated, InvitationRead
from app.schemas.user import AdminUserCreate, UserRead

router = APIRouter(
    prefix="/admin",
    tags=["Administration"],
    dependencies=[Depends(require_admin)],
)


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def invitation_expiry_hours() -> int:
    hours = int(os.getenv("INVITATION_EXPIRE_HOURS", "48"))
    if hours < 1:
        raise RuntimeError("INVITATION_EXPIRE_HOURS must be at least 1.")
    return hours


def invitation_to_dict(invitation: Invitation, role_name: str) -> dict:
    return {
        "id": invitation.id,
        "username": invitation.username,
        "full_name": invitation.full_name,
        "role_name": role_name,
        "group_id": invitation.group_id,
        "created_at": invitation.created_at,
        "expires_at": invitation.expires_at,
        "used_at": invitation.used_at,
        "revoked_at": invitation.revoked_at,
    }


@router.post("/users", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user_directly(
    data: AdminUserCreate,
    db: Session = Depends(get_db),
):
    username = data.username.strip()
    full_name = data.full_name.strip()
    if not username or not full_name:
        raise HTTPException(status_code=422, detail="Логин и ФИО не должны быть пустыми")
    if db.scalar(select(User.id).where(User.username == username)) is not None:
        raise HTTPException(status_code=409, detail="Пользователь с таким логином уже существует")
    if data.role == "student" and data.group_id is None:
        raise HTTPException(status_code=422, detail="Для студента необходимо указать учебную группу")
    if data.group_id is not None and db.get(Group, data.group_id) is None:
        raise HTTPException(status_code=404, detail="Учебная группа не найдена")
    if data.role == "teacher" and data.group_id is not None:
        raise HTTPException(
            status_code=422,
            detail="Преподаватель назначается на группы через раздел учебных назначений",
        )

    role = db.scalar(select(Role).where(Role.name == data.role))
    if role is None:
        role = Role(name=data.role)
        db.add(role)
        db.flush()

    user = User(
        username=username,
        full_name=full_name,
        password_hash=hash_password(data.password),
        role_id=role.id,
        group_id=data.group_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post(
    "/invitations",
    response_model=InvitationCreated,
    status_code=status.HTTP_201_CREATED,
)
def create_invitation(
    data: InvitationCreate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    username = data.username.strip()
    full_name = data.full_name.strip()

    if not username or not full_name:
        raise HTTPException(status_code=422, detail="Логин и ФИО не должны быть пустыми")

    if db.scalar(select(User.id).where(User.username == username)) is not None:
        raise HTTPException(status_code=409, detail="Пользователь с таким логином уже существует")

    if data.role == "student" and data.group_id is None:
        raise HTTPException(status_code=422, detail="Для студента необходимо указать учебную группу")

    if data.group_id is not None and db.get(Group, data.group_id) is None:
        raise HTTPException(status_code=404, detail="Учебная группа не найдена")

    if data.role == "teacher" and data.group_id is not None:
        raise HTTPException(
            status_code=422,
            detail="Преподаватель назначается на группы через раздел учебных назначений",
        )

    now = utc_now_naive()
    pending = db.scalar(
        select(Invitation).where(
            Invitation.username == username,
            Invitation.used_at.is_(None),
            Invitation.revoked_at.is_(None),
            Invitation.expires_at > now,
        )
    )
    if pending is not None:
        raise HTTPException(
            status_code=409,
            detail="Для этого логина уже существует активное приглашение",
        )

    role = db.scalar(select(Role).where(Role.name == data.role))
    if role is None:
        role = Role(name=data.role)
        db.add(role)
        db.flush()

    raw_token = secrets.token_urlsafe(32)
    invitation = Invitation(
        username=username,
        full_name=full_name,
        role_id=role.id,
        group_id=data.group_id,
        token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
        created_by_id=admin_user.id,
        created_at=now,
        expires_at=now + timedelta(hours=invitation_expiry_hours()),
    )
    db.add(invitation)
    db.commit()
    db.refresh(invitation)

    return {
        "id": invitation.id,
        "username": invitation.username,
        "full_name": invitation.full_name,
        "role_name": role.name,
        "group_id": invitation.group_id,
        "invitation_token": raw_token,
        "expires_at": invitation.expires_at,
    }


@router.get("/invitations", response_model=list[InvitationRead])
def list_invitations(db: Session = Depends(get_db)):
    rows = db.execute(
        select(Invitation, Role.name)
        .join(Role, Invitation.role_id == Role.id)
        .order_by(Invitation.created_at.desc(), Invitation.id.desc())
    ).all()
    return [invitation_to_dict(invitation, role_name) for invitation, role_name in rows]


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_invitation(
    invitation_id: int,
    db: Session = Depends(get_db),
):
    invitation = db.get(Invitation, invitation_id)
    if invitation is None:
        raise HTTPException(status_code=404, detail="Приглашение не найдено")
    if invitation.used_at is not None:
        raise HTTPException(
            status_code=409, detail="Нельзя отменить уже использованное приглашение"
        )
    if invitation.revoked_at is not None:
        raise HTTPException(status_code=409, detail="Приглашение уже отменено")
    if invitation.expires_at <= utc_now_naive():
        raise HTTPException(status_code=409, detail="Срок действия приглашения уже истёк")

    invitation.revoked_at = utc_now_naive()
    db.commit()
    return None
