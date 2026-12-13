from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline
from app.auth.dependencies import require_student
from app.database.connection import get_db
from app.models import (
    Attendance,
    Discipline,
    Grade,
    GroupDiscipline,
    Lesson,
    Submission,
    Task,
    User,
)

router = APIRouter(prefix="/student", tags=["Student"])


@router.get("/disciplines")
def list_student_disciplines(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    if current_user.group_id is None:
        return []
    rows = db.execute(
        select(Discipline)
        .join(GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id)
        .where(GroupDiscipline.group_id == current_user.group_id)
        .order_by(Discipline.name)
    ).scalars().all()
    result = []
    for discipline in rows:
        summary = build_discipline_summary(db, current_user, discipline.id)
        result.append({
            "id": discipline.id,
            "name": discipline.name,
            "description": discipline.description,
            "score_total": summary["score_total"],
            "score_max": summary["score_max"],
            "attendance_percent": summary["attendance"]["percent"],
        })
    return result


def build_discipline_summary(db: Session, student: User, discipline_id: int) -> dict:
    if not can_access_discipline(db, student, discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    task_rows = db.execute(
        select(Task).where(Task.discipline_id == discipline_id)
        .order_by(Task.display_order, Task.deadline)
    ).scalars().all()
    tasks = []
    for task in task_rows:
        submission = db.scalar(select(Submission).where(
            Submission.task_id == task.id,
            Submission.student_id == student.id,
        ))
        tasks.append({
            "id": task.id,
            "title": task.title,
            "description": task.description,
            "deadline": task.deadline,
            "max_score": task.max_score,
            "submission_id": submission.id if submission else None,
            "submission_status": submission.review_status.value if submission else None,
            "submission_file_name": submission.file_name if submission else None,
        })

    grade_rows = db.execute(
        select(Grade, Task.title, Task.max_score)
        .join(Submission, Submission.id == Grade.submission_id)
        .join(Task, Task.id == Submission.task_id)
        .where(
            Submission.student_id == student.id,
            Task.discipline_id == discipline_id,
        )
        .order_by(Grade.graded_at.desc())
    ).all()
    grades = [
        {
            "id": grade.id,
            "task_title": task_title,
            "score": grade.score,
            "max_score": max_score,
            "comment": grade.comment,
            "graded_at": grade.graded_at,
        }
        for grade, task_title, max_score in grade_rows
    ]
    score_total = sum(float(item["score"]) for item in grades)
    score_max = sum(float(item["max_score"]) for item in grades)

    attendance_rows = db.execute(
        select(Attendance, Lesson.topic, Lesson.starts_at)
        .join(Lesson, Lesson.id == Attendance.lesson_id)
        .where(
            Lesson.group_id == student.group_id,
            Lesson.discipline_id == discipline_id,
            Attendance.student_id == student.id,
        )
        .order_by(Lesson.starts_at.desc())
    ).all()
    attendance_total = len(attendance_rows)
    attendance_present = sum(1 for attendance, _, _ in attendance_rows if attendance.status.value == "present")
    attendance = {
        "total_lessons": attendance_total,
        "present": attendance_present,
        "absent": attendance_total - attendance_present,
        "percent": round(attendance_present / attendance_total * 100, 1) if attendance_total else 0,
    }
    history = [
        {
            "lesson_topic": topic,
            "starts_at": starts_at,
            "status": record.status.value,
        }
        for record, topic, starts_at in attendance_rows
    ]
    return {
        "discipline": {
            "id": discipline.id,
            "name": discipline.name,
            "description": discipline.description,
        },
        "score_total": score_total,
        "score_max": score_max,
        "grades": grades,
        "tasks": tasks,
        "attendance": attendance,
        "attendance_history": history,
    }


@router.get("/disciplines/{discipline_id}")
def get_student_discipline(
    discipline_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return build_discipline_summary(db, current_user, discipline_id)
