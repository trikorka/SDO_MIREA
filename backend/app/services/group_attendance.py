"""Read-only student group journal (Figma 452:24110, 659:44587)."""
from datetime import datetime
from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, get_role_name
from app.models import Attendance, Group, Lesson, Role, User


def build_group_attendance(db: Session, student: User, discipline_id: int) -> dict:
    if (get_role_name(db, student) != 'student' or student.group_id is None
            or not can_access_discipline(db, student, discipline_id)):
        raise HTTPException(status_code=403, detail='Нет доступа к журналу группы')
    group = db.get(Group, student.group_id)
    classmates = db.scalars(select(User).join(Role, Role.id == User.role_id).where(
        User.group_id == student.group_id, Role.name == 'student'
    ).order_by(User.full_name, User.id)).all()
    student_ids = [mate.id for mate in classmates]
    # Show every held class and any class with a saved mark from this group.
    # An unmarked future class belongs in the schedule, not the attendance history.
    has_group_marks = select(Attendance.id).where(
        Attendance.lesson_id == Lesson.id, Attendance.student_id.in_(student_ids)
    ).exists()
    lessons = db.scalars(select(Lesson).where(
        Lesson.group_id == student.group_id, Lesson.discipline_id == discipline_id,
        or_(Lesson.starts_at <= datetime.now(), has_group_marks),
    ).order_by(Lesson.starts_at, Lesson.id)).all()
    # Scope both axes: no marks of former students or another group can leak.
    lesson_ids = [lesson.id for lesson in lessons]
    records = db.scalars(select(Attendance).where(
        Attendance.lesson_id.in_(lesson_ids), Attendance.student_id.in_(student_ids)
    )).all() if lesson_ids and student_ids else []
    lookup = {(record.student_id, record.lesson_id): record.status.value for record in records}
    rows = []
    # The current student's row is always first, as in the prototype.
    for mate in sorted(classmates, key=lambda mate: mate.id != student.id):
        marks = {str(lesson.id): lookup.get((mate.id, lesson.id)) for lesson in lessons}
        marked = sum(value is not None for value in marks.values())
        present = sum(value in ('present', 'excused') for value in marks.values())
        rows.append(dict(student_id=mate.id, full_name=mate.full_name,
                         is_current_user=mate.id == student.id, marks=marks,
                         present_count=present, total_count=marked,
                         percent=round(present / marked * 100) if marked else 0))
    return dict(group_name=group.name if group else None, lessons=[dict(
        id=lesson.id, starts_at=lesson.starts_at, topic=lesson.topic,
        lesson_type=lesson.lesson_type, pair_number=lesson.pair_number,
        room=lesson.room, ends_at=lesson.ends_at
    ) for lesson in lessons], students=rows)
