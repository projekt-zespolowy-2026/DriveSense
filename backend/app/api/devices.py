from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import Offset, require_role
from app.core.security import generate_device_token, hash_device_token
from app.db.session import get_session
from app.models import Device, Vehicle
from app.schemas.device import (
    DeviceCreate,
    DeviceList,
    DeviceResponse,
    DeviceUpdate,
    DeviceWithToken,
)
from app.schemas.limits import MAX_SAFE_INTEGER

router = APIRouter(
    prefix="/devices", tags=["devices"], dependencies=[Depends(require_role("admin"))]
)

DevicePk = Annotated[int, Path(ge=1, le=MAX_SAFE_INTEGER)]


def check_vehicle_exists(session: Session, vehicle_id: int | None) -> None:
    if vehicle_id is not None and session.get(Vehicle, vehicle_id) is None:
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "vehicle_id"),
                    "type": "unknown_vehicle",
                    "msg": "Vehicle does not exist.",
                }
            ]
        )


def find_device(session: Session, device_pk: int) -> Device:
    device = session.get(Device, device_pk)
    if device is None:
        raise HTTPException(404, f"Device {device_pk} does not exist.")
    return device


def with_token(device: Device, token: str) -> DeviceWithToken:
    return DeviceWithToken(**DeviceResponse.model_validate(device).model_dump(), token=token)


@router.get("", response_model=DeviceList)
def list_devices(
    session: Annotated[Session, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> DeviceList:
    total = session.scalar(select(func.count()).select_from(Device))
    devices = session.scalars(select(Device).order_by(Device.id).limit(limit).offset(offset))
    items = [DeviceResponse.model_validate(device) for device in devices]
    return DeviceList(total=total, limit=limit, offset=offset, items=items)


@router.post("", response_model=DeviceWithToken, status_code=201)
def create_device(
    data: DeviceCreate,
    session: Annotated[Session, Depends(get_session)],
) -> DeviceWithToken:
    check_vehicle_exists(session, data.vehicle_id)

    token = generate_device_token()
    device = Device(**data.model_dump(), token_hash=hash_device_token(token))
    session.add(device)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, f"Device {data.device_id} already exists.") from None
    return with_token(device, token)


@router.post("/{device_pk}/token", response_model=DeviceWithToken)
def rotate_device_token(
    device_pk: DevicePk,
    session: Annotated[Session, Depends(get_session)],
) -> DeviceWithToken:
    device = find_device(session, device_pk)

    token = generate_device_token()
    device.token_hash = hash_device_token(token)
    session.commit()
    return with_token(device, token)


@router.get("/{device_pk}", response_model=DeviceResponse)
def get_device(
    device_pk: DevicePk,
    session: Annotated[Session, Depends(get_session)],
) -> Device:
    return find_device(session, device_pk)


@router.patch("/{device_pk}", response_model=DeviceResponse)
def update_device(
    device_pk: DevicePk,
    data: DeviceUpdate,
    session: Annotated[Session, Depends(get_session)],
) -> Device:
    device = find_device(session, device_pk)
    check_vehicle_exists(session, data.vehicle_id)

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(device, field, value)
    session.commit()
    return device
