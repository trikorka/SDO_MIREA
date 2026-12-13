from typing import Any

from pydantic import BaseModel, Field


class DashboardBlockUpdate(BaseModel):
    block_key: str = Field(min_length=1, max_length=80)
    is_visible: bool
    position: int = Field(ge=0, le=1000)
    settings: dict[str, Any] = Field(default_factory=dict)


class DashboardSettingsUpdate(BaseModel):
    blocks: list[DashboardBlockUpdate] = Field(max_length=20)
