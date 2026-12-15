import os
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile

from app.database.connection import BASE_DIR

ALLOWED_EXTENSIONS = {".txt", ".pdf", ".doc", ".docx", ".py", ".zip", ".xlsx", ".mp4"}

def get_upload_root() -> Path:
    configured = Path(os.getenv("UPLOAD_DIR", "storage/uploads"))
    root = configured if configured.is_absolute() else BASE_DIR / configured
    return root.resolve()


def get_max_file_size() -> int:
    try:
        size_mb = int(os.getenv("MAX_UPLOAD_SIZE_MB", "100"))
    except ValueError as exc:
        raise RuntimeError("MAX_UPLOAD_SIZE_MB must be an integer") from exc
    if size_mb < 1 or size_mb > 100:
        raise RuntimeError("MAX_UPLOAD_SIZE_MB must be between 1 and 100")
    return size_mb * 1024 * 1024


async def read_and_validate_upload(upload: UploadFile) -> tuple[str, bytes]:
    original_name = Path((upload.filename or "file").replace("\\", "/")).name.replace("\r", "").replace("\n", "").replace("\x00", "")
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail="Недопустимый формат файла. Разрешены TXT, PDF, DOC, DOCX, PY, ZIP, XLSX и MP4.",
        )

    content = await upload.read(get_max_file_size() + 1)
    if not content:
        raise HTTPException(status_code=422, detail="Файл пустой")
    if len(content) > get_max_file_size():
        raise HTTPException(status_code=413, detail="Файл превышает допустимый размер")

    if extension in {".txt", ".py"}:
        try:
            content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=415, detail="Текстовый файл должен быть в UTF-8") from exc
        if b"\x00" in content:
            raise HTTPException(status_code=415, detail="Файл не является корректным текстовым файлом")
    elif extension == ".pdf" and not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="Файл не похож на PDF-документ")
    elif extension in {".docx", ".xlsx", ".zip"} and not content.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=415, detail="Файл имеет неверную структуру архива")
    elif extension == ".doc" and not content.startswith(b"\xd0\xcf\x11\xe0"):
        raise HTTPException(status_code=415, detail="Файл не похож на документ DOC")

    if extension == ".mp4" and (len(content) < 12 or content[4:8] != b"ftyp"):
        raise HTTPException(status_code=415, detail="Файл не похож на MP4")

    safe_display_name = original_name[:200]
    return safe_display_name, content


def store_upload(content: bytes, extension: str) -> tuple[Path, str]:
    root = get_upload_root()
    root.mkdir(parents=True, exist_ok=True)
    file_id = uuid4().hex
    # При задании собственного UPLOAD_DIR храним путь относительно backend.
    try:
        absolute_path = (root / f"{file_id}{extension}").resolve()
    except OSError as exc:
        raise HTTPException(status_code=500, detail="Не удалось подготовить хранилище файлов") from exc

    temporary_path = absolute_path.with_name(absolute_path.name + ".tmp")
    try:
        with temporary_path.open("xb") as output:
            output.write(content)
        os.replace(temporary_path, absolute_path)
    except OSError as exc:
        try:
            temporary_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise HTTPException(status_code=500, detail="Не удалось сохранить файл") from exc

    # Путь сохраняется относительно корня backend, чтобы он не зависел от cwd.
    stored_path = absolute_path.relative_to(BASE_DIR.resolve()).as_posix() if BASE_DIR.resolve() in absolute_path.parents else str(absolute_path)
    return absolute_path, stored_path


def resolve_stored_path(stored_path: str) -> Path:
    candidate = Path(stored_path)
    if not candidate.is_absolute():
        candidate = BASE_DIR / candidate
    resolved = candidate.resolve()
    base = BASE_DIR.resolve()
    upload_root = get_upload_root()
    # Разрешаем только файлы backend и настроенного каталога загрузок.
    allowed = (resolved == base or base in resolved.parents or
               resolved == upload_root or upload_root in resolved.parents)
    if not allowed:
        raise HTTPException(status_code=404, detail="Файл не найден")
    if not resolved.is_file():
        raise HTTPException(status_code=404, detail="Файл не найден")
    return resolved
