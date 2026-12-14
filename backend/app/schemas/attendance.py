from typing import Literal

from pydantic import BaseModel, Field


class AttendanceMark(BaseModel):
    student_id: int = Field(gt=0)
    status: Literal["present", "absent", "excused"]


class AttendanceUpdate(BaseModel):
    records: list[AttendanceMark] = Field(max_length=500)
