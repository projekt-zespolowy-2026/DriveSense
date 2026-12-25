from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, Offset, get_current_user, require_role
from app.db.session import get_session
from app.models import User, Vehicle
from app.schemas.limits import MAX_SAFE_INTEGER
from app.schemas.vehicle import VehicleCreate, VehicleList, VehicleResponse, VehicleUpdate

router = APIRouter(prefix="/vehicles", tags=["vehicles"])

VehicleId = Annotated[int, Path(ge=1, le=MAX_SAFE_INTEGER)]


def check_owner_exists(session: Session, owner_id: int | None) -> None:
    if owner_id is not None and session.get(User, owner_id) is None:
        raise RequestValidationError(
            [{"loc": ("body", "owner_id"), "type": "unknown_user", "msg": "User does not exist."}]
        )


@router.get("", response_model=VehicleList)
def list_vehicles(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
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
    check_owner_exists(session, data.owner_id)

    vehicle = Vehicle(**data.model_dump())
    session.add(vehicle)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, f"Vehicle with VIN {data.vin} already exists.") from None
    return vehicle


def find_vehicle(session: Session, vehicle_id: int) -> Vehicle:
    vehicle = session.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(404, f"Vehicle {vehicle_id} does not exist.")
    return vehicle


@router.get("/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(
    vehicle_id: VehicleId,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> Vehicle:
    vehicle = find_vehicle(session, vehicle_id)
    # cudzy pojazd wygląda dla kierowcy tak samo jak nieistniejący
    if current_user.role == "driver" and vehicle.owner_id != current_user.id:
        raise HTTPException(404, f"Vehicle {vehicle_id} does not exist.")
    return vehicle


@router.patch(
    "/{vehicle_id}",
    response_model=VehicleResponse,
    dependencies=[Depends(require_role("admin"))],
)
def update_vehicle(
    vehicle_id: VehicleId,
    data: VehicleUpdate,
    session: Annotated[Session, Depends(get_session)],
) -> Vehicle:
    vehicle = find_vehicle(session, vehicle_id)
    check_owner_exists(session, data.owner_id)

    # exclude_unset: zmieniamy tylko pola, które przyszły w żądaniu
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(vehicle, field, value)
    session.commit()
    return vehicle
