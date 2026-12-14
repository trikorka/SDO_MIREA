from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline
from app.auth.dependencies import require_student
from app.database.connection import get_db
from app.models import (
    AcademicEvent,
    Attendance,
    Discipline,
    Grade,
    Group,
    GroupDiscipline,
    Lesson,
    Role,
    StudyMaterial,
    Submission,
    SubmissionStatus,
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
        result.append(
            {
                "id": discipline.id,
                "name": discipline.name,
                "description": discipline.description,
                "score_total": summary["score_total"],
                "score_max": summary["score_max"],
                "attendance_percent": summary["attendance"]["percent"],
                "attendance_present": summary["attendance"]["present"],
                "attendance_total": summary["attendance"]["total_lessons"],
                "materials_count": len(summary["materials"]),
                "tasks_count": len(summary["tasks"]),
            }
        )
    return result


def build_discipline_summary(db: Session, student: User, discipline_id: int) -> dict:
    if not can_access_discipline(db, student, discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    group = db.get(Group, student.group_id) if student.group_id is not None else None

    task_rows = db.execute(
        select(Task)
        .where(Task.discipline_id == discipline_id)
        .order_by(Task.display_order, Task.deadline)
    ).scalars().all()
    tasks = []
    for task in task_rows:
        submission = db.scalar(
            select(Submission).where(
                Submission.task_id == task.id,
                Submission.student_id == student.id,
            )
        )
        grade = (
            db.scalar(select(Grade).where(Grade.submission_id == submission.id))
            if submission is not None
            else None
        )
        tasks.append(
            {
                "id": task.id,
                "title": task.title,
                "description": task.description,
                "deadline": task.deadline,
                "max_score": task.max_score,
                "submission_id": submission.id if submission else None,
                "submission_status": submission.review_status.value if submission else None,
                "submission_file_name": submission.file_name if submission else None,
                "attempt_number": submission.attempt_number if submission else 0,
                "score": grade.score if grade else None,
                "grade_comment": grade.comment if grade else None,
                "graded_at": grade.graded_at if grade else None,
            }
        )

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
    score_max = sum(float(t["max_score"]) for t in tasks) if tasks else sum(float(item["max_score"]) for item in grades)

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
    attendance_present = sum(
        1 for attendance, _, _ in attendance_rows if attendance.status.value == "present"
    )
    attendance_excused = sum(
        1 for attendance, _, _ in attendance_rows if attendance.status.value == "excused"
    )
    attendance_absent = sum(
        1 for attendance, _, _ in attendance_rows if attendance.status.value == "absent"
    )
    attendance = {
        "total_lessons": attendance_total,
        "present": attendance_present,
        "excused": attendance_excused,
        "absent": attendance_absent,
        "percent": round(
            (attendance_present + attendance_excused) / attendance_total * 100, 1
        )
        if attendance_total
        else 0,
    }
    history = [
        {
            "lesson_topic": topic,
            "starts_at": starts_at,
            "status": record.status.value,
        }
        for record, topic, starts_at in attendance_rows
    ]

    # Teachers assigned to this discipline (for this group or discipline default)
    teacher_ids: set[int] = set()
    if discipline.teacher_id is not None:
        teacher_ids.add(discipline.teacher_id)
    if student.group_id is not None:
        gd_teacher_ids = db.scalars(
            select(GroupDiscipline.teacher_id).where(
                GroupDiscipline.discipline_id == discipline_id,
                GroupDiscipline.group_id == student.group_id,
                GroupDiscipline.teacher_id.is_not(None),
            )
        ).all()
        teacher_ids.update(gd_teacher_ids)

    teacher_users = (
        db.scalars(
            select(User).where(User.id.in_(teacher_ids)).order_by(User.full_name)
        ).all()
        if teacher_ids
        else []
    )
    teachers = [
        {
            "id": t.id,
            "full_name": t.full_name,
            "username": t.username,
        }
        for t in teacher_users
    ]

    # Group classmates + attendance matrix for this discipline
    classmates = (
        db.scalars(
            select(User)
            .join(Role, Role.id == User.role_id)
            .where(User.group_id == student.group_id, Role.name == "student")
            .order_by(User.full_name)
        ).all()
        if student.group_id is not None
        else []
    )
    participants = [
        {
            "id": mate.id,
            "full_name": mate.full_name,
            "username": mate.username,
            "is_current_user": mate.id == student.id,
        }
        for mate in classmates
    ]

    discipline_lessons = (
        db.scalars(
            select(Lesson)
            .where(
                Lesson.group_id == student.group_id,
                Lesson.discipline_id == discipline_id,
            )
            .order_by(Lesson.starts_at.asc(), Lesson.id.asc())
        ).all()
        if student.group_id is not None
        else []
    )
    lesson_ids = [les.id for les in discipline_lessons]
    all_att_rows = (
        db.scalars(
            select(Attendance).where(Attendance.lesson_id.in_(lesson_ids))
        ).all()
        if lesson_ids
        else []
    )
    att_lookup: dict[tuple[int, int], str] = {
        (row.student_id, row.lesson_id): row.status.value for row in all_att_rows
    }

    # Put current user first in attendance matrix (matches Figma student matrix)
    ordered_mates = sorted(
        classmates, key=lambda u: (0 if u.id == student.id else 1, u.full_name)
    )
    matrix_students = []
    for mate in ordered_mates:
        marks: dict[str, str | None] = {}
        present_cnt = 0
        marked_cnt = 0
        for les in discipline_lessons:
            st = att_lookup.get((mate.id, les.id))
            marks[str(les.id)] = st
            if st is not None:
                marked_cnt += 1
                if st in {"present", "excused"}:
                    present_cnt += 1
        matrix_students.append(
            {
                "student_id": mate.id,
                "full_name": mate.full_name,
                "is_current_user": mate.id == student.id,
                "marks": marks,
                "present_count": present_cnt,
                "total_count": marked_cnt or len(discipline_lessons),
                "percent": round(present_cnt / marked_cnt * 100) if marked_cnt else 0,
            }
        )

    attendance_matrix = {
        "group_name": group.name if group else None,
        "lessons": [
            {
                "id": les.id,
                "starts_at": les.starts_at,
                "topic": les.topic,
            }
            for les in discipline_lessons
        ],
        "students": matrix_students,
    }

    material_rows = db.execute(
        select(StudyMaterial, User.full_name)
        .join(User, User.id == StudyMaterial.uploaded_by_id)
        .where(StudyMaterial.discipline_id == discipline_id)
        .order_by(StudyMaterial.created_at.desc(), StudyMaterial.id.desc())
    ).all()
    materials = [
        {
            "id": mat.id,
            "discipline_id": mat.discipline_id,
            "discipline_name": discipline.name,
            "title": mat.title,
            "description": mat.description,
            "file_name": mat.file_name,
            "file_url": f"/materials/{mat.id}/file" if mat.file_path else None,
            "external_url": mat.external_url,
            "uploaded_by_name": author_name,
            "created_at": mat.created_at,
        }
        for mat, author_name in material_rows
    ]

    return {
        "discipline": {
            "id": discipline.id,
            "name": discipline.name,
            "description": discipline.description,
        },
        "group_name": group.name if group else None,
        "score_total": score_total,
        "score_max": score_max,
        "grades": grades,
        "tasks": tasks,
        "attendance": attendance,
        "attendance_history": history,
        "attendance_matrix": attendance_matrix,
        "teachers": teachers,
        "participants": participants,
        "materials": materials,
    }


@router.get("/disciplines/{discipline_id}")
def get_student_discipline(
    discipline_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return build_discipline_summary(db, current_user, discipline_id)


@router.get("/retakes")
def get_student_retakes(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    if current_user.group_id is None:
        return {"items": [], "events": []}

    now = datetime.now()
    task_rows = db.execute(
        select(Task, Discipline.name)
        .join(Discipline, Discipline.id == Task.discipline_id)
        .join(GroupDiscipline, GroupDiscipline.discipline_id == Task.discipline_id)
        .where(GroupDiscipline.group_id == current_user.group_id)
        .order_by(Task.deadline.asc())
    ).all()

    retake_items = []
    for task, discipline_name in task_rows:
        submission = db.scalar(
            select(Submission).where(
                Submission.task_id == task.id,
                Submission.student_id == current_user.id,
            )
        )
        grade = (
            db.scalar(select(Grade).where(Grade.submission_id == submission.id))
            if submission is not None
            else None
        )

        reason = None
        if submission is not None and submission.review_status == SubmissionStatus.REVISION_REQUESTED:
            reason = "revision_requested"
        elif grade is not None and task.max_score > 0 and (grade.score / task.max_score) < 0.6:
            reason = "low_score"
        elif submission is None and task.deadline < now:
            reason = "overdue"

        if reason is not None:
            retake_items.append(
                {
                    "task_id": task.id,
                    "task_title": task.title,
                    "discipline_id": task.discipline_id,
                    "discipline_name": discipline_name,
                    "deadline": task.deadline,
                    "max_score": task.max_score,
                    "score": grade.score if grade else None,
                    "submission_id": submission.id if submission else None,
                    "submission_status": submission.review_status.value
                    if submission
                    else None,
                    "reason": reason,
                    "comment": grade.comment if grade else None,
                }
            )

    event_rows = db.execute(
        select(AcademicEvent, Discipline.name)
        .outerjoin(Discipline, Discipline.id == AcademicEvent.discipline_id)
        .where(
            AcademicEvent.event_type == "retake",
            or_(
                AcademicEvent.group_id.is_(None),
                AcademicEvent.group_id == current_user.group_id,
            ),
        )
        .order_by(AcademicEvent.starts_at.asc())
    ).all()

    events = [
        {
            "id": ev.id,
            "title": ev.title,
            "description": ev.description,
            "discipline_name": disc_name,
            "starts_at": ev.starts_at,
            "location": ev.location,
        }
        for ev, disc_name in event_rows
    ]

    return {"items": retake_items, "events": events}
