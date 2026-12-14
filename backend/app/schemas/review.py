from typing import Literal

from pydantic import BaseModel, Field


class SubmissionReviewUpdate(BaseModel):
    review_status: Literal["in_review", "reviewed", "revision_requested"]
    score: float | None = Field(default=None, ge=0, le=10000)
    comment: str | None = Field(default=None, max_length=5000)


class SubmissionCommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)
