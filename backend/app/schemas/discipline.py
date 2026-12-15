from pydantic import BaseModel, ConfigDict, Field


# Данные для создания дисциплины
class DisciplineCreate(BaseModel):
    department: str | None = None
    assessment_type: str | None = None
    academic_year: str | None = None
    semester: int | None = None
    semester_index: int | None = None
    semester_count: int | None = None
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    teacher_id: int | None = None


# Данные для изменения дисциплины
class DisciplineUpdate(BaseModel):
    department: str | None = None
    assessment_type: str | None = None
    academic_year: str | None = None
    semester: int | None = None
    semester_index: int | None = None
    semester_count: int | None = None
    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=100
    )

    description: str | None = None
    teacher_id: int | None = None


# Данные дисциплины, возвращаемые клиенту
class DisciplineRead(BaseModel):
    department: str | None = None
    assessment_type: str | None = None
    academic_year: str | None = None
    semester: int | None = None
    semester_index: int | None = None
    semester_count: int | None = None
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    teacher_id: int | None