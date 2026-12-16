from datetime import datetime, timedelta
import pytest
from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import Session
from app.database.connection import Base
from app.models import User, Discipline, Task, Submission, Group, Lesson, Notification
from app.schemas.task import TaskRead
from app.services.figma_data import task_meta
from app.services.group_attendance import build_group_attendance
from app.services.notifications import infer_notification_kind
from app.seed.figma_prototypes import seed_prototypes


def test_task_metadata_survives_response_model():
    now = datetime.now()
    t = Task(id=1, title='Практическая работа 3', description='Ответ', deadline=now, discipline_id=1, max_score=13, display_order=3, assignment_title='Многоуровневый ролик сервиса', work_type='practice', category='current')
    data = TaskRead.model_validate(dict(id=t.id, title=t.title, description=t.description, deadline=now, discipline_id=1, discipline_name='Моушн-графика', max_score=13, display_order=3, **task_meta(t)))
    assert data.assignment_title == 'Многоуровневый ролик сервиса'
    assert data.work_type == 'practice'


def test_notification_kinds():
    assert infer_notification_kind('Новые материалы') == 'material'
    assert infer_notification_kind('Изменение аудитории') == 'schedule'
    assert infer_notification_kind('Оценка за работу') == 'grade'
    assert infer_notification_kind('Комментарий преподавателя') == 'comment'
    assert infer_notification_kind('Студент отправил работу') == 'submission'


def test_prototype_fixture():
    engine = create_engine('sqlite://')
    Base.metadata.create_all(engine)
    now = datetime.now()
    with Session(engine) as db:
        def make_user(username, full_name, role_id, group_id, interactive):
            user=User(username=username,full_name=full_name,role_id=role_id,group_id=group_id,password_hash='test-only')
            db.add(user);db.flush();return user
        seed_prototypes(db,make_user,now=now)
        db.commit()
        me=db.scalar(select(User).where(User.username=='student1'))
        second_student=db.scalar(select(User).where(User.username=='student2'))
        teacher=db.scalar(select(User).where(User.username=='teacher1'))
        motion=db.scalar(select(Discipline).where(Discipline.name=='Моушн-графика'))
        assert me.full_name == 'Лаптев Борис Олегович'
        assert second_student.full_name == 'Лукина Вера Романовна'
        assert teacher.full_name == 'Воронова Нина Викторовна'
        student_names = db.scalars(select(User.full_name).where(User.group_id.is_not(None))).all()
        assert len(student_names) == len(set(student_names)) == 196
        assert db.scalar(select(func.count(User.id)).where(User.group_id==me.group_id))==28
        assert db.scalar(select(func.count(Submission.id)).where(Submission.review_status=='submitted'))==24
        assert db.scalar(select(func.count(Notification.id)).where(Notification.user_id==me.id))==4
        future=Lesson(discipline_id=motion.id,group_id=me.group_id,starts_at=now+timedelta(days=2),topic='Будущее занятие')
        db.add(future);db.flush()
        matrix=build_group_attendance(db,me,motion.id)
        assert len(matrix['students'])==28
        assert len(matrix['lessons'])==16
        assert future.id not in [row['id'] for row in matrix['lessons']]
        assert matrix['students'][0]['is_current_user']
        with pytest.raises(RuntimeError): seed_prototypes(db,make_user,now=now)
    engine.dispose()
