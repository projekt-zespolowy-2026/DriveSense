from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    ACCESS_TOKEN_LIFETIME,
    REFRESH_TOKEN_LIFETIME,
    create_access_token,
    create_refresh_token,
    hash_password,
    password_hasher,
    verify_password,
)
from app.db.session import get_session
from app.models import User
from app.schemas.auth import AccessTokenResponse, LoginRequest

router = APIRouter(prefix="/auth", tags=["auth"])

# hasło wprowadzane gdy maila nie ma w bazie,
# dzięki temu nie ujawniamy istniejących maili
DUMMY_PASSWORD_HASH = hash_password("dummy-password")


@router.post("/login")
def login(
    credentials: LoginRequest,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
) -> AccessTokenResponse:
    user = session.scalar(select(User).where(User.email == credentials.email))
    password_hash = user.password_hash if user else DUMMY_PASSWORD_HASH
    password_matches = verify_password(credentials.password, password_hash)

    if user is None or not password_matches or user.status != "active":
        raise HTTPException(401, "Invalid email or password.")

    if password_hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(credentials.password)
        session.commit()

    response.set_cookie(
        "refresh_token",
        create_refresh_token(user.id),
        max_age=int(REFRESH_TOKEN_LIFETIME.total_seconds()),
        path="/",
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )
    return AccessTokenResponse(
        access_token=create_access_token(user.id, user.role),
        expires_in=int(ACCESS_TOKEN_LIFETIME.total_seconds()),
    )
