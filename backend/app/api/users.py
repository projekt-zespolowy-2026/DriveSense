from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, get_current_user, unauthorized_error
from app.db.session import get_session
from app.models import User
from app.schemas.user import UserResponse

# domyślnie zamknięte: każdy endpoint w tym routerze wymaga tokenu (docs/adr/auth.md)
router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(get_current_user)])


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    user = session.get(User, current_user.id)
    # token może być jeszcze ważny, a konto już usunięte lub zablokowane
    if user is None or user.status != "active":
        raise unauthorized_error()
    return user
