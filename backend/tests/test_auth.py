import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from pwdlib import PasswordHash

from app.database.connection import Base, get_db
from app.main import app
from app.models import Group, Role, User


@pytest.fixture
def auth_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, expire_on_commit=False)
    with TestingSession() as db:
        yield db
    engine.dispose()


@pytest.fixture
def auth_client(auth_db, monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-that-is-at-least-32-characters-long")

    def override_get_db():
        yield auth_db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def create_admin_and_group(db):
    admin_role = Role(name="admin")
    student_role = Role(name="student")
    teacher_role = Role(name="teacher")
    group = Group(name="TEST-01")
    db.add_all([admin_role, student_role, teacher_role, group])
    db.flush()
    admin = User(
        username="testadmin",
        full_name="Test Administrator",
        password_hash=PasswordHash.recommended().hash("VeryStrongPass123"),
        role_id=admin_role.id,
    )
    db.add(admin)
    db.commit()
    return admin, group


def login(client, username, password):
    response = client.post("/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_unauthenticated_requests_are_rejected(auth_client, auth_db):
    create_admin_and_group(auth_db)
    response = auth_client.get("/users/")
    assert response.status_code == 401


def test_invitation_flow_and_single_use(auth_client, auth_db):
    admin, group = create_admin_and_group(auth_db)
    admin_headers = login(auth_client, "testadmin", "VeryStrongPass123")

    response = auth_client.post(
        "/admin/invitations",
        headers=admin_headers,
        json={
            "username": "newstudent",
            "full_name": "New Student",
            "role": "student",
            "group_id": group.id,
        },
    )
    assert response.status_code == 201, response.text
    token = response.json()["invitation_token"]

    accepted = auth_client.post(
        "/auth/accept-invitation",
        json={"token": token, "password": "StudentStrong123"},
    )
    assert accepted.status_code == 201, accepted.text
    assert accepted.json()["username"] == "newstudent"
    assert accepted.json()["role_name"] == "student"

    replay = auth_client.post(
        "/auth/accept-invitation",
        json={"token": token, "password": "AnotherStrong123"},
    )
    assert replay.status_code == 400

    student_headers = login(auth_client, "newstudent", "StudentStrong123")
    profile = auth_client.get("/auth/me", headers=student_headers)
    assert profile.status_code == 200
    assert profile.json()["role_name"] == "student"


def test_student_cannot_use_admin_api_or_read_user_directory(auth_client, auth_db):
    _admin, group = create_admin_and_group(auth_db)
    student_role = auth_db.query(Role).filter_by(name="student").one()
    student = User(
        username="student1",
        full_name="Student One",
        password_hash=PasswordHash.recommended().hash("StudentStrong123"),
        role_id=student_role.id,
        group_id=group.id,
    )
    auth_db.add(student)
    auth_db.commit()

    headers = login(auth_client, "student1", "StudentStrong123")
    assert auth_client.get("/users/", headers=headers).status_code == 403
    assert auth_client.get("/admin/invitations", headers=headers).status_code == 403
    assert auth_client.post(
        "/groups/", headers=headers, json={"name": "FORBIDDEN"}
    ).status_code == 403


def test_admin_role_cannot_be_requested_through_invitation(auth_client, auth_db):
    create_admin_and_group(auth_db)
    headers = login(auth_client, "testadmin", "VeryStrongPass123")
    response = auth_client.post(
        "/admin/invitations",
        headers=headers,
        json={"username": "eviladmin", "full_name": "Evil Admin", "role": "admin"},
    )
    assert response.status_code == 422
