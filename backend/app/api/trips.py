from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_device_by_token
from app.db.session import get_session
from app.models import Device, Vehicle
from app.schemas.trip_ingest import TripIngest

router = APIRouter(prefix="/trips", tags=["trips"])


def check_device_identity(session: Session, device: Device, trip: TripIngest) -> None:
    if trip.device_id != device.device_id:
        raise HTTPException(403, "device_id does not match the device token.")
    if device.vehicle_id is None:
        raise HTTPException(403, "Device has no assigned vehicle.")
    if trip.vin is not None and trip.vin != session.get(Vehicle, device.vehicle_id).vin:
        raise HTTPException(403, "vin does not match the vehicle assigned to the device.")


@router.post("")
def ingest_trip(
    data: TripIngest,
    device: Annotated[Device, Depends(get_device_by_token)],
    session: Annotated[Session, Depends(get_session)],
) -> None:
    check_device_identity(session, device, data)
    # zapis trasy dopiero w PZ-176
    raise HTTPException(501, "Saving trips is not implemented yet.")
