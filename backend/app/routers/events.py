from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.auth.access import get_role_name
from app.auth.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models import AcademicEvent, Discipline, Group, GroupDiscipline, Role, User
from app.schemas.event import AcademicEventCreate
from app.services.notifications import create_notification, notify_group_students

router = APIRouter(prefix="/events", tags=["Academic Events"])


def serialize_event(
    event: AcademicEvent,
    discipline_name: str | None,
    group_name: str | None,
) -> dict:
    return {
        "id": event.id,
        "title": event.title,
        "description": event.description,
        "event_type": event.event_type,
        "starts_at": event.starts_at,
        "ends_at": event.ends_at,
        "location": event.location,
        "discipline_id": event.discipline_id,
        "discipline_name": discipline_name,
        "group_id": event.group_id,
        "group_name": group_name,
        "created_at": event.created_at,
    }


@router.get("/")
def list_events(
    event_type: str | None = None,
    upcoming_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    stmt = (
        select(AcademicEvent, Discipline.name, Group.name)
        .outerjoin(Discipline, Discipline.id == AcademicEvent.discipline_id)
        .outerjoin(Group, Group.id == AcademicEvent.group_id)
    )

    if role_name == "student":
        discipline_ids = (
            list(
                db.scalars(
                    select(GroupDiscipline.discipline_id).where(
                        GroupDiscipline.group_id == current_user.group_id
                    )
                ).all()
            )
            if current_user.group_id is not None
            else []
        )
        filters = [
            (AcademicEvent.group_id.is_(None)) & (AcademicEvent.discipline_id.is_(None))
        ]
        if current_user.group_id is not None:
            filters.append(AcademicEvent.group_id == current_user.group_id)
        if discipline_ids:
            filters.append(
                (AcademicEvent.group_id.is_(None))
                & (AcademicEvent.discipline_id.in_(discipline_ids))
            )
        stmt = stmt.where(or_(*filters))
    elif role_name == "teacher":
        taught_disciplines = list(
            db.scalars(
                select(GroupDiscipline.discipline_id)
                .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
                .where(
                    func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                    == current_user.id
                )
            ).all()
        )
        taught_groups = list(
            db.scalars(
                select(GroupDiscipline.group_id)
                .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
                .where(
                    func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                    == current_user.id
                )
            ).all()
        )
        filters = [
            (AcademicEvent.group_id.is_(None)) & (AcademicEvent.discipline_id.is_(None))
        ]
        if taught_groups:
            filters.append(AcademicEvent.group_id.in_(taught_groups))
        if taught_disciplines:
            filters.append(AcademicEvent.discipline_id.in_(taught_disciplines))
        stmt = stmt.where(or_(*filters))

    if event_type:
        stmt = stmt.where(AcademicEvent.event_type == event_type)
    if upcoming_only:
        stmt = stmt.where(or_(AcademicEvent.starts_at >= datetime.now(), and_(AcademicEvent.ends_at.is_not(None), AcademicEvent.ends_at > datetime.now())))

    rows = db.execute(
        stmt.order_by(AcademicEvent.starts_at.asc(), AcademicEvent.id.desc())
    ).all()
    return [serialize_event(ev, d_name, g_name) for ev, d_name, g_name in rows]


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_event(
    data: AcademicEventCreate,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    discipline_name = None
    group_name = None
    if data.discipline_id is not None:
        discipline = db.get(Discipline, data.discipline_id)
        if discipline is None:
            raise HTTPException(status_code=404, detail="Дисциплина не найдена")
        discipline_name = discipline.name
    if data.group_id is not None:
        group = db.get(Group, data.group_id)
        if group is None:
            raise HTTPException(status_code=404, detail="Учебная группа не найдена")
        group_name = group.name

    if data.ends_at and data.ends_at <= data.starts_at:
        raise HTTPException(status_code=422, detail="Окончание должно быть позже начала")
    event = AcademicEvent(
        title=data.title.strip(),
        description=data.description.strip() if data.description and data.description.strip() else None,
        event_type=data.event_type,
        starts_at=data.starts_at,
        ends_at=data.ends_at,
        location=data.location.strip() if data.location and data.location.strip() else None,
        discipline_id=data.discipline_id,
        group_id=data.group_id,
        created_by_id=admin_user.id,
        created_at=datetime.now(),
    )
    db.add(event)
    db.flush()

    if data.group_id is not None:
        notify_group_students(
            db,
            data.group_id,
            title=f"Учебное мероприятие: {event.title}",
            message=f"Назначено мероприятие «{event.title}» на {event.starts_at.strftime('%d.%m.%Y %H:%M')}.",
        )
    else:
        student_ids = db.scalars(
            select(User.id).join(Role, Role.id == User.role_id).where(Role.name == "student")
        ).all()
        for sid in student_ids:
            create_notification(
                db,
                sid,
                title=f"Учебное мероприятие: {event.title}",
                message=f"Запланировано мероприятие «{event.title}» на {event.starts_at.strftime('%d.%m.%Y %H:%M')}.",
            )

    db.commit()
    db.refresh(event)
    return serialize_event(event, discipline_name, group_name)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    event = db.get(AcademicEvent, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Мероприятие не найдено")
    db.delete(event)
    db.commit()
    return None
