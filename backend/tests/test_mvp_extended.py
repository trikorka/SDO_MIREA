from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.connection import Base, get_db
from app.main import app
from app.models import (
    AcademicEvent,
    Attendance,
    AttendanceStatus,
    Discipline,
    Group,
    GroupDiscipline,
    Lesson,
    Notification,
    Role,
    StudyMaterial,
    Submission,
    SubmissionAttempt,
    SubmissionComment,
    Task,
    User,
)


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "test-jwt-secret-key-that-is-at-least-32-characters")
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("MAX_UPLOAD_SIZE_MB", "2")

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db = Session()
    hasher = PasswordHash.recommended()

    r_admin = Role(name="admin")
    r_teacher = Role(name="teacher")
    r_student = Role(name="student")
    g1 = Group(name="ИКБО-01-24")
    g2 = Group(name="ИКБО-02-24")
    db.add_all([r_admin, r_teacher, r_student, g1, g2])
    db.flush()

    admin = User(username="admin_ext", full_name="Администратор", password_hash=hasher.hash("AdminPass123!"), role_id=r_admin.id)
    teacher = User(username="teacher_ext", full_name="Преподаватель Иванов", password_hash=hasher.hash("TeacherPass123!"), role_id=r_teacher.id)
    student1 = User(username="student1_ext", full_name="Студент Петров", password_hash=hasher.hash("StudentPass123!"), role_id=r_student.id, group_id=g1.id)
    student2 = User(username="student2_ext", full_name="Студент Сидоров", password_hash=hasher.hash("StudentPass123!"), role_id=r_student.id, group_id=g2.id)
    db.add_all([admin, teacher, student1, student2])
    db.flush()

    d1 = Discipline(name="Программирование", description="Python и FastAPI", teacher_id=teacher.id)
    d2 = Discipline(name="Физика", description="Механика", teacher_id=None)
    db.add_all([d1, d2])
    db.flush()
    db.add_all([
        GroupDiscipline(group_id=g1.id, discipline_id=d1.id, teacher_id=teacher.id),
        GroupDiscipline(group_id=g2.id, discipline_id=d2.id, teacher_id=None),
    ])

    t1 = Task(discipline_id=d1.id, title="Лабораторная 1", description="Написать API", deadline=datetime.now() + timedelta(days=5), max_score=100, display_order=1)
    t_overdue = Task(discipline_id=d1.id, title="Просроченная лаба", description="Сдать срочно", deadline=datetime.now() - timedelta(days=2), max_score=50, display_order=2)
    lesson1 = Lesson(discipline_id=d1.id, group_id=g1.id, starts_at=datetime.now() + timedelta(days=1), topic="Лекция 1")
    db.add_all([t1, t_overdue, lesson1])
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield {
            "client": client,
            "db": db,
            "admin": admin,
            "teacher": teacher,
            "student1": student1,
            "student2": student2,
            "g1": g1,
            "g2": g2,
            "d1": d1,
            "d2": d2,
            "t1": t1,
            "t_overdue": t_overdue,
            "lesson1": lesson1,
        }
    app.dependency_overrides.clear()
    db.close()
    engine.dispose()


def login(client, username, password):
    r = client.post("/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_text_submission_revision_resubmission_attempts_comments_and_notifications(ctx):
    client = ctx["client"]
    s_hdr = login(client, "student1_ext", "StudentPass123!")
    t_hdr = login(client, "teacher_ext", "TeacherPass123!")
    t1_id = ctx["t1"].id

    # Empty submission rejected
    empty = client.post(f"/tasks/{t1_id}/submissions", headers=s_hdr, data={})
    assert empty.status_code == 422

    # Text-only submission succeeds (attempt 1)
    sub1 = client.post(
        f"/tasks/{t1_id}/submissions",
        headers=s_hdr,
        data={"text_answer": "Первая версия решения"},
    )
    assert sub1.status_code == 201, sub1.text
    sub_id = sub1.json()["id"]
    assert sub1.json()["attempt_number"] == 1
    assert sub1.json()["text_answer"] == "Первая версия решения"

    # Teacher receives notification
    t_notifs = client.get("/notifications/", headers=t_hdr)
    assert t_notifs.status_code == 200
    assert t_notifs.json()["unread_count"] >= 1

    # Teacher returns submission for revision with comment
    rev = client.put(
        f"/teacher/submissions/{sub_id}/review",
        headers=t_hdr,
        json={"review_status": "revision_requested", "comment": "Добавьте тесты"},
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["review_status"] == "revision_requested"
    assert len(rev.json()["comments"]) == 1

    # Student sees revision item in /student/retakes
    retakes = client.get("/student/retakes", headers=s_hdr)
    assert retakes.status_code == 200
    reasons = {item["reason"] for item in retakes.json()["items"]}
    assert "revision_requested" in reasons
    assert "overdue" in reasons

    # Student resubmits with both text and file (attempt 2)
    sub2 = client.post(
        f"/tasks/{t1_id}/submissions",
        headers=s_hdr,
        data={"text_answer": "Исправленная версия с тестами"},
        files={"file": ("tests.py", b"def test_ok(): assert True\n", "text/x-python")},
    )
    assert sub2.status_code == 201, sub2.text
    assert sub2.json()["attempt_number"] == 2
    assert sub2.json()["review_status"] == "submitted"

    # Attempt history contains 2 attempts
    attempts = client.get(f"/submissions/{sub_id}/attempts", headers=s_hdr)
    assert attempts.status_code == 200
    assert len(attempts.json()) == 2
    assert attempts.json()[0]["attempt_number"] == 2

    # Score above max_score is rejected
    bad_grade = client.put(
        f"/teacher/submissions/{sub_id}/review",
        headers=t_hdr,
        json={"review_status": "reviewed", "score": 999},
    )
    assert bad_grade.status_code == 422

    # Valid grade succeeds and notifies student
    graded = client.put(
        f"/teacher/submissions/{sub_id}/review",
        headers=t_hdr,
        json={"review_status": "reviewed", "score": 95, "comment": "Отлично!"},
    )
    assert graded.status_code == 200
    assert graded.json()["score"] == 95

    # Student adds comment & marks notifications read
    c_resp = client.post(
        f"/submissions/{sub_id}/comments",
        headers=s_hdr,
        json={"content": "Спасибо за проверку!"},
    )
    assert c_resp.status_code == 201

    s_notifs = client.get("/notifications/", headers=s_hdr).json()
    assert s_notifs["unread_count"] >= 2
    first_id = s_notifs["items"][0]["id"]
    assert client.post(f"/notifications/{first_id}/read", headers=s_hdr).status_code == 200
    assert client.post("/notifications/read-all", headers=s_hdr).status_code == 200
    assert client.get("/notifications/", headers=s_hdr).json()["unread_count"] == 0


def test_excused_attendance_materials_events_search_and_admin_user_creation(ctx):
    client = ctx["client"]
    a_hdr = login(client, "admin_ext", "AdminPass123!")
    t_hdr = login(client, "teacher_ext", "TeacherPass123!")
    s1_hdr = login(client, "student1_ext", "StudentPass123!")
    s2_hdr = login(client, "student2_ext", "StudentPass123!")

    # 1. Excused attendance
    att = client.put(
        f"/teacher/lessons/{ctx['lesson1'].id}/attendance",
        headers=t_hdr,
        json={"records": [{"student_id": ctx["student1"].id, "status": "excused"}]},
    )
    assert att.status_code == 200, att.text
    disc_sum = client.get(f"/student/disciplines/{ctx['d1'].id}", headers=s1_hdr).json()
    assert disc_sum["attendance"]["excused"] == 1
    assert disc_sum["attendance"]["percent"] == 100.0

    # 2. Study materials upload, download & access control
    mat = client.post(
        "/materials/",
        headers=t_hdr,
        data={"discipline_id": str(ctx["d1"].id), "title": "Лекция 1: Введение", "description": "Конспект"},
        files={"file": ("lecture1.txt", "FastAPI основы".encode("utf-8"), "text/plain")},
    )
    assert mat.status_code == 201, mat.text
    mat_id = mat.json()["id"]

    assert client.get(f"/materials/{mat_id}/file", headers=s1_hdr).status_code == 200
    assert client.get(f"/materials/{mat_id}/file", headers=s2_hdr).status_code == 403

    # Teacher discipline detail includes materials
    t_disc = client.get(f"/teacher/disciplines/{ctx['d1'].id}", headers=t_hdr)
    assert t_disc.status_code == 200
    assert len(t_disc.json()["materials"]) == 1

    # 3. Academic events (admin only)
    assert client.post("/events/", headers=s1_hdr, json={
        "title": "Fake", "starts_at": (datetime.now() + timedelta(days=3)).isoformat()
    }).status_code == 403

    ev = client.post(
        "/events/",
        headers=a_hdr,
        json={
            "title": "Пересдача по программированию",
            "event_type": "retake",
            "starts_at": (datetime.now() + timedelta(days=4)).isoformat(),
            "location": "Аудитория А-312",
            "discipline_id": ctx["d1"].id,
            "group_id": ctx["g1"].id,
        },
    )
    assert ev.status_code == 201, ev.text
    assert len(client.get("/events/", headers=s1_hdr).json()) == 1
    assert len(client.get("/student/retakes", headers=s1_hdr).json()["events"]) == 1

    # 4. Global search scoped by role
    s1_search = client.get("/search/?q=Программирование", headers=s1_hdr).json()
    assert len(s1_search["disciplines"]) == 1
    s2_search = client.get("/search/?q=Программирование", headers=s2_hdr).json()
    assert len(s2_search["disciplines"]) == 0

    # 5. Admin direct user creation (student/teacher only, not admin)
    new_user = client.post(
        "/admin/users",
        headers=a_hdr,
        json={
            "username": "direct_student",
            "full_name": "Новый Студент",
            "password": "DirectPass123!",
            "role": "student",
            "group_id": ctx["g1"].id,
        },
    )
    assert new_user.status_code == 201, new_user.text
    assert login(client, "direct_student", "DirectPass123!")

    # 6. OpenAPI schema builds cleanly
    schema = app.openapi()
    assert "/notifications/" in schema["paths"]
    assert "/materials/" in schema["paths"]
    assert "/events/" in schema["paths"]
    assert "/search/" in schema["paths"]
    assert "/student/retakes" in schema["paths"]
    assert "/teacher/submissions/{submission_id}/review" in schema["paths"]


def test_student_discipline_enriched_and_teacher_matrix(ctx):
    client = ctx["client"]
    t_hdr = login(client, "teacher_ext", "TeacherPass123!")
    s1_hdr = login(client, "student1_ext", "StudentPass123!")
    s2_hdr = login(client, "student2_ext", "StudentPass123!")

    # Mark attendance for student1
    att = client.put(
        f"/teacher/lessons/{ctx['lesson1'].id}/attendance",
        headers=t_hdr,
        json={"records": [{"student_id": ctx["student1"].id, "status": "present"}]},
    )
    assert att.status_code == 200

    # Student discipline detail includes teachers, participants, attendance_matrix
    s_disc = client.get(f"/student/disciplines/{ctx['d1'].id}", headers=s1_hdr)
    assert s_disc.status_code == 200, s_disc.text
    payload = s_disc.json()
    assert payload["group_name"] == "ИКБО-01-24"
    assert len(payload["teachers"]) == 1
    assert payload["teachers"][0]["full_name"] == "Преподаватель Иванов"
    assert len(payload["participants"]) == 1
    assert payload["participants"][0]["is_current_user"] is True
    assert payload["attendance_matrix"]["group_name"] == "ИКБО-01-24"
    assert len(payload["attendance_matrix"]["lessons"]) == 1
    assert payload["attendance_matrix"]["students"][0]["marks"][str(ctx["lesson1"].id)] == "present"

    # Teacher matrix endpoint returns grades + attendance per student
    matrix = client.get(f"/teacher/disciplines/{ctx['d1'].id}/matrix", headers=t_hdr)
    assert matrix.status_code == 200, matrix.text
    m = matrix.json()
    assert m["discipline_id"] == ctx["d1"].id
    assert len(m["groups"]) == 1
    assert m["selected_group_id"] == ctx["g1"].id
    assert len(m["students"]) == 1
    row = m["students"][0]
    assert row["student_id"] == ctx["student1"].id
    assert row["attendance_present"] == 1
    assert row["attendance_percent"] == 100.0
    assert row["attendance_by_lesson"][str(ctx["lesson1"].id)] == "present"

    # Non-enrolled student cannot access teacher matrix
    assert client.get(f"/teacher/disciplines/{ctx['d1'].id}/matrix", headers=s2_hdr).status_code == 403


def test_search_cyrillic_tokens_and_scope(ctx):
    client = ctx["client"]
    headers = login(client, "student1_ext", "StudentPass123!")
    url = "/search/"
    def search(query):
        response = client.get(url, params={"q": query}, headers=headers)
        assert response.status_code == 200, response.text
        return response.json()
    assert [row["id"] for row in search("ПРОГРАММИРОВАНИЕ")["disciplines"]] == [ctx["d1"].id]
    assert [row["id"] for row in search("ЛАБОРАТОРНАЯ №1")["tasks"]] == [ctx["t1"].id]
    assert not search("физика")["disciplines"]
    assert not search("%_")["tasks"]
    item = ctx["db"].get(Task, ctx["t1"].id)
    item.title = "Отчёт по лабораторной 1"
    ctx["db"].commit()
    assert [row["id"] for row in search("ОТЧЕТ лабораторной")["tasks"]] == [item.id]
