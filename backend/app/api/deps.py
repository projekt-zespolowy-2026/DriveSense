from collections.abc import Callable
from typing import Annotated, NamedTuple, get_args

import jwt
from fastapi import Depends, HTTPException, Query
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_token, hash_device_token
from app.db.session import get_session
from app.models import Device, User
from app.schemas.limits import MAX_SAFE_INTEGER
from app.schemas.user import Role

bearer_scheme = HTTPBearer(scheme_name="BearerAuth", auto_error=False)
device_token_scheme = APIKeyHeader(
    name="X-Device-Token", scheme_name="DeviceToken", auto_error=False
)

# górny limit, liczba większa od bigint kończy się w bazie błędem 500
Offset = Annotated[int, Query(ge=0, le=MAX_SAFE_INTEGER)]


class CurrentUser(NamedTuple):
    id: int
    role: Role


def unauthorized_error() -> HTTPException:
    return HTTPException(
        401, "Missing or invalid access token.", headers={"WWW-Authenticate": "Bearer"}
    )


def get_token_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    unauthorized = unauthorized_error()
    if credentials is None:
        raise unauthorized

    try:
        payload = decode_token(credentials.credentials, "access")
        user = CurrentUser(id=int(payload["sub"]), role=payload["role"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise unauthorized from None

    if not 1 <= user.id <= MAX_SAFE_INTEGER or user.role not in get_args(Role):
        raise unauthorized
    return user


def get_current_user(
    token_user: Annotated[CurrentUser, Depends(get_token_user)],
    session: Annotated[Session, Depends(get_session)],
) -> CurrentUser:
    user = session.get(User, token_user.id)
    if user is None or user.status != "active" or user.role != token_user.role:
        raise unauthorized_error()
    return token_user


def get_device_by_token(
    token: Annotated[str | None, Depends(device_token_scheme)],
    session: Annotated[Session, Depends(get_session)],
) -> Device:
    device = None
    if token is not None:
        device = session.scalar(select(Device).where(Device.token_hash == hash_device_token(token)))
    if device is None:
        raise HTTPException(401, "Missing or invalid device token.")
    if device.status != "active":
        raise HTTPException(403, "Device is revoked.")
    return device


def require_role(*allowed_roles: Role) -> Callable[[CurrentUser], CurrentUser]:

    def check_role(user: Annotated[CurrentUser, Depends(get_current_user)]) -> CurrentUser:
        if user.role not in allowed_roles:
            raise HTTPException(403, f"Role {user.role} cannot access this resource.")
        return user

    return check_role
