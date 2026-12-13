from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.trip_ingest import TelemetrySample

TripSource = Literal["device", "import_json", "import_csv"]


class TripResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    device_id: str
    vehicle_id: int | None
    vin: str | None
    start_time: datetime
    end_time: datetime
    source: TripSource
    dtc_codes: list[str] = []
    created_at: datetime


class TripList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[TripResponse]


class TelemetryResponse(BaseModel):
    trip_id: int
    total: int
    items: list[TelemetrySample]


class TripIngestResult(BaseModel):
    trip: TripResponse
    duplicate: bool
