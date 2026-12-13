from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, get_accessible_task, get_role_name
from app.auth.dependencies import get_current_user, require_admin, require_student
from app.database.connection import get_db
from app.models import Discipline, GroupDiscipline, Submission, SubmissionStatus, Task, User
from app.schemas.task import (
    SubmissionCreated,
    TaskCreate,
    TaskRead,
    TaskUpdate,
)
from app.services.files import read_and_validate_upload, store_upload

router = APIRouter(prefix="/tasks", tags=["Tasks"])


def serialize_task(db: Session, task: Task, discipline_name: str, user: User) -> dict:
    submission = db.scalar(
        select(Submission).where(
            Submission.task_id == task.id,
            Submission.student_id == user.id,
        )
    ) if get_role_name(db, user) == "student" else None
    return {
        "id": task.id,
        "discipline_id": task.discipline_id,
        "discipline_name": discipline_name,
        "title": task.title,
        "description": task.description,
        "deadline": task.deadline,
        "max_score": task.max_score,
        "display_order": task.display_order,
        "submission_status": submission.review_status.value if submission else None,
        "submission_id": submission.id if submission else None,
    }


@router.get("/", response_model=list[TaskRead])
def list_tasks(
    discipline_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    stmt = select(Task, Discipline.name).join(Discipline, Discipline.id == Task.discipline_id)

    if role_name == "student":
        if current_user.group_id is None:
            return []
        stmt = (
            stmt.join(GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id)
            .where(GroupDiscipline.group_id == current_user.group_id)
        )
    elif role_name == "teacher":
        stmt = (
            stmt.join(GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id)
            .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_user.id)
        )

    if discipline_id is not None:
        if not can_access_discipline(db, current_user, discipline_id):
            raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
        stmt = stmt.where(Task.discipline_id == discipline_id)

    rows = db.execute(
        stmt.distinct().order_by(Task.deadline, Task.display_order, Task.id)
    ).all()
    return [serialize_task(db, task, discipline_name, current_user) for task, discipline_name in rows]


@router.get("/{task_id}", response_model=TaskRead)
def read_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = get_accessible_task(db, current_user, task_id)
    discipline = db.get(Discipline, task.discipline_id)
    return serialize_task(db, task, discipline.name, current_user)


@router.post(
    "/{task_id}/submissions",
    response_model=SubmissionCreated,
    status_code=status.HTTP_201_CREATED,
)
async def submit_task(
    task_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    task = get_accessible_task(db, current_user, task_id)
    existing = db.scalar(
        select(Submission).where(
            Submission.task_id == task.id,
            Submission.student_id == current_user.id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="Работа по этому заданию уже отправлена. Повторный запрос не создал дубликат.",
        )

    display_name, content = await read_and_validate_upload(file)
    extension = Path(display_name).suffix.lower()
    absolute_path, stored_path = store_upload(content, extension)
    submission = Submission(
        task_id=task.id,
        student_id=current_user.id,
        file_name=display_name,
        file_path=stored_path,
        submitted_at=datetime.utcnow(),
        review_status=SubmissionStatus.SUBMITTED,
    )
    db.add(submission)
    try:
        db.commit()
        db.refresh(submission)
    except IntegrityError:
        db.rollback()
        absolute_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=409,
            detail="Работа уже была отправлена. Существующая отправка сохранена.",
        )
    except Exception:
        db.rollback()
        absolute_path.unlink(missing_ok=True)
        raise

    return {
        "id": submission.id,
        "task_id": submission.task_id,
        "student_id": submission.student_id,
        "file_name": submission.file_name,
        "submitted_at": submission.submitted_at,
        "review_status": submission.review_status.value,
        "file_url": f"/submissions/{submission.id}/file",
        "message": "Работа успешно отправлена",
    }


@router.post("/", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
def create_task(
    data: TaskCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    discipline = db.get(Discipline, data.discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    task = Task(**data.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return {
        "id": task.id,
        "discipline_id": task.discipline_id,
        "discipline_name": discipline.name,
        "title": task.title,
        "description": task.description,
        "deadline": task.deadline,
        "max_score": task.max_score,
        "display_order": task.display_order,
        "submission_status": None,
        "submission_id": None,
    }


@router.patch("/{task_id}", response_model=TaskRead)
def update_task(
    task_id: int,
    data: TaskUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задание не найдено")
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Не переданы данные для изменения")
    required_fields = {"discipline_id", "title", "description", "deadline", "max_score", "display_order"}
    if any(key in changes and changes[key] is None for key in required_fields):
        raise HTTPException(status_code=422, detail="Обязательные поля задания не могут быть null")
    if "discipline_id" in changes and db.get(Discipline, changes["discipline_id"]) is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    if "title" in changes:
        changes["title"] = changes["title"].strip()
        if not changes["title"]:
            raise HTTPException(status_code=422, detail="Название задания не может быть пустым")
    for key, value in changes.items():
        setattr(task, key, value)
    db.commit()
    db.refresh(task)
    discipline = db.get(Discipline, task.discipline_id)
    return {
        "id": task.id,
        "discipline_id": task.discipline_id,
        "discipline_name": discipline.name,
        "title": task.title,
        "description": task.description,
        "deadline": task.deadline,
        "max_score": task.max_score,
        "display_order": task.display_order,
        "submission_status": None,
        "submission_id": None,
    }


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задание не найдено")
    db.delete(task)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Нельзя удалить задание: уже существуют отправленные работы")
    return None
