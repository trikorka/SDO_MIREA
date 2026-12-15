from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, HttpUrl
from typing import Literal


class TaskExample(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    url: HttpUrl


class TaskCreate(BaseModel):
    assignment_title: str | None = Field(default=None, max_length=200)
    work_type: Literal["practice", "laboratory", "test", "extra", "other"] | None = None
    examples: list[TaskExample] = Field(default_factory=list, max_length=20)
    passing_score: float | None = Field(default=None, ge=0)
    category: Literal["current", "semester", "employment", "achievements", "extra"] = "current"
    discipline_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=150)
    description: str = Field(default="", max_length=10000)
    deadline: datetime
    max_score: float = Field(default=100.0, gt=0, le=10000)
    display_order: int = Field(default=1, ge=0)


class TaskUpdate(BaseModel):
    assignment_title: str | None = Field(default=None, max_length=200)
    work_type: Literal["practice", "laboratory", "test", "extra", "other"] | None = None
    examples: list[TaskExample] | None = Field(default=None, max_length=20)
    passing_score: float | None = Field(default=None, ge=0)
    category: Literal["current", "semester", "employment", "achievements", "extra"] | None = None
    discipline_id: int | None = Field(default=None, gt=0)
    title: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=10000)
    deadline: datetime | None = None
    max_score: float | None = Field(default=None, gt=0, le=10000)
    display_order: int | None = Field(default=None, ge=0)


class TaskRead(BaseModel):
    assignment_title: str | None = Field(default=None, max_length=200)
    work_type: Literal["practice", "laboratory", "test", "extra", "other"] | None = None
    upload_max_bytes: int = 104857600
    upload_max_files: int = 5
    upload_extensions: list[str] = Field(default_factory=lambda:[".mp4", ".pdf", ".zip"])
    department: str | None = None
    assessment_type: str | None = None
    academic_year: str | None = None
    semester: int | None = None
    semester_index: int | None = None
    semester_count: int | None = None
    passing_score: float | None = None
    category: str = "current"
    examples: list[dict] = Field(default_factory=list)
    format: str = "Учебная работа"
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
    attachments: list[dict] = Field(default_factory=list)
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
