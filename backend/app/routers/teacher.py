from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import get_accessible_submission, get_role_name, teacher_assignment_exists, teacher_owns_group
from app.auth.dependencies import require_teacher
from app.database.connection import get_db
from app.models import (
    Attendance,
    AttendanceStatus,
    Discipline,
    Group,
    GroupDiscipline,
    Grade,
    Lesson,
    Role,
    Submission,
    SubmissionStatus,
    Task,
    User,
)
from app.schemas.attendance import AttendanceUpdate

router = APIRouter(prefix="/teacher", tags=["Teacher"])


def teacher_submissions_query(db: Session, teacher: User, discipline_id: int | None, group_id: int | None, review_status: str | None):
    query = (
        select(Submission, Task, Discipline, User, Group.name)
        .join(Task, Task.id == Submission.task_id)
        .join(Discipline, Discipline.id == Task.discipline_id)
        .join(User, User.id == Submission.student_id)
        .join(Group, Group.id == User.group_id)
        .join(
            GroupDiscipline,
            and_(
                GroupDiscipline.group_id == User.group_id,
                GroupDiscipline.discipline_id == Task.discipline_id,
            ),
        )
        .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == teacher.id)
    )
    if discipline_id is not None:
        if not db.scalar(select(GroupDiscipline.id).join(
            Discipline, Discipline.id == GroupDiscipline.discipline_id
        ).where(
            GroupDiscipline.discipline_id == discipline_id,
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == teacher.id,
        )):
            raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
        query = query.where(Task.discipline_id == discipline_id)
    if group_id is not None:
        if not teacher_owns_group(db, teacher.id, group_id):
            raise HTTPException(status_code=403, detail="Нет доступа к этой группе")
        query = query.where(User.group_id == group_id)
    if review_status is not None:
        allowed = {item.value for item in SubmissionStatus}
        if review_status not in allowed:
            raise HTTPException(status_code=422, detail="Неизвестный статус отправки")
        query = query.where(Submission.review_status == review_status)
    return query


def submission_card(row) -> dict:
    submission, task, discipline, student, group_name = row
    return {
        "id": submission.id,
        "task_id": task.id,
        "task_title": task.title,
        "discipline_id": discipline.id,
        "discipline_name": discipline.name,
        "group_id": student.group_id,
        "group_name": group_name,
        "student_id": student.id,
        "student_name": student.full_name,
        "file_name": submission.file_name,
        "file_url": f"/submissions/{submission.id}/file",
        "submitted_at": submission.submitted_at,
        "review_status": getattr(
            submission.review_status,
            "value",
            submission.review_status
        ),
    }


@router.get("/disciplines")
def list_teacher_disciplines(
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    rows = db.execute(
        select(Discipline, Group, GroupDiscipline.teacher_id)
        .join(GroupDiscipline, GroupDiscipline.discipline_id == Discipline.id)
        .join(Group, Group.id == GroupDiscipline.group_id)
        .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_teacher.id)
        .order_by(Discipline.name, Group.name)
    ).all()
    return [
        {
            "discipline_id": discipline.id,
            "discipline_name": discipline.name,
            "group_id": group.id,
            "group_name": group.name,
        }
        for discipline, group, _ in rows
    ]


@router.get("/dashboard")
def get_teacher_dashboard(
    discipline_id: int | None = None,
    group_id: int | None = None,
    review_status: str | None = None,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    query = teacher_submissions_query(db, current_teacher, discipline_id, group_id, review_status)
    rows = db.execute(query.order_by(Submission.submitted_at.desc(), Submission.id.desc())).all()
    cards = [submission_card(row) for row in rows]
    counts = {"submitted": 0, "in_review": 0, "reviewed": 0, "revision_requested": 0, "total": len(cards)}
    for card in cards:
        counts[card["review_status"]] += 1

    upcoming_query = (
        select(Lesson, Discipline.name, Group.name)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .join(Group, Group.id == Lesson.group_id)
        .join(
            GroupDiscipline,
            and_(
                GroupDiscipline.group_id == Lesson.group_id,
                GroupDiscipline.discipline_id == Lesson.discipline_id,
            ),
        )
        .where(
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_teacher.id,
            Lesson.starts_at >= datetime.now(),
        )
        .order_by(Lesson.starts_at)
        .limit(5)
    )
    upcoming_rows = db.execute(upcoming_query).all()
    return {
        "disciplines": list_teacher_disciplines(db, current_teacher),
        "filters": {"discipline_id": discipline_id, "group_id": group_id, "review_status": review_status},
        "counts": counts,
        "submissions": cards,
        "upcoming_lessons": [
            {
                "id": lesson.id,
                "discipline_name": discipline_name,
                "group_name": group_name,
                "starts_at": lesson.starts_at,
                "topic": lesson.topic,
            }
            for lesson, discipline_name, group_name in upcoming_rows
        ],
    }


@router.get("/submissions")
def list_teacher_submissions(
    discipline_id: int | None = None,
    group_id: int | None = None,
    review_status: str | None = None,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    rows = db.execute(
        teacher_submissions_query(db, current_teacher, discipline_id, group_id, review_status)
        .order_by(Submission.submitted_at.desc(), Submission.id.desc())
    ).all()
    return [submission_card(row) for row in rows]


@router.get("/submissions/{submission_id}")
def get_teacher_submission(
    submission_id: int,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    submission = get_accessible_submission(db, current_teacher, submission_id)
    task = db.get(Task, submission.task_id)
    discipline = db.get(Discipline, task.discipline_id)
    student = db.get(User, submission.student_id)
    group = db.get(Group, student.group_id)
    return submission_card((submission, task, discipline, student, group.name if group else ""))


@router.get("/attendance/options")
def get_attendance_options(
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    group_rows = db.execute(
        select(Group).join(GroupDiscipline, GroupDiscipline.group_id == Group.id)
        .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
        .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_teacher.id)
        .distinct().order_by(Group.name)
    ).scalars().all()
    lesson_rows = db.execute(
        select(Lesson, Discipline.name, Group.name)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .join(Group, Group.id == Lesson.group_id)
        .join(GroupDiscipline, and_(
            GroupDiscipline.group_id == Lesson.group_id,
            GroupDiscipline.discipline_id == Lesson.discipline_id,
        ))
        .where(func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_teacher.id)
        .order_by(Lesson.starts_at.desc())
    ).all()
    return {
        "groups": [{"id": group.id, "name": group.name} for group in group_rows],
        "lessons": [
            {
                "id": lesson.id,
                "discipline_name": discipline_name,
                "group_name": group_name,
                "starts_at": lesson.starts_at,
                "topic": lesson.topic,
            }
            for lesson, discipline_name, group_name in lesson_rows
        ],
    }


@router.get("/lessons/{lesson_id}/attendance")
def get_lesson_attendance(
    lesson_id: int,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Занятие не найдено")
    if not teacher_assignment_exists(db, current_teacher.id, lesson.group_id, lesson.discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к посещаемости этого занятия")

    students = db.execute(
        select(User.id, User.full_name, Attendance.status)
        .join(Role, Role.id == User.role_id)
        .outerjoin(
            Attendance,
            and_(Attendance.student_id == User.id, Attendance.lesson_id == lesson.id),
        )
        .where(User.group_id == lesson.group_id, Role.name == "student")
        .order_by(User.full_name)
    ).all()
    return {
        "lesson_id": lesson.id,
        "group_id": lesson.group_id,
        "discipline_id": lesson.discipline_id,
        "students": [
            {
                "student_id": student_id,
                "full_name": full_name,
                "status": attendance_status.value if attendance_status else None,
            }
            for student_id, full_name, attendance_status in students
        ],
    }


@router.put("/lessons/{lesson_id}/attendance")
def save_lesson_attendance(
    lesson_id: int,
    data: AttendanceUpdate,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Занятие не найдено")
    if not teacher_assignment_exists(db, current_teacher.id, lesson.group_id, lesson.discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к посещаемости этого занятия")

    submitted_ids = [record.student_id for record in data.records]
    if len(submitted_ids) != len(set(submitted_ids)):
        raise HTTPException(status_code=422, detail="В списке есть повторяющиеся студенты")

    students = db.scalars(
        select(User).join(Role, Role.id == User.role_id)
        .where(User.group_id == lesson.group_id, Role.name == "student")
    ).all()
    expected_ids = {student.id for student in students}
    if set(submitted_ids) != expected_ids:
        raise HTTPException(
            status_code=422,
            detail="Необходимо передать отметки для всех студентов выбранной группы",
        )

    for record in data.records:
        attendance = db.scalar(select(Attendance).where(
            Attendance.lesson_id == lesson.id,
            Attendance.student_id == record.student_id,
        ))
        if attendance is None:
            attendance = Attendance(
                lesson_id=lesson.id,
                student_id=record.student_id,
                status=AttendanceStatus(record.status),
            )
            db.add(attendance)
        else:
            attendance.status = AttendanceStatus(record.status)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Не удалось сохранить посещаемость из-за конфликта данных")

    saved = db.scalars(select(Attendance).where(Attendance.lesson_id == lesson.id)).all()
    return {
        "lesson_id": lesson.id,
        "saved_count": len(saved),
        "attendance": [
            {"student_id": row.student_id, "status": row.status.value}
            for row in saved
        ],
    }


@router.get("/groups/{group_id}/journal")
def get_group_journal(
    group_id: int,
    discipline_id: int | None = None,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    if not teacher_owns_group(db, current_teacher.id, group_id):
        raise HTTPException(status_code=403, detail="Нет доступа к журналу этой группы")

    assignment_query = (
        select(GroupDiscipline.discipline_id)
        .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
        .where(
            GroupDiscipline.group_id == group_id,
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id) == current_teacher.id,
        )
    )
    if discipline_id is not None:
        if not teacher_assignment_exists(db, current_teacher.id, group_id, discipline_id):
            raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине в выбранной группе")
        assignment_query = assignment_query.where(GroupDiscipline.discipline_id == discipline_id)
    discipline_ids = list(db.scalars(assignment_query).all())
    students = db.scalars(
        select(User).join(Role, Role.id == User.role_id)
        .where(User.group_id == group_id, Role.name == "student")
        .order_by(User.full_name)
    ).all()
    task_rows = db.scalars(select(Task).where(Task.discipline_id.in_(discipline_ids))).all() if discipline_ids else []
    student_rows = []
    for student in students:
        submissions = db.scalars(select(Submission).where(
            Submission.student_id == student.id,
            Submission.task_id.in_([task.id for task in task_rows]) if task_rows else False,
        )).all() if task_rows else []
        grades = db.execute(
            select(Grade, Task.title)
            .join(Submission, Submission.id == Grade.submission_id)
            .join(Task, Task.id == Submission.task_id)
            .where(
                Submission.student_id == student.id,
                Task.discipline_id.in_(discipline_ids),
            )
            .order_by(Grade.graded_at.desc())
        ).all() if discipline_ids else []
        attendance_rows = db.execute(
            select(Attendance, Lesson.topic, Lesson.starts_at)
            .join(Lesson, Lesson.id == Attendance.lesson_id)
            .where(
                Lesson.group_id == group_id,
                Lesson.discipline_id.in_(discipline_ids),
                Attendance.student_id == student.id,
            )
            .order_by(Lesson.starts_at.desc())
        ).all() if discipline_ids else []
        student_rows.append({
            "student_id": student.id,
            "student_name": student.full_name,
            "submissions": [
                {
                    "id": submission.id,
                    "task_id": submission.task_id,
                    "file_name": submission.file_name,
                    "file_url": f"/submissions/{submission.id}/file",
                    "review_status": submission.review_status.value,
                    "submitted_at": submission.submitted_at,
                }
                for submission in submissions
            ],
            "grades": [
                {
                    "id": grade.id,
                    "task_title": task_title,
                    "score": grade.score,
                    "comment": grade.comment,
                    "graded_at": grade.graded_at,
                }
                for grade, task_title in grades
            ],
            "attendance": [
                {
                    "lesson_topic": topic,
                    "starts_at": starts_at,
                    "status": record.status.value,
                }
                for record, topic, starts_at in attendance_rows
            ],
        })
    return {
        "group_id": group_id,
        "discipline_ids": discipline_ids,
        "students": student_rows,
    }
