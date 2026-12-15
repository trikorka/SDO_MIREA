from fastapi import FastAPI, HTTPException
from sqlalchemy import text

from app.database.connection import engine
from app.routers import (
    admin,
    attendance_qr,
    auth,
    dashboard,
    disciplines,
    events,
    group_disciplines,
    groups,
    materials,
    notifications,
    schedule,
    search,
    student,
    submissions,
    task,
    teacher,
    users,
)

app = FastAPI(
    title="University SDO (СДО МИРЭА)",
    description="Система дистанционного образования университета — MVP API",
    version="1.0.0",
)

app.include_router(auth.router)
app.include_router(attendance_qr.router)
app.include_router(admin.router)
app.include_router(users.router)
app.include_router(groups.router)
app.include_router(disciplines.router)
app.include_router(group_disciplines.router)
app.include_router(task.router)
app.include_router(submissions.router)
app.include_router(dashboard.router)
app.include_router(student.router)
app.include_router(teacher.router)
app.include_router(schedule.router)
app.include_router(notifications.router)
app.include_router(materials.router)
app.include_router(events.router)
app.include_router(search.router)


@app.get("/")
def home():
    return {"message": "University SDO backend is running!"}


@app.get("/health")
def health_check():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "ok", "database": "connected"}
    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail="Database connection failed",
        ) from error
