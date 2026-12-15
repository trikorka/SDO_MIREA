"""Short-lived QR check-in. Only an assigned teacher may open a live lesson."""
import base64
import io
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import jwt
import qrcode
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.access import teacher_assignment_exists
from app.auth.dependencies import require_student, require_teacher
from app.auth.security import get_jwt_secret
from app.database.connection import get_db
from app.models import Attendance, AttendanceStatus, Lesson, User

router = APIRouter(prefix="/attendance/qr", tags=["Attendance QR"])

class QrIssue(BaseModel):
    origin: str = Field(max_length=400)

class QrRedeem(BaseModel):
    token: str = Field(max_length=2048)

def live(lesson: Lesson) -> bool:
    # Schedule stores local wall-clock timestamps; compare on the same basis as schedule.py.
    now = datetime.now()
    return bool(lesson.ends_at and lesson.starts_at <= now < lesson.ends_at)

@router.post("/lessons/{lesson_id}")
def issue_qr(lesson_id: int, data: QrIssue, db: Session = Depends(get_db), teacher: User = Depends(require_teacher)):
    lesson = db.get(Lesson, lesson_id)
    if not lesson or not teacher_assignment_exists(db, teacher.id, lesson.group_id, lesson.discipline_id):
        raise HTTPException(403, "Нет доступа к занятию")
    if not live(lesson):
        raise HTTPException(409, "QR доступен только во время занятия")
    origin = urlsplit(data.origin)
    if origin.scheme not in {"http", "https"} or not origin.netloc or origin.username or origin.password or origin.path not in {"", "/"} or origin.query or origin.fragment:
        raise HTTPException(422, "Некорректный адрес приложения")
    now = datetime.now(timezone.utc)
    duration = min(120, max(1, int((lesson.ends_at - datetime.now()).total_seconds())))
    token = jwt.encode({"type":"attendance_qr", "lesson_id":lesson.id, "teacher_id":teacher.id, "iat":now,"exp":now+timedelta(seconds=duration)},get_jwt_secret(),algorithm="HS256")
    url = f"{origin.scheme}://{origin.netloc}/student/check-in#token={token}"
    img = qrcode.make(url); buffer = io.BytesIO(); img.save(buffer,format="PNG")
    return {"image": "data:image/png;base64,"+base64.b64encode(buffer.getvalue()).decode(), "expires_in": duration, "url":url}

@router.post("/redeem")
def redeem_qr(data: QrRedeem, db: Session = Depends(get_db), student: User = Depends(require_student)):
    try:
        payload = jwt.decode(data.token,get_jwt_secret(),algorithms=["HS256"],options={"require":["exp","iat","type","lesson_id","teacher_id"]})
        if payload["type"] != "attendance_qr": raise ValueError()
        lesson = db.get(Lesson,int(payload["lesson_id"]))
        teacher_id = int(payload["teacher_id"])
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise HTTPException(400,"QR недействителен или истёк")
    if not lesson or student.group_id != lesson.group_id or not teacher_assignment_exists(db,teacher_id,lesson.group_id,lesson.discipline_id):
        raise HTTPException(403,"Нет доступа к этому занятию")
    if not live(lesson): raise HTTPException(409,"Занятие уже завершилось или не началось")
    stmt = select(Attendance).where(Attendance.lesson_id==lesson.id,Attendance.student_id==student.id)
    old = db.scalar(stmt)
    if old:
        if old.status == AttendanceStatus.PRESENT: return {"lesson_id":lesson.id,"status":"present","already_marked":True}
        raise HTTPException(409,"Отметка уже выставлена преподавателем")
    db.add(Attendance(lesson_id=lesson.id,student_id=student.id,status=AttendanceStatus.PRESENT))
    try: db.commit()
    except IntegrityError:
        db.rollback(); old=db.scalar(stmt)
        if old and old.status==AttendanceStatus.PRESENT: return {"lesson_id":lesson.id,"status":"present","already_marked":True}
        raise HTTPException(409,"Отметка уже выставлена")
    return {"lesson_id":lesson.id,"status":"present","already_marked":False}
