from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pwdlib import PasswordHash

from app.database.connection import Base, get_db
from app.main import app
from app.models import (
    Attendance,
    AttendanceStatus,
    Discipline,
    Group,
    GroupDiscipline,
    Lesson,
    Role,
    Submission,
    Task,
    User,
)


@pytest.fixture
def mvp_context(tmp_path, monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "test-jwt-secret-key-that-is-at-least-32-characters")
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("MAX_UPLOAD_SIZE_MB", "2")

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    testing_session = sessionmaker(bind=engine, expire_on_commit=False)
    db = testing_session()
    hasher = PasswordHash.recommended()

    admin_role = Role(name="admin")
    teacher_role = Role(name="teacher")
    student_role = Role(name="student")
    group_one = Group(name="MVP-01")
    group_two = Group(name="MVP-02")
    db.add_all([admin_role, teacher_role, student_role, group_one, group_two])
    db.flush()

    admin = User(
        username="mvpadmin", full_name="MVP Admin",
        password_hash=hasher.hash("AdminStrongPass123"), role_id=admin_role.id,
    )
    teacher_one = User(
        username="teacherone", full_name="Teacher One",
        password_hash=hasher.hash("TeacherStrongPass123"), role_id=teacher_role.id,
    )
    teacher_two = User(
        username="teachertwo", full_name="Teacher Two",
        password_hash=hasher.hash("TeacherStrongPass123"), role_id=teacher_role.id,
    )
    student_one = User(
        username="studentone", full_name="Student One",
        password_hash=hasher.hash("StudentStrongPass123"), role_id=student_role.id,
        group_id=group_one.id,
    )
    student_two = User(
        username="studenttwo", full_name="Student Two",
        password_hash=hasher.hash("StudentStrongPass123"), role_id=student_role.id,
        group_id=group_two.id,
    )
    db.add_all([admin, teacher_one, teacher_two, student_one, student_two])
    db.flush()

    discipline_one = Discipline(name="MVP Programming", description="Test discipline", teacher_id=teacher_one.id)
    discipline_two = Discipline(name="MVP Databases", description="Other discipline", teacher_id=teacher_two.id)
    db.add_all([discipline_one, discipline_two])
    db.flush()
    db.add_all([
        GroupDiscipline(group_id=group_one.id, discipline_id=discipline_one.id, teacher_id=teacher_one.id),
        GroupDiscipline(group_id=group_two.id, discipline_id=discipline_two.id, teacher_id=teacher_two.id),
    ])

    task_one = Task(
        discipline_id=discipline_one.id, title="MVP Task One", description="Upload test",
        deadline=datetime.now() + timedelta(days=2), max_score=100, display_order=1,
    )
    task_two = Task(
        discipline_id=discipline_two.id, title="MVP Task Two", description="Private task",
        deadline=datetime.now() + timedelta(days=2), max_score=100, display_order=1,
    )
    lesson_one = Lesson(
        discipline_id=discipline_one.id, group_id=group_one.id,
        starts_at=datetime.now() + timedelta(days=1), topic="MVP lesson one",
    )
    lesson_two = Lesson(
        discipline_id=discipline_two.id, group_id=group_two.id,
        starts_at=datetime.now() + timedelta(days=1), topic="MVP lesson two",
    )
    db.add_all([task_one, task_two, lesson_one, lesson_two])
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield {
            "client": client,
            "db": db,
            "admin": admin,
            "teacher_one": teacher_one,
            "teacher_two": teacher_two,
            "student_one": student_one,
            "student_two": student_two,
            "group_one": group_one,
            "group_two": group_two,
            "discipline_one": discipline_one,
            "discipline_two": discipline_two,
            "task_one": task_one,
            "task_two": task_two,
            "lesson_one": lesson_one,
            "lesson_two": lesson_two,
        }
    app.dependency_overrides.clear()
    db.close()
    engine.dispose()


def auth_headers(client, username, password):
    response = client.post("/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_student_teacher_login_and_object_level_access(mvp_context):
    client = mvp_context["client"]
    student_headers = auth_headers(client, "studentone", "StudentStrongPass123")
    teacher_headers = auth_headers(client, "teacherone", "TeacherStrongPass123")

    assert client.get("/tasks/", headers=student_headers).status_code == 200
    assert client.get(f"/tasks/{mvp_context['task_one'].id}", headers=student_headers).status_code == 200
    assert client.get(f"/tasks/{mvp_context['task_two'].id}", headers=student_headers).status_code == 403

    assert client.get("/groups/", headers=student_headers).json() == [
        {"id": mvp_context["group_one"].id, "name": "MVP-01"}
    ]
    assert client.get(f"/groups/{mvp_context['group_two'].id}", headers=student_headers).status_code == 403
    assert client.get(f"/student/disciplines/{mvp_context['discipline_two'].id}", headers=student_headers).status_code == 403

    own_journal = client.get(
        f"/teacher/groups/{mvp_context['group_one'].id}/journal",
        headers=teacher_headers,
    )
    assert own_journal.status_code == 200, own_journal.text
    foreign_journal = client.get(
        f"/teacher/groups/{mvp_context['group_two'].id}/journal",
        headers=teacher_headers,
    )
    assert foreign_journal.status_code == 403


def test_upload_validation_duplicate_prevention_and_protected_download(mvp_context):
    client = mvp_context["client"]
    db = mvp_context["db"]
    student_headers = auth_headers(client, "studentone", "StudentStrongPass123")
    other_student_headers = auth_headers(client, "studenttwo", "StudentStrongPass123")
    task_id = mvp_context["task_one"].id

    invalid = client.post(
        f"/tasks/{task_id}/submissions",
        headers=student_headers,
        files={"file": ("bad.exe", b"not allowed", "application/octet-stream")},
    )
    assert invalid.status_code == 415
    assert db.scalar(select(func.count(Submission.id))) == 0

    uploaded = client.post(
        f"/tasks/{task_id}/submissions",
        headers=student_headers,
        files={"file": ("solution.txt", "print('hello')".encode("utf-8"), "text/plain")},
    )
    assert uploaded.status_code == 201, uploaded.text
    submission_id = uploaded.json()["id"]

    duplicate = client.post(
        f"/tasks/{task_id}/submissions",
        headers=student_headers,
        files={"file": ("solution.txt", b"second click", "text/plain")},
    )
    assert duplicate.status_code == 409
    assert db.scalar(select(func.count(Submission.id))) == 1

    own_download = client.get(f"/submissions/{submission_id}/file", headers=student_headers)
    assert own_download.status_code == 200
    foreign_download = client.get(f"/submissions/{submission_id}/file", headers=other_student_headers)
    assert foreign_download.status_code == 403


def test_student_dashboard_settings_are_persistent_and_do_not_delete_data(mvp_context):
    client = mvp_context["client"]
    student_headers = auth_headers(client, "studentone", "StudentStrongPass123")

    dashboard = client.get("/dashboard/student", headers=student_headers)
    assert dashboard.status_code == 200, dashboard.text
    assert any(block["block_key"] == "disciplines" for block in dashboard.json()["blocks"])

    updated = client.put(
        "/dashboard/settings",
        headers=student_headers,
        json={
            "blocks": [
                {"block_key": "disciplines", "is_visible": True, "position": 1},
                {"block_key": "attendance", "is_visible": True, "position": 2},
            ]
        },
    )
    assert updated.status_code == 200, updated.text
    settings = client.get("/dashboard/settings", headers=student_headers)
    assert settings.status_code == 200
    visible = [item["block_key"] for item in settings.json() if item["is_visible"]]
    assert visible == ["disciplines", "attendance"]
    # Скрытие блока не удаляет назначенные студенту дисциплины.
    disciplines = client.get("/student/disciplines", headers=student_headers)
    assert disciplines.status_code == 200
    assert len(disciplines.json()) == 1


def test_teacher_queue_filter_counts_and_attendance_updates_without_duplicates(mvp_context):
    client = mvp_context["client"]
    db = mvp_context["db"]
    teacher_headers = auth_headers(client, "teacherone", "TeacherStrongPass123")
    student = mvp_context["student_one"]
    task = mvp_context["task_one"]

    submission = Submission(
        task_id=task.id,
        student_id=student.id,
        file_name="seed-test.txt",
        file_path="app/seed/files/lab1.txt",
        submitted_at=datetime.now(),
        review_status="submitted",
    )
    db.add(submission)
    db.commit()

    dashboard = client.get("/teacher/dashboard", headers=teacher_headers)
    assert dashboard.status_code == 200, dashboard.text
    assert dashboard.json()["counts"]["total"] == 1
    assert dashboard.json()["submissions"][0]["review_status"] == "submitted"

    forbidden_filter = client.get(
        f"/teacher/dashboard?group_id={mvp_context['group_two'].id}",
        headers=teacher_headers,
    )
    assert forbidden_filter.status_code == 403

    lesson_id = mvp_context["lesson_one"].id
    mark_payload = {"records": [{"student_id": student.id, "status": "present"}]}
    first_save = client.put(
        f"/teacher/lessons/{lesson_id}/attendance",
        headers=teacher_headers,
        json=mark_payload,
    )
    assert first_save.status_code == 200, first_save.text

    mark_payload["records"][0]["status"] = "absent"
    second_save = client.put(
        f"/teacher/lessons/{lesson_id}/attendance",
        headers=teacher_headers,
        json=mark_payload,
    )
    assert second_save.status_code == 200, second_save.text
    assert db.scalar(select(func.count(Attendance.id)).where(Attendance.lesson_id == lesson_id)) == 1
    attendance = db.scalar(select(Attendance).where(Attendance.lesson_id == lesson_id))
    assert attendance.status == AttendanceStatus.ABSENT


def test_logout_invalidates_existing_access_token(mvp_context):
    client = mvp_context["client"]
    headers = auth_headers(client, "studentone", "StudentStrongPass123")
    assert client.get("/auth/me", headers=headers).status_code == 200
    logout = client.post("/auth/logout", headers=headers)
    assert logout.status_code == 204
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_student_attendance_matrix_includes_own_group(mvp_context):
    db = mvp_context["db"]
    client = mvp_context["client"]
    student = mvp_context["student_one"]
    other = mvp_context["student_two"]
    other.group_id = student.group_id
    db.commit()
    headers = auth_headers(client, "studentone", "StudentStrongPass123")
    response = client.get(f"/student/disciplines/{mvp_context['discipline_one'].id}", headers=headers)
    assert response.status_code == 200, response.text
    rows = response.json()["attendance_matrix"]["students"]
    assert [row["student_id"] for row in rows] == [student.id, other.id]
