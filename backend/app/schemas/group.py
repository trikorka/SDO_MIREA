from pydantic import BaseModel, ConfigDict, Field


# Данные для создания группы
class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=50)


# Данные для изменения группы
class GroupUpdate(BaseModel):
    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=50
    )


# Данные группы, возвращаемые клиенту
class GroupRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str