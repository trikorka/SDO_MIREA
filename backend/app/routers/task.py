import json
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, get_accessible_task, get_role_name
from app.auth.dependencies import get_current_user, require_admin, require_student
from app.database.connection import get_db
from app.models import (
    Discipline,
    GroupDiscipline,
    Submission,
    SubmissionAttempt,
    SubmissionStatus,
    Task,
    User,
)
from app.schemas.task import (
    SubmissionCreated,
    TaskCreate,
    TaskRead,
    TaskUpdate,
)
from app.services.files import read_and_validate_upload, store_upload
from app.services.notifications import notify_discipline_teachers

from app.models import SubmissionAttachment
from app.services.figma_data import attachments, task_meta, discipline_meta

router = APIRouter(prefix="/tasks", tags=["Tasks"])


def serialize_task(db: Session, task: Task, discipline_name: str, user: User) -> dict:
    submission = (
        db.scalar(
            select(Submission).where(
                Submission.task_id == task.id,
                Submission.student_id == user.id,
            )
        )
        if get_role_name(db, user) == "student"
        else None
    )
    return {
        "id": task.id,
        "discipline_id": task.discipline_id,
        "discipline_name": discipline_name,
        "title": task.title,
        "description": task.description,
        "deadline": task.deadline,
        "max_score": task.max_score,
        "display_order": task.display_order,
        **task_meta(task),
        **discipline_meta(db.get(Discipline, task.discipline_id)),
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
    stmt = select(Task, Discipline.name).join(
        Discipline, Discipline.id == Task.discipline_id
    )

    if role_name == "student":
        if current_user.group_id is None:
            return []
        stmt = stmt.join(
            GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id
        ).where(GroupDiscipline.group_id == current_user.group_id)
    elif role_name == "teacher":
        stmt = stmt.join(
            GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id
        ).where(
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_user.id
        )

    if discipline_id is not None:
        if not can_access_discipline(db, current_user, discipline_id):
            raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
        stmt = stmt.where(Task.discipline_id == discipline_id)

    rows = db.execute(
        stmt.distinct().order_by(Task.deadline, Task.display_order, Task.id)
    ).all()
    return [
        serialize_task(db, task, discipline_name, current_user)
        for task, discipline_name in rows
    ]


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
    file: UploadFile | None = File(None),
    files: list[UploadFile] | None = File(None),
    text_answer: str | None = Form(None),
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
    if existing is not None and existing.review_status != SubmissionStatus.REVISION_REQUESTED:
        raise HTTPException(
            status_code=409,
            detail="Работа по этому заданию уже отправлена. Повторный запрос не создал дубликат.",
        )

    clean_text = text_answer.strip() if text_answer and text_answer.strip() else None
    uploads = ([file] if file is not None and file.filename else []) + [f for f in (files or []) if f.filename]
    if files and any(Path(f.filename or "").suffix.lower() not in {".mp4", ".pdf", ".zip"} for f in files):
        raise HTTPException(status_code=415, detail="Разрешены MP4, PDF и ZIP")
    if len(uploads) > 5:
        raise HTTPException(status_code=422, detail="Можно прикрепить не более пяти файлов")
    has_file = bool(uploads)
    if not has_file and not clean_text:
        raise HTTPException(
            status_code=422,
            detail="Добавьте текстовый ответ или прикрепите файл для отправки работы.",
        )

    saved_files = []
    try:
        for upload in uploads:
            name, content = await read_and_validate_upload(upload)
            absolute, path = store_upload(content, Path(name).suffix.lower())
            saved_files.append((name, absolute, path, len(content)))
    except Exception:
        for _, absolute, _, _ in saved_files:
            absolute.unlink(missing_ok=True)
        raise
    display_name = saved_files[0][0] if saved_files else None
    stored_path = saved_files[0][2] if saved_files else None

    now = datetime.utcnow()
    is_resubmission = existing is not None
    if existing is None:
        submission = Submission(
            task_id=task.id,
            student_id=current_user.id,
            file_name=display_name,
            file_path=stored_path,
            text_answer=clean_text,
            attempt_number=1,
            submitted_at=now,
            review_status=SubmissionStatus.SUBMITTED,
        )
        db.add(submission)
    else:
        existing.attempt_number = (existing.attempt_number or 1) + 1
        existing.file_name = display_name
        existing.file_path = stored_path
        existing.text_answer = clean_text
        existing.submitted_at = now
        existing.review_status = SubmissionStatus.SUBMITTED
        submission = existing

    try:
        db.flush()
        attempt = SubmissionAttempt(
            submission_id=submission.id,
            attempt_number=submission.attempt_number,
            text_answer=clean_text,
            file_name=display_name,
            file_path=stored_path,
            submitted_at=now,
        )
        db.add(attempt)
        for name, _, path, size in saved_files:
            db.add(SubmissionAttachment(submission_id=submission.id, attempt_number=submission.attempt_number, file_name=name, file_path=path, size_bytes=size))
        action_label = (
            f"Повторная отправка (попытка №{submission.attempt_number})"
            if is_resubmission
            else "Новая работа на проверку"
        )
        notify_discipline_teachers(
            db,
            current_user.group_id,
            task.discipline_id,
            title=action_label,
            message=f"Студент {current_user.full_name} отправил работу по заданию «{task.title}».",
        )
        db.commit()
        db.refresh(submission)
    except IntegrityError:
        db.rollback()
        for _, absolute, _, _ in saved_files:
            absolute.unlink(missing_ok=True)
        raise HTTPException(
            status_code=409,
            detail="Работа уже была отправлена. Существующая отправка сохранена.",
        )
    except Exception:
        db.rollback()
        for _, absolute, _, _ in saved_files:
            absolute.unlink(missing_ok=True)
        raise

    return {
        "id": submission.id,
        "task_id": submission.task_id,
        "student_id": submission.student_id,
        "file_name": submission.file_name,
        "text_answer": submission.text_answer,
        "attempt_number": submission.attempt_number,
        "submitted_at": submission.submitted_at,
        "review_status": submission.review_status.value,
        "file_url": f"/submissions/{submission.id}/file" if submission.file_path else None,
        "attachments": attachments(db, submission),
        "message": (
            f"Работа повторно отправлена (попытка №{submission.attempt_number})"
            if is_resubmission
            else "Работа успешно отправлена"
        ),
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
    fields = data.model_dump(mode="json", exclude={"examples"})
    fields["deadline"] = data.deadline
    fields["examples_json"] = json.dumps([ex.model_dump(mode="json") for ex in data.examples], ensure_ascii=False)
    task = Task(**fields)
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
        **task_meta(task),
        **discipline_meta(db.get(Discipline, task.discipline_id)),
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
    if "examples" in changes:
        changes.pop("examples")
        changes["examples_json"] = json.dumps([ex.model_dump(mode="json") for ex in (data.examples or [])], ensure_ascii=False)
    if not changes:
        raise HTTPException(status_code=422, detail="Не переданы данные для изменения")
    required_fields = {
        "discipline_id",
        "title",
        "description",
        "deadline",
        "max_score",
        "display_order",
        "category",
    }
    if any(key in changes and changes[key] is None for key in required_fields):
        raise HTTPException(
            status_code=422, detail="Обязательные поля задания не могут быть null"
        )
    if (
        "discipline_id" in changes
        and db.get(Discipline, changes["discipline_id"]) is None
    ):
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    if "title" in changes:
        changes["title"] = changes["title"].strip()
        if not changes["title"]:
            raise HTTPException(
                status_code=422, detail="Название задания не может быть пустым"
            )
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
        **task_meta(task),
        **discipline_meta(db.get(Discipline, task.discipline_id)),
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
        raise HTTPException(
            status_code=409,
            detail="Нельзя удалить задание: уже существуют отправленные работы",
        )
    return None
