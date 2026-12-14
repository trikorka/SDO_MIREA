from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TaskCreate(BaseModel):
    discipline_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=150)
    description: str = Field(default="", max_length=10000)
    deadline: datetime
    max_score: float = Field(default=100.0, gt=0, le=10000)
    display_order: int = Field(default=1, ge=0)


class TaskUpdate(BaseModel):
    discipline_id: int | None = Field(default=None, gt=0)
    title: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=10000)
    deadline: datetime | None = None
    max_score: float | None = Field(default=None, gt=0, le=10000)
    display_order: int | None = Field(default=None, ge=0)


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    discipline_id: int
    discipline_name: str
    title: str
    description: str
    deadline: datetime
    max_score: float
    display_order: int
    submission_status: str | None = None
    submission_id: int | None = None


class SubmissionRead(BaseModel):
    id: int
    task_id: int
    student_id: int
    student_name: str
    file_name: str | None = None
    text_answer: str | None = None
    attempt_number: int = 1
    submitted_at: datetime
    review_status: str
    file_url: str | None = None


class SubmissionCreated(BaseModel):
    id: int
    task_id: int
    student_id: int
    file_name: str | None = None
    text_answer: str | None = None
    attempt_number: int = 1
    submitted_at: datetime
    review_status: str
    file_url: str | None = None
    message: str
