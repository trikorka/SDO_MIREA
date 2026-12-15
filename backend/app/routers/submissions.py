import mimetypes
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.access import get_accessible_submission, get_role_name
from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import (
    Grade,
    Role,
    Submission,
    SubmissionAttempt,
    SubmissionComment,
    Task,
    User,
)
from app.schemas.review import SubmissionCommentCreate
from app.services.files import resolve_stored_path
from app.services.notifications import create_notification, notify_discipline_teachers

from app.models import SubmissionAttachment
from app.services.figma_data import attachments

router = APIRouter(prefix="/submissions", tags=["Submissions"])


def serialize_attempts(db: Session, submission: Submission) -> list[dict]:
    attempts = db.scalars(
        select(SubmissionAttempt)
        .where(SubmissionAttempt.submission_id == submission.id)
        .order_by(SubmissionAttempt.attempt_number.desc(), SubmissionAttempt.id.desc())
    ).all()
    if not attempts:
        return [
            {
                "id": 0,
                "attempt_number": submission.attempt_number or 1,
                "text_answer": submission.text_answer,
                "file_name": submission.file_name,
                "file_url": f"/submissions/{submission.id}/file"
                if submission.file_path
                else None,
                "submitted_at": submission.submitted_at,
            }
        ]
    return [
        {
            "id": item.id,
            "attempt_number": item.attempt_number,
            "text_answer": item.text_answer,
            "file_name": item.file_name,
            "file_url": f"/submissions/{submission.id}/attempts/{item.id}/file"
            if item.file_path
            else None,
            "submitted_at": item.submitted_at,
        }
        for item in attempts
    ]


def serialize_comments(db: Session, submission_id: int) -> list[dict]:
    rows = db.execute(
        select(SubmissionComment, User.full_name, Role.name)
        .join(User, User.id == SubmissionComment.author_id)
        .join(Role, Role.id == User.role_id)
        .where(SubmissionComment.submission_id == submission_id)
        .order_by(SubmissionComment.created_at.asc(), SubmissionComment.id.asc())
    ).all()
    return [
        {
            "id": comment.id,
            "submission_id": comment.submission_id,
            "author_id": comment.author_id,
            "author_name": author_name,
            "author_role": author_role,
            "content": comment.content,
            "created_at": comment.created_at,
        }
        for comment, author_name, author_role in rows
    ]


@router.get("/mine")
def list_my_submissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if get_role_name(db, current_user) != "student":
        raise HTTPException(
            status_code=403, detail="Этот маршрут предназначен для студентов"
        )

    rows = db.execute(
        select(Submission, Task.max_score, Grade.score, Grade.comment)
        .join(Task, Task.id == Submission.task_id)
        .outerjoin(Grade, Grade.submission_id == Submission.id)
        .where(Submission.student_id == current_user.id)
        .order_by(Submission.submitted_at.desc(), Submission.id.desc())
    ).all()

    result = []
    for row, max_score, grade_score, grade_comment in rows:
        comments_count = (
            db.scalar(
                select(func.count(SubmissionComment.id)).where(
                    SubmissionComment.submission_id == row.id
                )
            )
            or 0
        )
        result.append(
            {
                "id": row.id,
                "task_id": row.task_id,
                "file_name": row.file_name,
                "attachments": attachments(db, row),
                "text_answer": row.text_answer,
                "attempt_number": row.attempt_number or 1,
                "submitted_at": row.submitted_at,
                "review_status": row.review_status.value,
                "file_url": f"/submissions/{row.id}/file" if row.file_path else None,
                "score": grade_score,
                "max_score": max_score,
                "grade_comment": grade_comment,
                "comments_count": comments_count,
            }
        )
    return result


@router.get("/{submission_id}/file")
def download_submission_file(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    if not submission.file_path or not submission.file_name:
        raise HTTPException(status_code=404, detail="К этой работе не прикреплён файл")
    path = resolve_stored_path(submission.file_path)
    content_type, _ = mimetypes.guess_type(submission.file_name)
    return FileResponse(
        path,
        media_type=content_type or "application/octet-stream",
        filename=submission.file_name,
    )


@router.get("/{submission_id}/attachments/{attachment_id}/file")
def download_attachment(submission_id: int, attachment_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    submission = get_accessible_submission(db, current_user, submission_id)
    attachment = db.get(SubmissionAttachment, attachment_id)
    if attachment is None or attachment.submission_id != submission.id:
        raise HTTPException(status_code=404, detail="Вложение не найдено")
    media_type, _ = mimetypes.guess_type(attachment.file_name)
    return FileResponse(resolve_stored_path(attachment.file_path), media_type=media_type or "application/octet-stream", filename=attachment.file_name)


@router.get("/{submission_id}/attempts")
def list_submission_attempts(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    return serialize_attempts(db, submission)


@router.get("/{submission_id}/attempts/{attempt_id}/file")
def download_attempt_file(
    submission_id: int,
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    attempt = db.scalar(
        select(SubmissionAttempt).where(
            SubmissionAttempt.id == attempt_id,
            SubmissionAttempt.submission_id == submission.id,
        )
    )
    if attempt is None or not attempt.file_path or not attempt.file_name:
        raise HTTPException(status_code=404, detail="Файл попытки не найден")
    path = resolve_stored_path(attempt.file_path)
    content_type, _ = mimetypes.guess_type(attempt.file_name)
    return FileResponse(
        path,
        media_type=content_type or "application/octet-stream",
        filename=attempt.file_name,
    )


@router.get("/{submission_id}/comments")
def list_submission_comments(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    return serialize_comments(db, submission.id)


@router.post("/{submission_id}/comments", status_code=status.HTTP_201_CREATED)
def add_submission_comment(
    submission_id: int,
    data: SubmissionCommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    content = data.content.strip()
    if not content:
        raise HTTPException(status_code=422, detail="Комментарий не может быть пустым")

    comment = SubmissionComment(
        submission_id=submission.id,
        author_id=current_user.id,
        content=content,
        created_at=datetime.now(),
    )
    db.add(comment)
    db.flush()

    role_name = get_role_name(db, current_user)
    task = db.get(Task, submission.task_id)
    task_title = task.title if task else f"Задание #{submission.task_id}"
    if role_name in {"teacher", "admin"}:
        create_notification(
            db,
            submission.student_id,
            title=f"Комментарий к работе: {task_title}",
            message=f"{current_user.full_name}: {content[:180]}",
        )
    elif role_name == "student" and task is not None:
        notify_discipline_teachers(
            db,
            current_user.group_id,
            task.discipline_id,
            title=f"Комментарий студента: {task_title}",
            message=f"{current_user.full_name}: {content[:180]}",
        )

    db.commit()
    db.refresh(comment)
    return {
        "id": comment.id,
        "submission_id": comment.submission_id,
        "author_id": comment.author_id,
        "author_name": current_user.full_name,
        "author_role": role_name,
        "content": comment.content,
        "created_at": comment.created_at,
    }
