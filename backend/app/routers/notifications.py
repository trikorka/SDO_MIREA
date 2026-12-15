from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Notification, User
from app.services.notifications import infer_notification_kind

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("/")
def list_notifications(
    unread_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    rows = db.scalars(
        stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(50)
    ).all()
    unread_count = sum(1 for r in rows if not r.is_read) if not unread_only else len(rows)
    return {
        "unread_count": unread_count,
        "items": [
            {
                "id": row.id,
                "title": row.title,
                "kind": row.kind or infer_notification_kind(row.title, row.code),
                "message": row.message,
                "is_read": row.is_read,
                "created_at": row.created_at,
            }
            for row in rows
        ],
    }


@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    notif = db.get(Notification, notification_id)
    if notif is None:
        raise HTTPException(status_code=404, detail="Уведомление не найдено")
    if notif.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Нет доступа к этому уведомлению")
    notif.is_read = True
    db.commit()
    return {
        "id": notif.id,
        "is_read": notif.is_read,
    }


@router.post("/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(Notification).where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
    ).all()
    for row in rows:
        row.is_read = True
    db.commit()
    return {"marked_count": len(rows)}
