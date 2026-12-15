import json
from sqlalchemy import select
from app.models import Attendance, Discipline, GroupDiscipline, SubmissionAttachment, User
from app.services.files import resolve_stored_path, get_max_file_size
from fastapi import HTTPException


def discipline_meta(d):
    return {k: getattr(d, k) for k in ("department", "assessment_type", "academic_year", "semester", "semester_index", "semester_count")}


def lesson_meta(db, lesson, user):
    discipline = db.get(Discipline, lesson.discipline_id)
    assignment = db.scalar(select(GroupDiscipline).where(GroupDiscipline.discipline_id == lesson.discipline_id, GroupDiscipline.group_id == lesson.group_id))
    teacher_id = (assignment.teacher_id if assignment else None) or discipline.teacher_id
    teacher = db.get(User, teacher_id) if teacher_id else None
    attendance = db.scalar(select(Attendance).where(Attendance.lesson_id == lesson.id, Attendance.student_id == user.id))
    return {"ends_at": lesson.ends_at, "pair_number": lesson.pair_number, "lesson_type": lesson.lesson_type, "room": lesson.room, "teacher_name": teacher.full_name if teacher else None, "attendance_status": attendance.status.value if attendance else None}


def task_meta(task):
    label = task.title.lower()
    kind = task.work_type or ("practice" if "практич" in label else "test" if "контроль" in label or "тест" in label else "extra" if "дополнитель" in label else "laboratory")
    return {"assignment_title": task.assignment_title, "work_type": kind, "passing_score": task.passing_score, "category": task.category, "examples": json.loads(task.examples_json or "[]"), "format": "Учебная работа", "upload_max_bytes": get_max_file_size(), "upload_max_files": 5, "upload_extensions": [".mp4", ".pdf", ".zip"]}


def attachments(db, submission):
    rows = db.scalars(select(SubmissionAttachment).where(SubmissionAttachment.submission_id == submission.id, SubmissionAttachment.attempt_number == submission.attempt_number).order_by(SubmissionAttachment.id)).all()
    if rows:
        return [{"id": r.id, "name": r.file_name, "size_bytes": r.size_bytes, "url": f"/submissions/{submission.id}/attachments/{r.id}/file"} for r in rows]
    if submission.file_name and submission.file_path:
        try:
            size = resolve_stored_path(submission.file_path).stat().st_size
        except (HTTPException, OSError):
            size = None
        return [{"id": 0, "name": submission.file_name, "size_bytes": size, "url": f"/submissions/{submission.id}/file"}]
    return []


def brs_summary(discipline, tasks, attendance):
    # The policy is stored per discipline. Without policy only known task points are returned.
    policy = json.loads(discipline.brs_policy or "{}")
    labels = [("current", "Текущий контроль", "violet"), ("semester", "Семестровый контроль", "blue"), ("attendance", "Посещения", "green"), ("employment", "Трудовая деятельность", "red"), ("achievements", "Достижения", "violet"), ("extra", "Дополнительные", "orange")]
    segments = []
    for key, label, tone in labels:
        relevant = [t for t in tasks if t.get("category") == key]
        maximum = float(policy.get(key, sum(float(t["max_score"]) for t in relevant)))
        score = sum(float(t["score"] or 0) for t in relevant)
        if key == "attendance" and maximum > 0:
            score = round(maximum * attendance["percent"] / 100, 1)
        segments.append({"key": key, "label": label, "tone": tone, "score": score, "max_score": maximum})
    return {"segments": segments, "threshold": policy.get("threshold"), "score": round(sum(s["score"] for s in segments), 1), "max_score": round(sum(s["max_score"] for s in segments), 1)}
