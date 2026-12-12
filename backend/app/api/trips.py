from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_device_by_token
from app.db.session import get_session
from app.models import Device, DtcCatalog, TelemetrySample, Trip, TripDtc, Vehicle
from app.schemas.trip import TripIngestResult, TripResponse
from app.schemas.trip_ingest import TripIngest

router = APIRouter(prefix="/trips", tags=["trips"])


def check_device_identity(session: Session, device: Device, trip: TripIngest) -> None:
    if trip.device_id != device.device_id:
        raise HTTPException(403, "device_id does not match the device token.")
    if device.vehicle_id is None:
        raise HTTPException(403, "Device has no assigned vehicle.")
    if trip.vin is not None and trip.vin != session.get(Vehicle, device.vehicle_id).vin:
        raise HTTPException(403, "vin does not match the vehicle assigned to the device.")


def find_trip(session: Session, device_id: str, start_time: datetime) -> Trip | None:
    query = select(Trip).where(Trip.device_id == device_id, Trip.start_time == start_time)
    return session.scalar(query)


def to_result(session: Session, trip: Trip, duplicate: bool) -> TripIngestResult:
    codes = select(TripDtc.dtc_code).where(TripDtc.trip_id == trip.id).order_by(TripDtc.dtc_code)
    body = TripResponse.model_validate(trip)
    body.dtc_codes = list(session.scalars(codes))
    return TripIngestResult(trip=body, duplicate=duplicate)


# baza odrzuciłaby nieznany kod dopiero przy zapisie (błąd 500), więc sprawdzamy wcześniej
def check_dtc_codes(session: Session, codes: list[str]) -> None:
    known = set(session.scalars(select(DtcCatalog.code).where(DtcCatalog.code.in_(codes))))
    errors = [
        {
            "loc": ("body", "dtc_codes", index),
            "type": "unknown_dtc_code",
            "msg": f"DTC code {code} is not in the catalog.",
        }
        for index, code in enumerate(codes)
        if code not in known
    ]
    if errors:
        raise RequestValidationError(errors)


def save_trip(session: Session, device: Device, data: TripIngest) -> Trip:
    trip = Trip(
        device_id=device.device_id,
        vehicle_id=device.vehicle_id,
        vin=data.vin,
        start_time=data.start_time,
        end_time=data.end_time,
        source="device",
    )
    session.add(trip)
    session.flush()  # wykonuje INSERT w bazie żeby dostać trip.id, ale nie zatwierdza transakcji
    session.add_all(
        TelemetrySample(trip_id=trip.id, **sample.model_dump()) for sample in data.telemetry
    )
    session.add_all(TripDtc(trip_id=trip.id, dtc_code=code) for code in data.dtc_codes)
    device.last_seen_at = datetime.now(UTC)
    session.commit()
    return trip


@router.post("", status_code=201)
def ingest_trip(
    data: TripIngest,
    device: Annotated[Device, Depends(get_device_by_token)],
    session: Annotated[Session, Depends(get_session)],
    response: Response,
) -> TripIngestResult:
    check_device_identity(session, device, data)
    trip = find_trip(session, data.device_id, data.start_time)
    if trip is None:
        check_dtc_codes(session, data.dtc_codes)
        try:
            return to_result(session, save_trip(session, device, data), duplicate=False)
        except IntegrityError:
            # baza odrzuciła duplikat, który pojawił się po find_trip
            session.rollback()
            trip = find_trip(session, data.device_id, data.start_time)
            if trip is None:
                raise
    response.status_code = 200
    device.last_seen_at = datetime.now(UTC)
    session.commit()
    return to_result(session, trip, duplicate=True)
