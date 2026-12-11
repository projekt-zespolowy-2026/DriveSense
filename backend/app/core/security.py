import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings

ALGORITHM = "HS256"
ACCESS_TOKEN_LIFETIME = timedelta(minutes=15)
REFRESH_TOKEN_LIFETIME = timedelta(days=7)

TokenType = Literal["access", "refresh"]

password_hasher = PasswordHasher(time_cost=3, memory_cost=64 * 1024, parallelism=1)


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    # także uszkodzony hash w bazie: ma dać odmowę (401), a nie błąd serwera (500)
    except (VerificationError, InvalidHashError):
        return False


def generate_device_token() -> str:
    return secrets.token_urlsafe(32)


def hash_device_token(token: str) -> bytes:
    # SHA-256 wystarcza, bo token jest losowy (256 bitów); Argon2id jest dla haseł
    return hashlib.sha256(token.encode()).digest()


def create_access_token(user_id: int, role: str) -> str:
    return _create_token(user_id, "access", ACCESS_TOKEN_LIFETIME, {"role": role})


def create_refresh_token(user_id: int) -> str:
    # przy odświeżaniu rola jest czytana z bazy
    return _create_token(user_id, "refresh", REFRESH_TOKEN_LIFETIME, {})


def decode_token(token: str, expected_type: TokenType) -> dict[str, Any]:
    payload = jwt.decode(
        token,
        settings.jwt_secret.get_secret_value(),
        algorithms=[ALGORITHM],
        options={"require": ["sub", "type", "iat", "exp"]},
    )
    if payload["type"] != expected_type:
        raise jwt.InvalidTokenError("Wrong token type")
    return payload


def _create_token(
    user_id: int, token_type: TokenType, lifetime: timedelta, extra_claims: dict[str, str]
) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + lifetime,
        **extra_claims,
    }
    return jwt.encode(payload, settings.jwt_secret.get_secret_value(), algorithm=ALGORITHM)
