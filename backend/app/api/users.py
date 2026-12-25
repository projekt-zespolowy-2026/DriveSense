from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (
    CurrentUser,
    Offset,
    get_current_user,
    require_role,
    unauthorized_error,
)
from app.core.security import hash_password
from app.db.session import get_session
from app.models import User
from app.schemas.limits import MAX_SAFE_INTEGER
from app.schemas.user import UserCreate, UserList, UserResponse, UserUpdate

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(get_current_user)])

UserId = Annotated[int, Path(ge=1, le=MAX_SAFE_INTEGER)]


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    user = session.get(User, current_user.id)
    if user is None or user.status != "active":
        raise unauthorized_error()
    return user


@router.get("", response_model=UserList, dependencies=[Depends(require_role("admin"))])
def list_users(
    session: Annotated[Session, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> UserList:
    total = session.scalar(select(func.count()).select_from(User))
    users = session.scalars(select(User).order_by(User.id).limit(limit).offset(offset))
    items = [UserResponse.model_validate(user) for user in users]
    return UserList(total=total, limit=limit, offset=offset, items=items)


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


def find_user(session: Session, user_id: int) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(404, f"User {user_id} does not exist.")
    return user


@router.get(
    "/{user_id}", response_model=UserResponse, dependencies=[Depends(require_role("admin"))]
)
def get_user(user_id: UserId, session: Annotated[Session, Depends(get_session)]) -> User:
    return find_user(session, user_id)


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: UserId,
    data: UserUpdate,
    current_user: Annotated[CurrentUser, Depends(require_role("admin"))],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    admins = session.scalars(
        select(User.id)
        .where(User.role == "admin", User.status == "active")
        .order_by(User.id)
        .with_for_update()
    ).all()
    if current_user.id not in admins:
        raise unauthorized_error()

    user = find_user(session, user_id)
    removes_admin = data.status == "disabled" or data.role in ("driver", "mechanic")
    if user.id in admins and len(admins) == 1 and removes_admin:
        raise HTTPException(409, "At least one active admin is required.")

    for field, value in data.model_dump(exclude_unset=True).items():
        if user.id == current_user.id and value != getattr(user, field):
            raise RequestValidationError(
                [
                    {
                        "loc": ("body", field),
                        "type": "own_account",
                        "msg": "You cannot change your own role or status.",
                    }
                ]
            )
        setattr(user, field, value)
    session.commit()
    return user
