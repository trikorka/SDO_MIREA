from datetime import datetime

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database.connection import Base
from app.models import Attendance, AttendanceStatus, Discipline, Group, GroupDiscipline, Lesson, Role, User
from app.services.group_attendance import build_group_attendance


def test_group_journal_scope_and_updates():
    engine = create_engine('sqlite://')
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        role = Role(name='student'); teacher = Role(name='teacher')
        group = Group(name='DEMO-1'); other = Group(name='DEMO-2')
        discipline = Discipline(name='Motion'); private = Discipline(name='Private')
        db.add_all([role, teacher, group, other, discipline, private]); db.flush()
        me = User(username='me', full_name='Яков Иванович', password_hash='unused', role_id=role.id, group_id=group.id)
        mate = User(username='mate', full_name='Алексей Петрович', password_hash='unused', role_id=role.id, group_id=group.id)
        outsider = User(username='other', full_name='Другая группа', password_hash='unused', role_id=role.id, group_id=other.id)
        staff = User(username='teacher', full_name='Преподаватель', password_hash='unused', role_id=teacher.id, group_id=group.id)
        db.add_all([me, mate, outsider, staff]); db.flush()
        db.add_all([GroupDiscipline(group_id=group.id, discipline_id=discipline.id), GroupDiscipline(group_id=other.id, discipline_id=discipline.id)])
        first = Lesson(group_id=group.id, discipline_id=discipline.id, starts_at=datetime(2026, 9, 1, 9), topic='first', pair_number=1, lesson_type='ПР')
        second = Lesson(group_id=group.id, discipline_id=discipline.id, starts_at=datetime(2026, 9, 8, 9), topic='second', pair_number=1, lesson_type='ПР')
        foreign = Lesson(group_id=other.id, discipline_id=discipline.id, starts_at=datetime(2026, 9, 1, 9), topic='foreign')
        db.add_all([first, second, foreign]); db.flush()
        mark = Attendance(lesson_id=first.id, student_id=mate.id, status=AttendanceStatus.ABSENT)
        db.add_all([mark, Attendance(lesson_id=first.id, student_id=me.id, status=AttendanceStatus.PRESENT), Attendance(lesson_id=first.id, student_id=outsider.id, status=AttendanceStatus.EXCUSED), Attendance(lesson_id=foreign.id, student_id=outsider.id, status=AttendanceStatus.PRESENT)]); db.commit()
        result = build_group_attendance(db, me, discipline.id)
        assert [row['student_id'] for row in result['students']] == [me.id, mate.id]
        assert result['students'][0]['is_current_user'] is True
        assert [lesson['id'] for lesson in result['lessons']] == [first.id, second.id]
        assert result['students'][1]['marks'] == {str(first.id): 'absent', str(second.id): None}
        assert result['lessons'][0]['pair_number'] == 1
        mark.status = AttendanceStatus.PRESENT; db.commit()
        assert build_group_attendance(db, me, discipline.id)['students'][1]['marks'][str(first.id)] == 'present'
        for user, disc in [(me, private.id), (staff, discipline.id)]:
            with pytest.raises(HTTPException) as exc:
                build_group_attendance(db, user, disc)
            assert exc.value.status_code == 403
    engine.dispose()
