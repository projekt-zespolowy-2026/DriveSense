from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, get_current_user, require_role
from app.db.session import get_session
from app.models import User, Vehicle
from app.schemas.vehicle import VehicleCreate, VehicleList, VehicleResponse

router = APIRouter(prefix="/vehicles", tags=["vehicles"])


@router.get("", response_model=VehicleList)
def list_vehicles(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> VehicleList:
    query = select(Vehicle)
    if current_user.role == "driver":
        query = query.where(Vehicle.owner_id == current_user.id)

    total = session.scalar(select(func.count()).select_from(query.subquery()))
    vehicles = session.scalars(query.order_by(Vehicle.id).limit(limit).offset(offset))
    items = [VehicleResponse.model_validate(vehicle) for vehicle in vehicles]
    return VehicleList(total=total, limit=limit, offset=offset, items=items)


@router.post(
    "",
    response_model=VehicleResponse,
    status_code=201,
    dependencies=[Depends(require_role("admin"))],
)
def create_vehicle(
    data: VehicleCreate,
    session: Annotated[Session, Depends(get_session)],
) -> Vehicle:
    if data.owner_id is not None and session.get(User, data.owner_id) is None:
        raise RequestValidationError(
            [{"loc": ("body", "owner_id"), "type": "unknown_user", "msg": "User does not exist."}]
        )

    vehicle = Vehicle(**data.model_dump())
    session.add(vehicle)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, f"Vehicle with VIN {data.vin} already exists.") from None
    return vehicle
