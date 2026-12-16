"""Isolated fictional fixture for the Figma acceptance flows. Never use on a production DB."""
from datetime import datetime, timedelta, time
import json
from pathlib import Path
from app.services.files import store_upload
from sqlalchemy import select
from app.models import (Role, Group, User, Discipline, GroupDiscipline, Task,
                        Lesson, Attendance, Submission, SubmissionAttempt, Grade,
                        AcademicEvent, Notification, StudyMaterial, SubmissionAttachment)

NAMES = [
    'Лаптев Борис Олегович', 'Рябцев Тимур Ильич', 'Сафонов Лев Денисович',
    'Лукина Вера Романовна', 'Жданов Филипп Олегович', 'Блинова Дарья Павловна',
    'Котов Денис Львович', 'Носова Лидия Фёдоровна', 'Сурков Фёдор Львович',
    'Рябова Полина Денисовна', 'Тарасов Вадим Львович', 'Мельникова Зоя Павловна',
    'Крылов Борис Вадимович', 'Фомина Наталья Борисовна', 'Седова Надежда Львовна',
    'Рогов Денис Борисович', 'Белов Артём Олегович', 'Козлова Ирина Андреевна',
    'Орлов Илья Денисович', 'Волкова Мария Александровна', 'Морозов Павел Игоревич',
    'Павлова Анна Сергеевна', 'Макаров Иван Романович', 'Соколова Елена Павловна',
    'Громов Алексей Сергеевич', 'Лебедева Алина Викторовна', 'Попов Никита Олегович',
    'Фёдорова Софья Ильинична',
]


def demo_student_name(full_name, group_index):
    surname, given_name, patronymic = full_name.split()
    male = patronymic.endswith("ич")
    surnames = [name.split()[0] for name in NAMES if name.endswith("ич") == male]
    # Keep student2's name from the demo scenario, and move its original copy to another surname.
    if full_name == "Лукина Вера Романовна" and group_index in (0, 1):
        group_index = 1 - group_index
    surname_index = (surnames.index(surname) + 7 * group_index) % len(surnames)
    return f"{surnames[surname_index]} {given_name} {patronymic}"


def short_student_name(user):
    surname, given_name, patronymic = user.full_name.split()
    return f"{surname} {given_name[0]}. {patronymic[0]}."


def seed_prototypes(db, make_user, *, now=None):
    """Use actual persisted rows. Calendar dates follow the local demo day.

    Student and teacher flows have separate groups to avoid mixing their distinct
    Figma timetables. student2 belongs to the teacher's current class.
    make_user(username, name, role_id, group_id, interactive) creates credentials.
    """
    if db.scalar(select(User.id).limit(1)) is not None or db.scalar(select(Discipline.id).limit(1)) is not None:
        raise RuntimeError('Для --demo необходима отдельная пустая база данных. Существующие данные не изменены.')
    now = now or datetime.now()
    today = now.date()
    def add(model, **kwargs):
        item = model(**kwargs); db.add(item); db.flush(); return item
    student = db.scalar(select(Role).where(Role.name == 'student')) or add(Role, name='student')
    teacher = db.scalar(select(Role).where(Role.name == 'teacher')) or add(Role, name='teacher')
    groups = {name:add(Group, name=name) for name in ('ДЕМО-12-24','ДЕМО-14-24','ДЕМО-15-24','ДЕМО-11-25','ДЕМО-13-25','ДЕМО-16-24','ДЕМО-11-24')}
    teacher1=make_user('teacher1','Воронова Нина Викторовна',teacher.id,None,True)
    teacher2=make_user('teacher2','Фомин Платон Львович',teacher.id,None,True)
    logic_teacher=make_user('figma_logic_teacher','Долина Рита Борисовна',teacher.id,None,False)
    modules_teacher=make_user('figma_modules_teacher','Буров Лев Олегович',teacher.id,None,False)
    digital_teacher=make_user('figma_digital_teacher','Мишин Фёдор Олегович',teacher.id,None,False)
    rosters={}
    for gi,(name,group) in enumerate(groups.items()):
        rows=[]
        for i,full in enumerate(NAMES):
            username='student1' if gi==0 and i==0 else 'student2' if gi==1 and i==3 else f'figma_{gi:02d}_{i:02d}'
            rows.append(make_user(username,demo_student_name(full,gi),student.id,group.id,username in ('student1','student2')))
        rosters[name]=rows
    me=rosters['ДЕМО-12-24'][0]
    year=f'{today.year}/{(today.year+1)%100:02d}'
    def course(name, author, cohort, department, form='Зачёт', semester=5, periods=1):
        d=add(Discipline,name=name,description=name,teacher_id=author.id,department=department,assessment_type=form,academic_year=year,semester=semester,semester_index=1,semester_count=periods,brs_policy=json.dumps({'current':45,'semester':40,'attendance':20,'employment':5,'achievements':10,'extra':10,'threshold':40}))
        for g in cohort: add(GroupDiscipline,group_id=groups[g].id,discipline_id=d.id,teacher_id=author.id)
        return d
    main_group='ДЕМО-12-24'; current_group='ДЕМО-14-24'
    motion=course('Моушн-графика',teacher2,[main_group],'Кафедра компьютерного дизайна · ИРИП',periods=2)
    logic=course('Прикладная логика',logic_teacher,[main_group],'Кафедра высшей математики','Экзамен')
    modules=course('Разработка программных модулей',modules_teacher,[main_group],'Кафедра программной инженерии','Экзамен',periods=2)
    digital=course('Цифровые устройства',digital_teacher,[main_group],'Кафедра вычислительной техники','Экзамен')
    analysis=course('Анализ медиакоммуникаций',teacher1,[current_group,'ДЕМО-15-24','ДЕМО-16-24'],'Кафедра компьютерного дизайна · ИРИП')
    media=course('Основы медиапланирования',teacher1,['ДЕМО-11-25','ДЕМО-13-25'],'Кафедра компьютерного дизайна · ИРИП',semester=3)
    interactive=course('Дизайн интерактивных систем',teacher1,[current_group,'ДЕМО-16-24'],'Кафедра компьютерного дизайна · ИРИП')
    def work(d,title,desc,max_score,order,days=0,kind='practice',category='current',assignment_title=None,examples=None):
        return add(Task,discipline_id=d.id,title=title,description=desc,max_score=max_score,display_order=order,deadline=datetime.combine(today+timedelta(days=days),time(23,59)),category=category,work_type=kind,assignment_title=assignment_title,examples_json=json.dumps(examples or [],ensure_ascii=False))
    m1=work(motion,'Практическая работа 1','Работа с анимацией',6,1,-7)
    m2=work(motion,'Практическая работа 2','Анимация пиктограммы',11,2,-3)
    m3=work(motion,'Практическая работа 3','Создайте проморолик учебного сервиса длительностью 15–30 секунд. Покажите интерфейс, добавьте анимированные подписи и переходы между планами. Приложите MP4 и описание идеи.',13,3,assignment_title='Многоуровневый ролик сервиса',examples=[{'title':f'Пример {i}','url':f'/examples/motion-{i}.html'} for i in range(1,4)])
    m4=work(motion,'Практическая работа 4','Сфера и аудиовизуализатор',15,4,0)
    work(motion,'Итоговый тест','Семестровый контроль',40,5,21,'test','semester')
    work(logic,'Практическая работа № 2','Прикладная логика',10,1)
    work(modules,'Лабораторная работа № 2','Разработка ПО',10,1,4,'laboratory')
    work(digital,'Контрольная работа № 1','Цифровые устройства',10,1,0,'test')
    work(digital,'Дополнительное задание','Цифровая иллюстрация',10,2,4,'extra','extra')
    def submit(t,u,author,score=None):
        sub=add(Submission,task_id=t.id,student_id=u.id,text_answer='Демонстрационный ответ на учебную работу.',submitted_at=now-timedelta(hours=2),review_status='reviewed' if score is not None else 'submitted',attempt_number=1)
        add(SubmissionAttempt,submission_id=sub.id,attempt_number=1,text_answer=sub.text_answer,submitted_at=sub.submitted_at)
        if score is not None: add(Grade,submission_id=sub.id,teacher_id=author.id,score=score,graded_at=now-timedelta(hours=1))
        return sub
    for task,score in [(m1,6),(m2,11),(m4,15)]: submit(task,me,teacher2,score)
    names=['Сегментация аудитории','Обзор медиаканалов','Анализ медиапроекта','Оценка медиапоказателей','Планирование медиаразмещений','Оценка источников данных']
    ats=[work(analysis,f'Практическая работа {i+1}' if i<5 else 'Самостоятельная работа 1',n,maximum,i+1,-1 if i<2 else 4) for i,(n,maximum) in enumerate(zip(names,[6,8,10,9,8,4]))]
    ats[2].assignment_title='Анализ медиапроекта';ats[2].description='Выберите учебный медиапроект, изучите аудиторию, площадки размещения и показатели вовлечённости. Подготовьте отчёт с рекомендациями в PDF.'
    work(analysis,'Итоговый тест','Семестровый контроль',40,7,30,'test','semester')
    mt=work(media,'Практическая работа 2','Медиаплан',10,1,7)
    it=work(interactive,'Практическая работа 3','Интерактивный прототип',10,1,7)
    # Counts in the teacher queue: 12, 8, 4.
    example_pdf = (Path(__file__).parent / "fixtures" / "review-example.pdf").read_bytes()
    _, demo_pdf_path = store_upload(example_pdf, ".pdf")
    for name,count in [(current_group,6),('ДЕМО-15-24',4),('ДЕМО-16-24',2)]:
        for u in rosters[name][:count]:
            sub = submit(ats[2],u,teacher1)
            file_name = f"ПЗ3_{u.full_name.split()[0]}.pdf"
            add(SubmissionAttachment, submission_id=sub.id, attempt_number=1, file_name=file_name,
                file_path=demo_pdf_path, size_bytes=len(example_pdf))
    for name,count in [('ДЕМО-11-25',5),('ДЕМО-13-25',3)]:
        for u in rosters[name][:count]: submit(mt,u,teacher1)
    for name,count in [(current_group,3),('ДЕМО-16-24',1)]:
        for u in rosters[name][:count]: submit(it,u,teacher1)
    for i,u in enumerate(rosters[current_group]):
        for j,t in enumerate(ats):
            if j==2 and i<6: continue
            if j==2 and i%7==0: continue
            submit(t,u,teacher1,min(t.max_score, max(1,t.max_score-(i+j)%4)))
    def lesson(d,group,starts,number,kind,room):
        return add(Lesson,discipline_id=d.id,group_id=groups[group].id,starts_at=starts,ends_at=starts+timedelta(minutes=90),pair_number=number,lesson_type=kind,room=room,topic=d.name)
    motion_started = datetime.combine(today,time(9)) <= now
    for i in range(16):
        start=datetime.combine(today-timedelta(days=7*(8-i//2)),time(9 if i%2==0 else 10,0 if i%2==0 else 40))
        for d,gn in [(motion,main_group),(analysis,current_group)]:
            if i==15 and (d==analysis or motion_started): continue
            l=lesson(d,gn,start,1+i%2,'ПР','Г-206' if d==motion else 'Г-214')
            for j,u in enumerate(rosters[gn]):
                s='present' if j==0 or (i+j)%7 else 'absent' if (i+j)%2 else 'excused'
                add(Attendance,lesson_id=l.id,student_id=u.id,status=s)
    for d,number,when,kind,room in [(motion,1,time(9),'ПР','Г-206'),(modules,2,time(10,40),'ПР','Д-124'),(digital,3,time(12,40),'ЛР','Е-308')]:
        l=lesson(d,main_group,datetime.combine(today,when),number,kind,room)
        if d==motion and motion_started:
            for j,u in enumerate(rosters[main_group]): add(Attendance,lesson_id=l.id,student_id=u.id,status="present" if j%7!=0 or j==0 else "excused")
    # Make the teacher's current lesson live at fixture creation, rather than faking the UI clock.
    current_start=(now-timedelta(minutes=20)).replace(second=0,microsecond=0)
    for d,number,when,gn,kind,room in [(media,2,current_start-timedelta(hours=2), 'ДЕМО-11-25','ЛК','Г-207'),(analysis,4,current_start,current_group,'ПР','Г-214'),(interactive,5,current_start+timedelta(minutes=100),current_group,'ПР','Г-214')]:
        l=lesson(d,gn,when,number,kind,room)
        if number==4:
            for j,u in enumerate(rosters[gn][:5]): add(Attendance,lesson_id=l.id,student_id=u.id,status=['present','absent','present','excused','present'][j])
    for i,(title,location,delta) in enumerate([('Практикум по прототипированию','Технопарк РТУ МИРЭА',0),('День студенческих проектов','Главный корпус',10),('Встреча клуба головоломок','Ауд. Г-207',17),('Выставка цифровых макетов','Главный корпус',30)]):
        start=(now-timedelta(minutes=10) if not delta else datetime.combine(today+timedelta(days=delta),time(17,30)))
        add(AcademicEvent,title=title,event_type='general',starts_at=start,ends_at=start+timedelta(hours=2),location=location,group_id=groups[main_group].id)
    analysis_student = short_student_name(rosters[current_group][0])
    media_student = short_student_name(rosters['ДЕМО-11-25'][1])
    for user,items in [(me,[('Новые материалы по прикладной логике','Файлы к теме «Логика»','material'),('Изменение аудитории','Цифровые устройства · Е-308','schedule'),('Оценка за лабораторную работу № 2','Разработка программных модулей','grade'),('Комментарий преподавателя','Практическая работа № 1','comment')]),(teacher1,[(f'{analysis_student} прикрепил работу','Практическая работа № 3 · ДЕМО-14-24','submission'),(f'{media_student} отправил работу','Практическая работа № 2 · ДЕМО-11-25','submission'),('Процент выполнения ТК','Информация для преподавателей','general')])]:
        for i,(title,message,kind) in enumerate(items): add(Notification,user_id=user.id,code=f'figma_{i}',title=title,message=message,kind=kind,is_read=(user==me and i>1),created_at=now-timedelta(minutes=i*7+5))
    for d,author in [(motion,teacher2),(analysis,teacher1)]:
        for category,desc in [('Лекционные материалы','Тексты и презентации'),('Практические занятия','Методические указания'),('Литература и источники','Рекомендуемые ресурсы')]:
            add(StudyMaterial,discipline_id=d.id,uploaded_by_id=author.id,title=category,category=category,description=desc)
