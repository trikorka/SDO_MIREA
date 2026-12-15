import mimetypes
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.access import can_access_discipline, get_role_name, teacher_owns_discipline
from app.auth.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Discipline, GroupDiscipline, StudyMaterial, User
from app.services.files import read_and_validate_upload, resolve_stored_path, store_upload
from app.services.notifications import notify_discipline_students

router = APIRouter(prefix="/materials", tags=["Study Materials"])


def serialize_material(
    material: StudyMaterial, discipline_name: str, author_name: str
) -> dict:
    return {
        "id": material.id,
        "discipline_id": material.discipline_id,
        "discipline_name": discipline_name,
        "title": material.title,
            "category": material.category,
        "description": material.description,
        "file_name": material.file_name,
        "file_url": f"/materials/{material.id}/file" if material.file_path else None,
        "external_url": material.external_url,
        "uploaded_by_name": author_name,
        "created_at": material.created_at,
    }


@router.get("/")
def list_materials(
    discipline_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    stmt = (
        select(StudyMaterial, Discipline.name, User.full_name)
        .join(Discipline, Discipline.id == StudyMaterial.discipline_id)
        .join(User, User.id == StudyMaterial.uploaded_by_id)
    )
    if role_name == "student":
        if current_user.group_id is None:
            return []
        stmt = stmt.join(
            GroupDiscipline,
            GroupDiscipline.discipline_id == StudyMaterial.discipline_id,
        ).where(GroupDiscipline.group_id == current_user.group_id)
    elif role_name == "teacher":
        stmt = stmt.join(
            GroupDiscipline,
            GroupDiscipline.discipline_id == StudyMaterial.discipline_id,
        ).where(
            func.coalesce(GroupDiscipline.teacher_id, Discipline.teacher_id)
            == current_user.id
        )

    if discipline_id is not None:
        if not can_access_discipline(db, current_user, discipline_id):
            raise HTTPException(status_code=403, detail="Нет доступа к этой дисциплине")
        stmt = stmt.where(StudyMaterial.discipline_id == discipline_id)

    rows = db.execute(
        stmt.distinct().order_by(StudyMaterial.created_at.desc(), StudyMaterial.id.desc())
    ).all()
    return [serialize_material(m, d_name, u_name) for m, d_name, u_name in rows]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_material(
    discipline_id: int = Form(...),
    title: str = Form(...),
    description: str | None = Form(None),
    category: str | None = Form(None),
    external_url: str | None = Form(None),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    role_name = get_role_name(db, current_user)
    if role_name not in {"teacher", "admin"}:
        raise HTTPException(
            status_code=403,
            detail="Загружать учебные материалы могут только преподаватели и администраторы",
        )
    discipline = db.get(Discipline, discipline_id)
    if discipline is None:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")
    if role_name == "teacher" and not teacher_owns_discipline(
        db, current_user.id, discipline_id
    ):
        raise HTTPException(
            status_code=403, detail="Вы не назначены на эту дисциплину"
        )

    clean_title = title.strip()
    if not clean_title:
        raise HTTPException(status_code=422, detail="Название материала не может быть пустым")
    clean_url = external_url.strip() if external_url else None
    if clean_url and not (
        clean_url.startswith("http://") or clean_url.startswith("https://")
    ):
        raise HTTPException(
            status_code=422, detail="Ссылка должна начинаться с http:// или https://"
        )
    if file is None and not clean_url:
        raise HTTPException(
            status_code=422,
            detail="Прикрепите файл или укажите ссылку на учебный материал",
        )

    display_name = None
    stored_path = None
    absolute_path = None
    if file is not None and file.filename:
        display_name, content = await read_and_validate_upload(file)
        extension = Path(display_name).suffix.lower()
        absolute_path, stored_path = store_upload(content, extension)

    material = StudyMaterial(
        discipline_id=discipline_id,
        uploaded_by_id=current_user.id,
        title=clean_title,
        category=category,
        description=description.strip() if description and description.strip() else None,
        file_name=display_name,
        file_path=stored_path,
        external_url=clean_url,
        created_at=datetime.now(),
    )
    db.add(material)
    try:
        db.flush()
        notify_discipline_students(
            db,
            discipline_id,
            title=f"Новый учебный материал: {discipline.name}",
            message=f"Преподаватель добавил материал «{clean_title}».",
        )
        db.commit()
        db.refresh(material)
    except Exception:
        db.rollback()
        if absolute_path is not None:
            absolute_path.unlink(missing_ok=True)
        raise

    return serialize_material(material, discipline.name, current_user.full_name)


@router.get("/{material_id}/file")
def download_material_file(
    material_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    material = db.get(StudyMaterial, material_id)
    if material is None:
        raise HTTPException(status_code=404, detail="Учебный материал не найден")
    if not can_access_discipline(db, current_user, material.discipline_id):
        raise HTTPException(status_code=403, detail="Нет доступа к этому материалу")
    if not material.file_path or not material.file_name:
        raise HTTPException(status_code=404, detail="К этому материалу не прикреплён файл")
    path = resolve_stored_path(material.file_path)
    content_type, _ = mimetypes.guess_type(material.file_name)
    return FileResponse(
        path,
        media_type=content_type or "application/octet-stream",
        filename=material.file_name,
    )


@router.delete("/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_material(
    material_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    material = db.get(StudyMaterial, material_id)
    if material is None:
        raise HTTPException(status_code=404, detail="Учебный материал не найден")
    role_name = get_role_name(db, current_user)
    if role_name == "student":
        raise HTTPException(status_code=403, detail="Недостаточно прав")
    if role_name == "teacher" and not teacher_owns_discipline(
        db, current_user.id, material.discipline_id
    ):
        raise HTTPException(status_code=403, detail="Нет прав на удаление этого материала")
    db.delete(material)
    db.commit()
    return None
