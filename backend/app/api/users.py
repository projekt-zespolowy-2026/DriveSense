from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, get_current_user, require_role, unauthorized_error
from app.core.security import hash_password
from app.db.session import get_session
from app.models import User
from app.schemas.user import UserCreate, UserResponse

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(get_current_user)])


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    user = session.get(User, current_user.id)
    if user is None or user.status != "active":
        raise unauthorized_error()
    return user


@router.post(
    "",
    response_model=UserResponse,
    status_code=201,
    dependencies=[Depends(require_role("admin"))],
)
def create_user(
    data: UserCreate,
    session: Annotated[Session, Depends(get_session)],
) -> User:
    user = User(email=data.email, password_hash=hash_password(data.password), role=data.role)
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, f"User with email {data.email} already exists.") from None
    return user
