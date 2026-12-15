from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AcademicEventCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    event_type: Literal["general", "exam", "retake", "consultation", "deadline", "olympiad"] = "general"
    starts_at: datetime
    ends_at: datetime | None = None
    location: str | None = Field(default=None, max_length=200)
    discipline_id: int | None = Field(default=None, gt=0)
    group_id: int | None = Field(default=None, gt=0)
