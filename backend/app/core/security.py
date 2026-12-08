from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt

from app.core.config import settings

ALGORITHM = "HS256"
ACCESS_TOKEN_LIFETIME = timedelta(minutes=15)
REFRESH_TOKEN_LIFETIME = timedelta(days=7)

TokenType = Literal["access", "refresh"]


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
