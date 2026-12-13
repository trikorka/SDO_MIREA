import os
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password, password_hash)
    except (ValueError, TypeError):
        return False


def get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET_KEY", "")
    if len(secret) < 32 or secret == "replace_with_a_random_secret_at_least_32_characters":
        raise RuntimeError(
            "JWT_SECRET_KEY is not configured. Add a random secret of at least 32 characters to backend/.env."
        )
    return secret


def create_access_token(user_id: int, token_version: int = 0) -> tuple[str, int]:
    expires_minutes = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
    if expires_minutes < 1:
        raise RuntimeError("ACCESS_TOKEN_EXPIRE_MINUTES must be at least 1.")

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=expires_minutes)
    payload = {
        "sub": str(user_id),
        "ver": int(token_version),
        "iat": now,
        "exp": expires_at,
        "type": "access",
    }
    token = jwt.encode(payload, get_jwt_secret(), algorithm="HS256")
    return token, expires_minutes * 60


def decode_access_token(token: str) -> dict:
    payload = jwt.decode(
        token,
        get_jwt_secret(),
        algorithms=["HS256"],
        options={"require": ["sub", "iat", "exp"]},
    )
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("Wrong token type")
    return payload
