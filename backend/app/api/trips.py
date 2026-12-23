from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Response
from fastapi.exceptions import RequestValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, Offset, get_current_user, get_device_by_token, require_role
from app.api.trip_import import check_duration, parse_trip, read_body
from app.db.session import get_session
from app.models import Device, DtcCatalog, TelemetrySample, Trip, TripDtc, Vehicle
from app.schemas.limits import MAX_SAFE_INTEGER
from app.schemas.trip import (
    TelemetryResponse,
    TripIngestResult,
    TripList,
    TripResponse,
    TripSource,
)
from app.schemas.trip_ingest import TripIngest

router = APIRouter(prefix="/trips", tags=["trips"])

TripId = Annotated[int, Path(ge=1, le=MAX_SAFE_INTEGER)]


def check_device_id(device: Device, trip: TripIngest) -> None:
    if trip.device_id != device.device_id:
        raise HTTPException(403, "device_id does not match the device token.")


def check_vehicle(session: Session, device: Device, trip: TripIngest) -> None:
    if device.vehicle_id is None:
        raise HTTPException(403, "Device has no assigned vehicle.")
    if trip.vin is not None and trip.vin != session.get(Vehicle, device.vehicle_id).vin:
        raise HTTPException(403, "vin does not match the vehicle assigned to the device.")


def find_trip(session: Session, device_id: str, start_time: datetime) -> Trip | None:
    query = select(Trip).where(Trip.device_id == device_id, Trip.start_time == start_time)
    return session.scalar(query)


# duplikat o innej treści to zwykle ucięta trasa, więc zgłaszamy go zamiast po cichu pominąć
def check_same_content(session: Session, trip: Trip, data: TripIngest) -> None:
    same_end = session.scalar(
        select(Trip.id).where(Trip.id == trip.id, Trip.end_time == data.end_time)
    )
    samples = session.execute(
        select(
            TelemetrySample.t,
            TelemetrySample.rpm,
            TelemetrySample.speed,
            TelemetrySample.coolant_temp,
            TelemetrySample.load,
        )
        .where(TelemetrySample.trip_id == trip.id)
        .order_by(TelemetrySample.t)
    ).all()
    incoming = [(s.t, s.rpm, s.speed, s.coolant_temp, s.load) for s in data.telemetry]
    codes = set(session.scalars(select(TripDtc.dtc_code).where(TripDtc.trip_id == trip.id)))
    if not same_end or samples != incoming or trip.vin != data.vin or codes != set(data.dtc_codes):
        raise HTTPException(
            409, f"Trip {trip.id} has the same device_id and start_time, but different content."
        )


# trasy z bazy zamienia na odpowiedzi API; kody DTC pobiera dla wszystkich jednym zapytaniem
def to_responses(session: Session, trips: list[Trip]) -> list[TripResponse]:
    items = {trip.id: TripResponse.model_validate(trip) for trip in trips}
    codes = select(TripDtc).where(TripDtc.trip_id.in_(items)).order_by(TripDtc.dtc_code)
    for row in session.scalars(codes):
        items[row.trip_id].dtc_codes.append(row.dtc_code)
    return list(items.values())


def to_result(session: Session, trip: Trip, duplicate: bool) -> TripIngestResult:
    return TripIngestResult(trip=to_responses(session, [trip])[0], duplicate=duplicate)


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


def save_trip(session: Session, device: Device, data: TripIngest, source: TripSource) -> Trip:
    trip = Trip(
        device_id=device.device_id,
        vehicle_id=device.vehicle_id,
        vin=data.vin,
        start_time=data.start_time,
        end_time=data.end_time,
        source=source,
    )
    session.add(trip)
    session.flush()  # wykonuje INSERT w bazie żeby dostać trip.id, ale nie zatwierdza transakcji
    session.add_all(
        TelemetrySample(trip_id=trip.id, **sample.model_dump()) for sample in data.telemetry
    )
    session.add_all(TripDtc(trip_id=trip.id, dtc_code=code) for code in data.dtc_codes)
    return trip


@router.get("")
def list_trips(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    vehicle_id: Annotated[int | None, Query(ge=1, le=MAX_SAFE_INTEGER)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> TripList:
    query = select(Trip)
    if current_user.role == "driver":
        own_vehicles = select(Vehicle.id).where(Vehicle.owner_id == current_user.id)
        query = query.where(Trip.vehicle_id.in_(own_vehicles))
    if vehicle_id is not None:
        query = query.where(Trip.vehicle_id == vehicle_id)

    total = session.scalar(select(func.count()).select_from(query.subquery()))
    page = query.order_by(Trip.start_time.desc(), Trip.id.desc()).limit(limit).offset(offset)
    items = to_responses(session, list(session.scalars(page)))
    return TripList(total=total, limit=limit, offset=offset, items=items)


def find_visible_trip(session: Session, trip_id: int, current_user: CurrentUser) -> Trip:
    trip = session.get(Trip, trip_id)
    if trip is not None and current_user.role == "driver":
        vehicle = session.get(Vehicle, trip.vehicle_id) if trip.vehicle_id else None
        # cudza trasa wygląda dla kierowcy tak samo jak nieistniejąca
        if vehicle is None or vehicle.owner_id != current_user.id:
            trip = None
    if trip is None:
        raise HTTPException(404, f"Trip {trip_id} does not exist.")
    return trip


@router.get("/{trip_id}")
def get_trip(
    trip_id: TripId,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> TripResponse:
    trip = find_visible_trip(session, trip_id, current_user)
    return to_responses(session, [trip])[0]


@router.get("/{trip_id}/telemetry")
def get_trip_telemetry(
    trip_id: TripId,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
    downsample: Annotated[int | None, Query(ge=1)] = None,
    max_points: Annotated[int | None, Query(ge=1)] = None,
) -> TelemetryResponse:
    if downsample is not None and max_points is not None:
        raise RequestValidationError(
            [
                {
                    "loc": ("query", "max_points"),
                    "type": "conflicting_parameters",
                    "msg": "Use either downsample or max_points, not both.",
                }
            ]
        )
    find_visible_trip(session, trip_id, current_user)

    query = select(TelemetrySample).where(TelemetrySample.trip_id == trip_id)
    total = session.scalar(select(func.count()).select_from(query.subquery()))
    step = downsample or 1
    if max_points is not None:
        step = -(-total // max_points)  # total / max_points zaokrąglone w górę
    # krok trzymamy od 1 do total; bierzemy próbki, których t dzieli się przez krok
    step = max(1, min(step, total))
    samples = session.scalars(
        query.where(TelemetrySample.t % step == 0).order_by(TelemetrySample.t)
    )
    return TelemetryResponse.model_validate(
        {"trip_id": trip_id, "total": total, "items": list(samples)}, from_attributes=True
    )


# uproszczenie: raportów jeszcze nie ma, więc zawsze wyjdzie  404
@router.get("/{trip_id}/health")
def get_trip_health(
    trip_id: TripId,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> None:
    find_visible_trip(session, trip_id, current_user)
    raise HTTPException(404, f"Trip {trip_id} has no health report yet.")


def update_last_seen(device: Device, source: TripSource) -> None:
    if source == "device":  # przy imporcie plik wgrywa człowiek, urządzenie się nie łączy
        device.last_seen_at = datetime.now(UTC)


# wspólne dla urządzenia i importu: nowa trasa daje 201, już zapisana 200, a inna treść 409
def store_trip(
    session: Session, device: Device, data: TripIngest, source: TripSource, response: Response
) -> TripIngestResult:
    check_device_id(device, data)
    check_duration(data)
    trip = find_trip(session, data.device_id, data.start_time)
    if trip is None:
        check_vehicle(session, device, data)
        check_dtc_codes(session, data.dtc_codes)
        try:
            trip = save_trip(session, device, data, source)
            update_last_seen(device, source)
            session.commit()
            return to_result(session, trip, duplicate=False)
        except IntegrityError:
            # baza odrzuciła duplikat, który pojawił się po find_trip
            session.rollback()
            trip = find_trip(session, data.device_id, data.start_time)
            if trip is None:
                raise
    check_same_content(session, trip, data)
    response.status_code = 200
    update_last_seen(device, source)
    session.commit()
    return to_result(session, trip, duplicate=True)


@router.post("", status_code=201)
def ingest_trip(
    data: TripIngest,
    device: Annotated[Device, Depends(get_device_by_token)],
    session: Annotated[Session, Depends(get_session)],
    response: Response,
) -> TripIngestResult:
    return store_trip(session, device, data, "device", response)


@router.post("/import", status_code=201, dependencies=[Depends(require_role("mechanic", "admin"))])
def import_trip(
    body: Annotated[bytes, Depends(read_body)],
    session: Annotated[Session, Depends(get_session)],
    response: Response,
    content_type: Annotated[str, Header()] = "",
) -> TripIngestResult:
    data, source = parse_trip(body, content_type)
    device = session.scalar(select(Device).where(Device.device_id == data.device_id))
    if device is None:
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "device_id"),
                    "type": "unknown_device",
                    "msg": f"Device {data.device_id} is not registered.",
                }
            ]
        )
    return store_trip(session, device, data, source, response)
