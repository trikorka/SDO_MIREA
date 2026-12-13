import mimetypes

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.access import get_accessible_submission, get_role_name
from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Submission, User
from app.services.files import resolve_stored_path

router = APIRouter(prefix="/submissions", tags=["Submissions"])


@router.get("/mine")
def list_my_submissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if get_role_name(db, current_user) != "student":
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Этот маршрут предназначен для студентов")

    rows = db.scalars(
        select(Submission)
        .where(Submission.student_id == current_user.id)
        .order_by(Submission.submitted_at.desc(), Submission.id.desc())
    ).all()
    return [
        {
            "id": row.id,
            "task_id": row.task_id,
            "file_name": row.file_name,
            "submitted_at": row.submitted_at,
            "review_status": row.review_status.value,
            "file_url": f"/submissions/{row.id}/file",
        }
        for row in rows
    ]


@router.get("/{submission_id}/file")
def download_submission_file(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    submission = get_accessible_submission(db, current_user, submission_id)
    path = resolve_stored_path(submission.file_path)
    content_type, _ = mimetypes.guess_type(submission.file_name)
    return FileResponse(
        path,
        media_type=content_type or "application/octet-stream",
        filename=submission.file_name,
    )
