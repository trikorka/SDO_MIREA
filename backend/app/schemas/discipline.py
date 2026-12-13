from pydantic import BaseModel, ConfigDict, Field


# Данные для создания дисциплины
class DisciplineCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    teacher_id: int | None = None


# Данные для изменения дисциплины
class DisciplineUpdate(BaseModel):
    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=100
    )

    description: str | None = None
    teacher_id: int | None = None


# Данные дисциплины, возвращаемые клиенту
class DisciplineRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    teacher_id: int | None