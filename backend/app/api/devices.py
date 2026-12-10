import hashlib
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_role
from app.db.session import get_session
from app.models import Device, Vehicle
from app.schemas.device import DeviceCreate, DeviceList, DeviceResponse, DeviceWithToken

router = APIRouter(
    prefix="/devices", tags=["devices"], dependencies=[Depends(require_role("admin"))]
)


@router.get("", response_model=DeviceList)
def list_devices(
    session: Annotated[Session, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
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
    if data.vehicle_id is not None and session.get(Vehicle, data.vehicle_id) is None:
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "vehicle_id"),
                    "type": "unknown_vehicle",
                    "msg": "Vehicle does not exist.",
                }
            ]
        )

    token = secrets.token_urlsafe(32)
    device = Device(**data.model_dump(), token_hash=hashlib.sha256(token.encode()).digest())
    session.add(device)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, f"Device {data.device_id} already exists.") from None
    return DeviceWithToken(**DeviceResponse.model_validate(device).model_dump(), token=token)
