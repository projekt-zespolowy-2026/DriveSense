from collections.abc import Callable
from typing import Annotated, NamedTuple, get_args

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import decode_token
from app.schemas.user import Role

bearer_scheme = HTTPBearer(scheme_name="BearerAuth", auto_error=False)


class CurrentUser(NamedTuple):
    id: int
    role: Role


def unauthorized_error() -> HTTPException:
    return HTTPException(
        401, "Missing or invalid access token.", headers={"WWW-Authenticate": "Bearer"}
    )


def get_current_user(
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

    if user.role not in get_args(Role):
        raise unauthorized
    return user


def require_role(*allowed_roles: Role) -> Callable[[CurrentUser], CurrentUser]:

    def check_role(user: Annotated[CurrentUser, Depends(get_current_user)]) -> CurrentUser:
        if user.role not in allowed_roles:
            raise HTTPException(403, f"Role {user.role} cannot access this resource.")
        return user

    return check_role
