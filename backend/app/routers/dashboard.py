from app.services.figma_data import lesson_meta, discipline_meta, attachments, task_meta
import json
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_student, require_teacher
from app.database.connection import get_db
from app.models import (
    AcademicEvent,
    Attendance,
    DashboardSetting,
    Discipline,
    Grade,
    GroupDiscipline,
    Lesson,
    Notification,
    Submission,
    Task,
    User,
)
from app.schemas.dashboard import DashboardSettingsUpdate

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

STUDENT_BLOCKS = {
    "disciplines": "Мои дисциплины",
    "upcoming_tasks": "Ближайшие задания",
    "grades": "Мои оценки",
    "attendance": "Посещаемость",
    "schedule": "Расписание",
    "events": "Учебные мероприятия",
    "notifications": "Уведомления",
}
DEFAULT_SETTINGS = [
    ("schedule", True, 1),
    ("upcoming_tasks", True, 2),
    ("events", True, 3),
    ("disciplines", True, 4),
    ("notifications", True, 5),
    ("attendance", False, 6),
    ("grades", False, 7),
]


def get_or_create_settings(db: Session, user_id: int) -> list[DashboardSetting]:
    existing = {
        item.block_key: item
        for item in db.scalars(
            select(DashboardSetting).where(DashboardSetting.user_id == user_id)
        ).all()
    }
    changed = False
    used_positions = {item.position for item in existing.values()}
    for key, visible, position in DEFAULT_SETTINGS:
        if key not in existing:
            if position in used_positions:
                position = max(used_positions, default=0) + 1
            used_positions.add(position)
            item = DashboardSetting(
                user_id=user_id,
                block_key=key,
                is_visible=visible,
                position=position,
            )
            db.add(item)
            existing[key] = item
            changed = True
    if changed:
        db.commit()
    return sorted(existing.values(), key=lambda item: (item.position, item.block_key))


def build_student_block_data(
    db: Session, user: User, block_key: str, block_settings: dict | None = None
):
    now = datetime.now()
    block_settings = block_settings or {}

    if block_key == "disciplines":
        from app.routers.student import list_student_disciplines
        return list_student_disciplines(db, user)

    if block_key == "upcoming_tasks":
        period_days = block_settings.get("period_days", 7)
        stmt = (
            select(Task, Discipline.name)
            .join(Discipline, Discipline.id == Task.discipline_id)
            .join(GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id)
            .where(
                GroupDiscipline.group_id == user.group_id,
            )
        )
        if isinstance(period_days, int) and 1 <= period_days <= 365:
            stmt = stmt.where(Task.deadline <= now + timedelta(days=period_days))
        rows = (
            db.execute(stmt.order_by(Task.deadline, Task.display_order).limit(10)).all()
            if user.group_id is not None
            else []
        )
        items = []
        for task, name in rows:
            submission = db.scalar(
                select(Submission).where(
                    Submission.task_id == task.id,
                    Submission.student_id == user.id,
                )
            )
            if submission and submission.review_status.value != "revision_requested" and not block_settings.get("show_completed", False):
                continue
            items.append(
                {
                    "id": task.id,
                    "discipline_id": task.discipline_id,
                    "discipline_name": name,
                    "title": task.title,
                    "deadline": task.deadline,
                    "max_score": task.max_score,
                    "submission_status": submission.review_status.value
                    if submission
                    else None,
                    "url": f"/tasks/{task.id}",
                }
            )
        return items

    if block_key == "grades":
        rows = db.execute(
            select(Grade, Task.title, Discipline.name)
            .join(Submission, Submission.id == Grade.submission_id)
            .join(Task, Task.id == Submission.task_id)
            .join(Discipline, Discipline.id == Task.discipline_id)
            .where(Submission.student_id == user.id)
            .order_by(Grade.graded_at.desc())
            .limit(10)
        ).all()
        return [
            {
                "id": grade.id,
                "task_title": task_title,
                "discipline_name": discipline_name,
                "score": grade.score,
                "comment": grade.comment,
                "graded_at": grade.graded_at,
            }
            for grade, task_title, discipline_name in rows
        ]

    if block_key == "attendance":
        rows = (
            db.execute(
                select(Attendance.status)
                .join(Lesson, Lesson.id == Attendance.lesson_id)
                .where(
                    Lesson.group_id == user.group_id, Attendance.student_id == user.id
                )
            ).all()
            if user.group_id is not None
            else []
        )
        total = len(rows)
        present = sum(1 for row in rows if row.status.value == "present")
        excused = sum(1 for row in rows if row.status.value == "excused")
        absent = sum(1 for row in rows if row.status.value == "absent")
        return {
            "total_lessons": total,
            "present": present,
            "excused": excused,
            "absent": absent,
            "percent": round((present + excused) / total * 100, 1) if total else 0,
        }

    if block_key == "schedule":
        rows = (
            db.execute(
                select(Lesson, Discipline.name)
                .join(Discipline, Discipline.id == Lesson.discipline_id)
                .where(Lesson.group_id == user.group_id, or_(Lesson.ends_at >= now, Lesson.starts_at >= now))
                .order_by(Lesson.starts_at)
                .limit(5)
            ).all()
            if user.group_id is not None
            else []
        )
        return [
            {
                "id": lesson.id,
                "discipline_name": discipline_name,
                "discipline_id": lesson.discipline_id,
                "starts_at": lesson.starts_at,
                "topic": lesson.topic,
                **lesson_meta(db, lesson, user),
                "group_id": lesson.group_id,
            }
            for lesson, discipline_name in rows
        ]

    if block_key == "events":
        stmt = (
            select(AcademicEvent, Discipline.name)
            .outerjoin(Discipline, Discipline.id == AcademicEvent.discipline_id)
            .where(AcademicEvent.starts_at >= now)
        )
        if user.group_id is not None:
            stmt = stmt.where(
                or_(
                    AcademicEvent.group_id.is_(None),
                    AcademicEvent.group_id == user.group_id,
                )
            )
        else:
            stmt = stmt.where(AcademicEvent.group_id.is_(None))
        rows = db.execute(stmt.order_by(AcademicEvent.starts_at.asc()).limit(6)).all()
        return [
            {
                "id": ev.id,
                "title": ev.title,
                "description": ev.description,
                "event_type": ev.event_type,
                "starts_at": ev.starts_at,
                "location": ev.location,
                "discipline_name": disc_name,
            }
            for ev, disc_name in rows
        ]

    if block_key == "notifications":
        rows = db.scalars(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc())
            .limit(10)
        ).all()
        return [
            {
                "id": row.id,
                "title": row.title,
                "message": row.message,
                "is_read": row.is_read,
                "created_at": row.created_at,
            }
            for row in rows
        ]

    return None


@router.get("/student")
def get_student_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    settings = get_or_create_settings(db, current_user.id)
    blocks = []
    for setting in settings:
        parsed_settings = json.loads(setting.settings_json or "{}")
        blocks.append(
            {
                "block_key": setting.block_key,
                "title": STUDENT_BLOCKS.get(setting.block_key, setting.block_key),
                "is_visible": setting.is_visible,
                "position": setting.position,
                "settings": parsed_settings,
                "data": build_student_block_data(
                    db, current_user, setting.block_key, parsed_settings
                )
                if setting.is_visible
                else None,
            }
        )
    return {
        "user": {
            "id": current_user.id,
            "username": current_user.username,
            "full_name": current_user.full_name,
        },
        "blocks": blocks,
        "updated_at": datetime.now(),
    }


@router.get("/settings")
def get_dashboard_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    settings = get_or_create_settings(db, current_user.id)
    return [
        {
            "block_key": item.block_key,
            "title": STUDENT_BLOCKS.get(item.block_key, item.block_key),
            "is_visible": item.is_visible,
            "position": item.position,
            "settings": json.loads(item.settings_json or "{}"),
        }
        for item in settings
    ]


@router.put("/settings")
def update_dashboard_settings(
    data: DashboardSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    submitted = {item.block_key: item for item in data.blocks}
    if len(submitted) != len(data.blocks):
        raise HTTPException(
            status_code=422, detail="Один и тот же блок указан несколько раз"
        )
    unknown = set(submitted) - set(STUDENT_BLOCKS)
    if unknown:
        raise HTTPException(
            status_code=422, detail=f"Неизвестные блоки: {', '.join(sorted(unknown))}"
        )
    visible_positions = [item.position for item in data.blocks if item.is_visible]
    if len(visible_positions) != len(set(visible_positions)):
        raise HTTPException(
            status_code=422, detail="Порядок видимых блоков не должен повторяться"
        )

    settings = get_or_create_settings(db, current_user.id)
    by_key = {item.block_key: item for item in settings}
    for key, setting in by_key.items():
        update = submitted.get(key)
        if update is None:
            setting.is_visible = False
        else:
            setting.is_visible = update.is_visible
            setting.position = update.position
            setting.settings_json = json.dumps(update.settings, ensure_ascii=False)
    db.commit()
    return [
        {
            "block_key": item.block_key,
            "title": STUDENT_BLOCKS.get(item.block_key, item.block_key),
            "is_visible": item.is_visible,
            "position": item.position,
            "settings": json.loads(item.settings_json or "{}"),
        }
        for item in sorted(
            by_key.values(), key=lambda value: (value.position, value.block_key)
        )
    ]


TEACHER_BLOCKS = {"schedule": "Расписание", "queue": "На проверку", "current": "Текущая пара", "disciplines": "Дисциплины", "notifications": "Уведомления"}

def teacher_settings(db, user):
    existing = {row.block_key:row for row in db.scalars(select(DashboardSetting).where(DashboardSetting.user_id == user.id)).all()}
    for position, key in enumerate(TEACHER_BLOCKS, 1):
        if key not in existing:
            row=DashboardSetting(user_id=user.id,block_key=key,position=position,is_visible=True)
            db.add(row);existing[key]=row
    db.commit()
    return sorted((row for key,row in existing.items() if key in TEACHER_BLOCKS),key=lambda row:(row.position,row.block_key))

def serialize_teacher_settings(rows):
    return [dict(block_key=row.block_key,title=TEACHER_BLOCKS[row.block_key],is_visible=row.is_visible,position=row.position,settings={}) for row in rows]

@router.get("/teacher/settings")
def get_teacher_settings(db: Session=Depends(get_db), user: User=Depends(require_teacher)):
    return serialize_teacher_settings(teacher_settings(db,user))

@router.put("/teacher/settings")
def update_teacher_settings(data: DashboardSettingsUpdate, db: Session=Depends(get_db), user: User=Depends(require_teacher)):
    updates={row.block_key:row for row in data.blocks}
    if len(updates)!=len(data.blocks) or set(updates)!=set(TEACHER_BLOCKS) or len({row.position for row in data.blocks})!=len(data.blocks):
        raise HTTPException(status_code=422,detail="Некорректный набор или порядок виджетов")
    if not any(row.is_visible for row in data.blocks):
        raise HTTPException(status_code=422,detail="Оставьте хотя бы один виджет")
    rows=teacher_settings(db,user)
    for row in rows:
        update=updates[row.block_key];row.is_visible=update.is_visible;row.position=update.position
    db.commit()
    return serialize_teacher_settings(sorted(rows,key=lambda row:row.position))
