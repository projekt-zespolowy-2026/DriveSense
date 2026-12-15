from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, Offset, get_current_user
from app.db.session import get_session
from app.models import DtcCatalog
from app.schemas.dtc import DtcCodeList, DtcCodeResponse, DtcSeverity
from app.schemas.user import Role
from app.schemas.vehicle import NO_NUL

router = APIRouter(prefix="/dtc", tags=["dtc"], dependencies=[Depends(get_current_user)])


def to_response(entry: DtcCatalog, role: Role) -> DtcCodeResponse:
    item = DtcCodeResponse.model_validate(entry)
    if role not in ("mechanic", "admin"):
        item.mechanic_advice = None
    return item


# exclude_none: mechanic_advice znika z json-a zamiast zwracać null
@router.get("", response_model=DtcCodeList, response_model_exclude_none=True)
def list_dtc(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    severity: DtcSeverity | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> DtcCodeList:
    query = select(DtcCatalog)
    if severity is not None:
        query = query.where(DtcCatalog.severity == severity)

    total = session.scalar(select(func.count()).select_from(query.subquery()))
    entries = session.scalars(query.order_by(DtcCatalog.code).limit(limit).offset(offset))
    items = [to_response(entry, current_user.role) for entry in entries]
    return DtcCodeList(total=total, limit=limit, offset=offset, items=items)


@router.get("/{code}", response_model=DtcCodeResponse, response_model_exclude_none=True)
def get_dtc(
    code: Annotated[str, Path(pattern=NO_NUL)],
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> DtcCodeResponse:
    entry = session.get(DtcCatalog, code)
    if entry is None:
        raise HTTPException(404, f"DTC code {code} is not in the catalog.")
    return to_response(entry, current_user.role)
