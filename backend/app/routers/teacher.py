from app.services.figma_data import lesson_meta, discipline_meta, attachments, task_meta, brs_summary
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import (
    get_accessible_submission,
    teacher_assignment_exists,
    teacher_owns_discipline,
    teacher_owns_group,
)
from app.auth.dependencies import require_teacher
from app.database.connection import get_db
from app.models import (
    Attendance,
    AttendanceStatus,
    Discipline,
    Grade,
    Group,
    GroupDiscipline,
    Lesson,
    Notification,
    Role,
    StudyMaterial,
    Submission,
    SubmissionComment,
    SubmissionStatus,
    Task,
    User,
)
from app.routers.submissions import serialize_attempts, serialize_comments
from app.schemas.attendance import AttendanceUpdate
from app.schemas.review import SubmissionReviewUpdate
from app.services.notifications import create_notification

router = APIRouter(prefix="/teacher", tags=["Teacher"])


def teacher_submissions_query(
    db: Session,
    teacher: User,
    discipline_id: int | None,
    group_id: int | None,
    review_status: str | None,
):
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
        .where(
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == teacher.id
        )
    )
    if discipline_id is not None:
        if not teacher_owns_discipline(db, teacher.id, discipline_id):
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


def submission_card(row, db: Session | None = None) -> dict:
    submission, task, discipline, student, group_name = row
    grade = (
        db.scalar(select(Grade).where(Grade.submission_id == submission.id))
        if db is not None
        else None
    )
    return {
        "id": submission.id,
        "task_id": task.id,
        "task_title": task.title,
        "max_score": task.max_score,
        "discipline_id": discipline.id,
        "discipline_name": discipline.name,
        "group_id": student.group_id,
        "group_name": group_name,
        "student_id": student.id,
        "student_name": student.full_name,
        "file_name": submission.file_name,
        "attachments": attachments(db, submission) if db is not None else [],
        **discipline_meta(discipline),
        "file_url": f"/submissions/{submission.id}/file" if submission.file_path else None,
        "text_answer": submission.text_answer,
        "attempt_number": submission.attempt_number or 1,
        "submitted_at": submission.submitted_at,
        "review_status": getattr(
            submission.review_status, "value", submission.review_status
        ),
        "score": grade.score if grade else None,
        "grade_comment": grade.comment if grade else None,
    }


def _compute_group_discipline_stats(
    db: Session, discipline_id: int, group: Group, tasks: list[Task]
) -> dict:
    students = db.scalars(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == group.id, Role.name == "student")
        .order_by(User.full_name)
    ).all()
    student_ids = [s.id for s in students]
    task_ids = [t.id for t in tasks]

    submissions = (
        db.scalars(
            select(Submission).where(
                Submission.student_id.in_(student_ids),
                Submission.task_id.in_(task_ids),
            )
        ).all()
        if student_ids and task_ids
        else []
    )
    sub_ids = [s.id for s in submissions]
    grades = (
        db.scalars(select(Grade).where(Grade.submission_id.in_(sub_ids))).all()
        if sub_ids
        else []
    )
    grade_by_sub = {g.submission_id: float(g.score) for g in grades}

    scores_by_student: dict[int, float] = {sid: 0.0 for sid in student_ids}
    pending_count = 0
    for sub in submissions:
        st = getattr(sub.review_status, "value", sub.review_status)
        if st in {"submitted", "in_review"}:
            pending_count += 1
        if sub.id in grade_by_sub:
            scores_by_student[sub.student_id] = (
                scores_by_student.get(sub.student_id, 0.0) + grade_by_sub[sub.id]
            )

    lessons = db.scalars(
        select(Lesson).where(
            Lesson.discipline_id == discipline_id,
            Lesson.group_id == group.id,
        )
    ).all()
    lesson_ids = [l.id for l in lessons]
    att_rows = (
        db.scalars(
            select(Attendance).where(Attendance.lesson_id.in_(lesson_ids))
        ).all()
        if lesson_ids
        else []
    )
    att_total = len(att_rows)
    att_present = sum(1 for a in att_rows if a.status.value in {"present", "excused"})
    att_percent = round(att_present / att_total * 100) if att_total else 0

    # Per-student attendance bonus (up to 20 pts proportionally) for BRS estimate
    att_by_student_present: dict[int, int] = {sid: 0 for sid in student_ids}
    att_by_student_total: dict[int, int] = {sid: 0 for sid in student_ids}
    for a in att_rows:
        att_by_student_total[a.student_id] = att_by_student_total.get(a.student_id, 0) + 1
        if a.status.value in {"present", "excused"}:
            att_by_student_present[a.student_id] = (
                att_by_student_present.get(a.student_id, 0) + 1
            )

    discipline = db.get(Discipline, discipline_id)
    sub_map = {(s.student_id,s.task_id):s for s in submissions}
    total_brs_list = []
    max_brs = None
    threshold = None
    below_threshold = 0
    for sid in student_ids:
        st_tot = att_by_student_total.get(sid, 0)
        st_pct = att_by_student_present.get(sid, 0) / st_tot * 100 if st_tot else 0
        student_tasks = []
        for task in tasks:
            sub = sub_map.get((sid, task.id))
            student_tasks.append({"category":task.category,"score":grade_by_sub.get(sub.id,0) if sub else 0,"max_score":task.max_score})
        brs = brs_summary(discipline, student_tasks, {"percent":st_pct})
        max_brs = brs["max_score"]
        threshold = brs["threshold"]
        total_brs_list.append(brs["score"])
        if threshold is not None and brs["score"] < threshold:
            below_threshold += 1

    avg_score = round(sum(total_brs_list) / len(total_brs_list), 1) if total_brs_list else 0.0

    return {
        "id": group.id,
        "name": group.name,
        "student_count": len(students),
        "avg_score": avg_score,
        "attendance_percent": att_percent,
        "below_threshold_count": below_threshold if threshold is not None else None,
        "brs_max": max_brs,
        "brs_threshold": threshold,
        "pending_count": pending_count,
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
        .where(
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_teacher.id
        )
        .order_by(Discipline.name, Group.name)
    ).all()
    return [
        {
            "discipline_id": discipline.id,
            "discipline_name": discipline.name,
            "discipline_description": discipline.description,
            "student_count": db.scalar(select(func.count(User.id)).where(User.group_id == group.id, User.role_id == db.scalar(select(Role.id).where(Role.name == "student")))) or 0,
            **discipline_meta(discipline),
            "group_id": group.id,
            "group_name": group.name,
        }
        for discipline, group, _ in rows
    ]


@router.get("/disciplines/{discipline_id}")
def get_teacher_discipline_detail(
    discipline_id: int,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    if not teacher_owns_discipline(db, current_teacher.id, discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    groups = db.execute(
        select(Group)
        .join(GroupDiscipline, GroupDiscipline.group_id == Group.id)
        .where(
            GroupDiscipline.discipline_id == discipline_id,
            func.coalesce(GroupDiscipline.teacher_id, discipline.teacher_id)
            == current_teacher.id,
        )
        .order_by(Group.name)
    ).scalars().all()
    group_ids = [g.id for g in groups]

    tasks = db.scalars(
        select(Task)
        .where(Task.discipline_id == discipline_id)
        .order_by(Task.display_order, Task.deadline)
    ).all()

    sub_rows = db.execute(
        teacher_submissions_query(db, current_teacher, discipline_id, None, None)
    ).all()
    status_counts = {
        "submitted": 0,
        "in_review": 0,
        "reviewed": 0,
        "revision_requested": 0,
        "total": len(sub_rows),
    }
    task_pending: dict[int, int] = {}
    task_reviewed: dict[int, int] = {}
    for row in sub_rows:
        sub, task_obj = row[0], row[1]
        st = getattr(sub.review_status, "value", sub.review_status)
        status_counts[st] = status_counts.get(st, 0) + 1
        if st in {"submitted", "in_review"}:
            task_pending[task_obj.id] = task_pending.get(task_obj.id, 0) + 1
        elif st == "reviewed":
            task_reviewed[task_obj.id] = task_reviewed.get(task_obj.id, 0) + 1

    material_rows = db.execute(
        select(StudyMaterial, User.full_name)
        .join(User, User.id == StudyMaterial.uploaded_by_id)
        .where(StudyMaterial.discipline_id == discipline_id)
        .order_by(StudyMaterial.created_at.desc(), StudyMaterial.id.desc())
    ).all()

    attendance_rows = (
        db.scalars(
            select(Attendance.status)
            .join(Lesson, Lesson.id == Attendance.lesson_id)
            .where(
                Lesson.discipline_id == discipline_id,
                Lesson.group_id.in_(group_ids),
            )
        ).all()
        if group_ids
        else []
    )
    att_total = len(attendance_rows)
    att_present = sum(1 for s in attendance_rows if s.value in {"present", "excused"})

    group_summaries = [
        _compute_group_discipline_stats(db, discipline_id, g, list(tasks))
        for g in groups
    ]
    total_students = sum(g["student_count"] for g in group_summaries)
    avg_score = (
        round(
            sum(g["avg_score"] * g["student_count"] for g in group_summaries)
            / total_students,
            1,
        )
        if total_students
        else 0.0
    )

    return {
        "discipline": {
            "id": discipline.id,
            "name": discipline.name,
            "description": discipline.description,
            **discipline_meta(discipline),
        },
        "groups": group_summaries,
        "student_count": total_students,
        "avg_score": avg_score,
        "tasks": [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "deadline": t.deadline,
                "max_score": t.max_score,
                "pending_count": task_pending.get(t.id, 0),
                "reviewed_count": task_reviewed.get(t.id, 0),
            }
            for t in tasks
        ],
        "submission_counts": status_counts,
        "attendance_percent": round(att_present / att_total * 100, 1) if att_total else 0,
        "materials": [
            {
                "id": mat.id,
                "discipline_id": mat.discipline_id,
                "discipline_name": discipline.name,
                "title": mat.title,
            "category": mat.category,
                "description": mat.description,
                "file_name": mat.file_name,
                "file_url": f"/materials/{mat.id}/file" if mat.file_path else None,
                "external_url": mat.external_url,
                "uploaded_by_name": author_name,
                "created_at": mat.created_at,
            }
            for mat, author_name in material_rows
        ],
    }


@router.get("/disciplines/{discipline_id}/matrix")
def get_teacher_discipline_matrix(
    discipline_id: int,
    group_id: int | None = None,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    if not teacher_owns_discipline(db, current_teacher.id, discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    groups = db.execute(
        select(Group)
        .join(GroupDiscipline, GroupDiscipline.group_id == Group.id)
        .where(
            GroupDiscipline.discipline_id == discipline_id,
            func.coalesce(GroupDiscipline.teacher_id, discipline.teacher_id)
            == current_teacher.id,
        )
        .order_by(Group.name)
    ).scalars().all()
    if not groups:
        return {
            "discipline_id": discipline_id,
            "groups": [],
            "selected_group_id": None,
            "tasks": [],
            "lessons": [],
            "students": [],
        }

    if group_id is not None:
        if not any(g.id == group_id for g in groups):
            raise HTTPException(status_code=403, detail="Нет доступа к этой группе")
        selected_group = next(g for g in groups if g.id == group_id)
    else:
        selected_group = groups[0]

    tasks = db.scalars(
        select(Task)
        .where(Task.discipline_id == discipline_id)
        .order_by(Task.display_order, Task.deadline)
    ).all()
    task_ids = [t.id for t in tasks]
    tk_max = sum(float(t.max_score) for t in tasks if t.category == "current")

    lessons = db.scalars(
        select(Lesson)
        .where(
            Lesson.discipline_id == discipline_id,
            Lesson.group_id == selected_group.id,
        )
        .order_by(Lesson.starts_at.asc(), Lesson.id.asc())
    ).all()
    lesson_ids = [l.id for l in lessons]

    students = db.scalars(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == selected_group.id, Role.name == "student")
        .order_by(User.full_name)
    ).all()
    student_ids = [s.id for s in students]

    submissions = (
        db.scalars(
            select(Submission).where(
                Submission.student_id.in_(student_ids),
                Submission.task_id.in_(task_ids),
            )
        ).all()
        if student_ids and task_ids
        else []
    )
    sub_lookup: dict[tuple[int, int], Submission] = {
        (sub.student_id, sub.task_id): sub for sub in submissions
    }
    sub_ids = [s.id for s in submissions]
    grades = (
        db.scalars(select(Grade).where(Grade.submission_id.in_(sub_ids))).all()
        if sub_ids
        else []
    )
    grade_by_sub = {g.submission_id: g for g in grades}

    att_rows = (
        db.scalars(
            select(Attendance).where(Attendance.lesson_id.in_(lesson_ids))
        ).all()
        if lesson_ids
        else []
    )
    att_lookup: dict[tuple[int, int], str] = {
        (a.student_id, a.lesson_id): a.status.value for a in att_rows
    }

    student_rows = []
    for student in students:
        grades_by_task: dict[str, dict] = {}
        tk_score = 0.0
        reviewed_count = 0
        pending_count = 0
        not_submitted_count = 0
        for task in tasks:
            sub = sub_lookup.get((student.id, task.id))
            grade = grade_by_sub.get(sub.id) if sub else None
            st = getattr(sub.review_status, "value", sub.review_status) if sub else None
            if sub is None:
                not_submitted_count += 1
            elif st == "reviewed":
                reviewed_count += 1
            elif st in {"submitted", "in_review"}:
                pending_count += 1
            if grade is not None and task.category == "current":
                tk_score += float(grade.score)
            grades_by_task[str(task.id)] = {
                "submission_id": sub.id if sub else None,
                "score": grade.score if grade else None,
                "max_score": task.max_score,
                "review_status": st,
                "file_name": sub.file_name if sub else None,
                "file_url": f"/submissions/{sub.id}/file" if (sub and sub.file_path) else None,
                "submitted_at": sub.submitted_at if sub else None,
            }

        attendance_by_lesson: dict[str, str | None] = {}
        att_present = 0
        att_marked = 0
        for les in lessons:
            val = att_lookup.get((student.id, les.id))
            attendance_by_lesson[str(les.id)] = val
            if val is not None:
                att_marked += 1
                if val in {"present", "excused"}:
                    att_present += 1

        att_percent = round(att_present / att_marked * 100) if att_marked else 0
        brs = brs_summary(discipline,[{"category":t.category,"score":grades_by_task[str(t.id)]["score"],"max_score":t.max_score} for t in tasks],{"percent":att_percent})
        att_score = next(s["score"] for s in brs["segments"] if s["key"]=="attendance")
        total_score = brs["score"]

        student_rows.append(
            {
                "student_id": student.id,
                "full_name": student.full_name,
                "username": student.username,
                "group_id": selected_group.id,
                "group_name": selected_group.name,
                "grades_by_task": grades_by_task,
                "attendance_by_lesson": attendance_by_lesson,
                "tk_score": round(tk_score, 1),
                "tk_max": round(tk_max, 1),
                "attendance_score": att_score,
                "total_score": total_score,
                "brs": brs,
                "attendance_present": att_present,
                "attendance_marked": att_marked,
                "attendance_total": len(lessons),
                "attendance_percent": att_percent,
                "reviewed_count": reviewed_count,
                "pending_count": pending_count,
                "not_submitted_count": not_submitted_count,
                "tasks_total": len(tasks),
            }
        )

    return {
        "discipline_id": discipline_id,
        "groups": [{"id": g.id, "name": g.name} for g in groups],
        "selected_group_id": selected_group.id,
        "tasks": [
            {
                "id": t.id,
                "title": t.title,
                "category": t.category,
                "max_score": t.max_score,
                "deadline": t.deadline,
            }
            for t in tasks
        ],
        "lessons": [
            {
                "id": l.id,
                "starts_at": l.starts_at,
                "topic": l.topic,
            }
            for l in lessons
        ],
        "students": student_rows,
    }


@router.get("/dashboard")
def get_teacher_dashboard(
    discipline_id: int | None = None,
    group_id: int | None = None,
    review_status: str | None = None,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    query = teacher_submissions_query(
        db, current_teacher, discipline_id, group_id, review_status
    )
    rows = db.execute(
        query.order_by(Submission.submitted_at.desc(), Submission.id.desc())
    ).all()
    cards = [submission_card(row, db) for row in rows]
    counts = {
        "submitted": 0,
        "in_review": 0,
        "reviewed": 0,
        "revision_requested": 0,
        "total": len(cards),
    }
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
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_teacher.id,
            Lesson.starts_at >= datetime.now(),
        )
        .order_by(Lesson.starts_at)
        .limit(5)
    )
    upcoming_rows = db.execute(upcoming_query).all()

    notif_rows = db.scalars(
        select(Notification)
        .where(Notification.user_id == current_teacher.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(10)
    ).all()

    return {
        "disciplines": list_teacher_disciplines(db, current_teacher),
        "filters": {
            "discipline_id": discipline_id,
            "group_id": group_id,
            "review_status": review_status,
        },
        "counts": counts,
        "submissions": cards,
        "upcoming_lessons": [
            {
                "id": lesson.id,
                "discipline_id": lesson.discipline_id,
                "group_id": lesson.group_id,
                "discipline_name": discipline_name,
                "group_name": group_name,
                "starts_at": lesson.starts_at,
                "topic": lesson.topic,
                **lesson_meta(db, lesson, current_teacher),
            }
            for lesson, discipline_name, group_name in upcoming_rows
        ],
        "notifications": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "is_read": n.is_read,
                "created_at": n.created_at,
            }
            for n in notif_rows
        ],
        "unread_notifications_count": sum(1 for n in notif_rows if not n.is_read),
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
        teacher_submissions_query(
            db, current_teacher, discipline_id, group_id, review_status
        ).order_by(Submission.submitted_at.desc(), Submission.id.desc())
    ).all()
    return [submission_card(row, db) for row in rows]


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
    card = submission_card(
        (submission, task, discipline, student, group.name if group else ""), db
    )
    card["task_description"] = task.description
    card.update(task_meta(task))
    card["deadline"] = task.deadline
    card["attempts"] = serialize_attempts(db, submission)
    card["comments"] = serialize_comments(db, submission.id)
    return card


@router.put("/submissions/{submission_id}/review")
def review_submission(
    submission_id: int,
    data: SubmissionReviewUpdate,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    submission = get_accessible_submission(db, current_teacher, submission_id)
    task = db.get(Task, submission.task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Задание не найдено")

    if data.score is not None and data.score > task.max_score:
        raise HTTPException(
            status_code=422,
            detail=f"Оценка не может превышать максимум ({task.max_score})",
        )

    submission.review_status = SubmissionStatus(data.review_status)
    clean_comment = data.comment.strip() if data.comment and data.comment.strip() else None

    if data.score is not None:
        grade = db.scalar(select(Grade).where(Grade.submission_id == submission.id))
        if grade is None:
            grade = Grade(
                submission_id=submission.id,
                teacher_id=current_teacher.id,
                score=data.score,
                comment=clean_comment,
                graded_at=datetime.now(),
            )
            db.add(grade)
        else:
            grade.teacher_id = current_teacher.id
            grade.score = data.score
            if clean_comment is not None:
                grade.comment = clean_comment
            grade.graded_at = datetime.now()

    if clean_comment:
        db.add(
            SubmissionComment(
                submission_id=submission.id,
                author_id=current_teacher.id,
                content=clean_comment,
                created_at=datetime.now(),
            )
        )

    status_titles = {
        "reviewed": f"Работа проверена: {task.title}",
        "revision_requested": f"Работа возвращена на доработку: {task.title}",
        "in_review": f"Работа взята на проверку: {task.title}",
    }
    msg_parts = []
    if data.score is not None:
        msg_parts.append(f"Оценка: {data.score} из {task.max_score}.")
    if clean_comment:
        msg_parts.append(f"Комментарий: {clean_comment[:180]}")
    if not msg_parts:
        msg_parts.append(f"Преподаватель {current_teacher.full_name} обновил статус работы.")

    create_notification(
        db,
        submission.student_id,
        title=status_titles[data.review_status],
        message=" ".join(msg_parts),
    )

    db.commit()
    db.refresh(submission)
    return get_teacher_submission(submission.id, db=db, current_teacher=current_teacher)


@router.get("/attendance/options")
def get_attendance_options(
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    group_rows = (
        db.execute(
            select(Group)
            .join(GroupDiscipline, GroupDiscipline.group_id == Group.id)
            .join(Discipline, Discipline.id == GroupDiscipline.discipline_id)
            .where(
                func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
                == current_teacher.id
            )
            .distinct()
            .order_by(Group.name)
        )
        .scalars()
        .all()
    )
    lesson_rows = db.execute(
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
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_teacher.id
        )
        .order_by(Lesson.starts_at.desc())
    ).all()
    return {
        "groups": [{"id": group.id, "name": group.name} for group in group_rows],
        "lessons": [
            {
                "id": lesson.id,
                "discipline_id": lesson.discipline_id,
                "group_id": lesson.group_id,
                "discipline_name": discipline_name,
                "group_name": group_name,
                "starts_at": lesson.starts_at,
                "topic": lesson.topic,
                **lesson_meta(db, lesson, current_teacher),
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
    if not teacher_assignment_exists(
        db, current_teacher.id, lesson.group_id, lesson.discipline_id
    ):
        raise HTTPException(
            status_code=403, detail="Нет доступа к посещаемости этого занятия"
        )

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
    if not teacher_assignment_exists(
        db, current_teacher.id, lesson.group_id, lesson.discipline_id
    ):
        raise HTTPException(
            status_code=403, detail="Нет доступа к посещаемости этого занятия"
        )

    submitted_ids = [record.student_id for record in data.records]
    if len(submitted_ids) != len(set(submitted_ids)):
        raise HTTPException(
            status_code=422, detail="В списке есть повторяющиеся студенты"
        )

    students = db.scalars(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == lesson.group_id, Role.name == "student")
    ).all()
    expected_ids = {student.id for student in students}
    if set(submitted_ids) != expected_ids:
        raise HTTPException(
            status_code=422,
            detail="Необходимо передать отметки для всех студентов выбранной группы",
        )

    for record in data.records:
        attendance = db.scalar(
            select(Attendance).where(
                Attendance.lesson_id == lesson.id,
                Attendance.student_id == record.student_id,
            )
        )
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
        raise HTTPException(
            status_code=409,
            detail="Не удалось сохранить посещаемость из-за конфликта данных",
        )

    saved = db.scalars(
        select(Attendance).where(Attendance.lesson_id == lesson.id)
    ).all()
    return {
        "lesson_id": lesson.id,
        "saved_count": len(saved),
        "attendance": [
            {"student_id": row.student_id, "status": row.status.value} for row in saved
        ],
    }


@router.patch("/lessons/{lesson_id}/attendance")
def patch_lesson_attendance(
    lesson_id: int,
    data: AttendanceUpdate,
    db: Session = Depends(get_db),
    current_teacher: User = Depends(require_teacher),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Занятие не найдено")
    if not teacher_assignment_exists(
        db, current_teacher.id, lesson.group_id, lesson.discipline_id
    ):
        raise HTTPException(
            status_code=403, detail="Нет доступа к посещаемости этого занятия"
        )

    submitted_ids = [record.student_id for record in data.records]
    if len(submitted_ids) != len(set(submitted_ids)):
        raise HTTPException(
            status_code=422, detail="В списке есть повторяющиеся студенты"
        )

    students = db.scalars(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == lesson.group_id, Role.name == "student")
    ).all()
    expected_ids = {student.id for student in students}
    if not submitted_ids or not set(submitted_ids).issubset(expected_ids):
        raise HTTPException(
            status_code=422,
            detail="Переданы отметки для студентов вне выбранной группы или пустой список",
        )

    for record in data.records:
        attendance = db.scalar(
            select(Attendance).where(
                Attendance.lesson_id == lesson.id,
                Attendance.student_id == record.student_id,
            )
        )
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
        raise HTTPException(
            status_code=409,
            detail="Не удалось сохранить посещаемость из-за конфликта данных",
        )

    saved = db.scalars(
        select(Attendance).where(Attendance.lesson_id == lesson.id)
    ).all()
    return {
        "lesson_id": lesson.id,
        "saved_count": len(saved),
        "attendance": [
            {"student_id": row.student_id, "status": row.status.value} for row in saved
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
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_teacher.id,
        )
    )
    if discipline_id is not None:
        if not teacher_assignment_exists(
            db, current_teacher.id, group_id, discipline_id
        ):
            raise HTTPException(
                status_code=403,
                detail="Нет доступа к этой дисциплине в выбранной группе",
            )
        assignment_query = assignment_query.where(
            GroupDiscipline.discipline_id == discipline_id
        )
    discipline_ids = list(db.scalars(assignment_query).all())
    students = db.scalars(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.group_id == group_id, Role.name == "student")
        .order_by(User.full_name)
    ).all()
    task_rows = (
        db.scalars(select(Task).where(Task.discipline_id.in_(discipline_ids))).all()
        if discipline_ids
        else []
    )
    student_rows = []
    for student in students:
        submissions = (
            db.scalars(
                select(Submission).where(
                    Submission.student_id == student.id,
                    Submission.task_id.in_([task.id for task in task_rows]),
                )
            ).all()
            if task_rows
            else []
        )
        grades = (
            db.execute(
                select(Grade, Task.title)
                .join(Submission, Submission.id == Grade.submission_id)
                .join(Task, Task.id == Submission.task_id)
                .where(
                    Submission.student_id == student.id,
                    Task.discipline_id.in_(discipline_ids),
                )
                .order_by(Grade.graded_at.desc())
            ).all()
            if discipline_ids
            else []
        )
        attendance_rows = (
            db.execute(
                select(Attendance, Lesson.topic, Lesson.starts_at)
                .join(Lesson, Lesson.id == Attendance.lesson_id)
                .where(
                    Lesson.group_id == group_id,
                    Lesson.discipline_id.in_(discipline_ids),
                    Attendance.student_id == student.id,
                )
                .order_by(Lesson.starts_at.desc())
            ).all()
            if discipline_ids
            else []
        )
        student_rows.append(
            {
                "student_id": student.id,
                "student_name": student.full_name,
                "submissions": [
                    {
                        "id": submission.id,
                        "task_id": submission.task_id,
                        "file_name": submission.file_name,
                        "file_url": f"/submissions/{submission.id}/file"
                        if submission.file_path
                        else None,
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
            }
        )
    return {
        "group_id": group_id,
        "discipline_ids": discipline_ids,
        "students": student_rows,
    }
