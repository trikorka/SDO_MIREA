from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class InvitationCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    full_name: str = Field(min_length=2, max_length=100)
    role: Literal["student", "teacher"]
    group_id: int | None = None


class InvitationCreated(BaseModel):
    id: int
    username: str
    full_name: str
    role_name: str
    group_id: int | None
    invitation_token: str
    expires_at: datetime


class InvitationRead(BaseModel):
    id: int
    username: str
    full_name: str
    role_name: str
    group_id: int | None
    created_at: datetime
    expires_at: datetime
    used_at: datetime | None
    revoked_at: datetime | None
