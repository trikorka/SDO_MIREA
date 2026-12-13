
from pydantic import BaseModel, ConfigDict, Field


class GroupDisciplineCreate(BaseModel):
    group_id: int = Field(gt=0)
    discipline_id: int = Field(gt=0)
    teacher_id: int | None = Field(default=None, gt=0)


class GroupDisciplineUpdate(BaseModel):
    teacher_id: int | None = Field(default=None, gt=0)


class GroupDisciplineRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    group_id: int
    discipline_id: int
    teacher_id: int | None
