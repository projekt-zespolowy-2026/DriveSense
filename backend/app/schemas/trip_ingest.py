import re
from datetime import datetime, timedelta
from typing import Annotated, Any

from pydantic import (
    AwareDatetime,
    BaseModel,
    Field,
    StringConstraints,
    ValidationInfo,
    field_validator,
)

from app.schemas.vehicle import NO_NUL

VIN_PATTERN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
DTC_PATTERN = re.compile(r"^P[0-9]{4}$")
DATE_START = re.compile(r"\d{4}-\d{2}-\d{2}")


class TelemetrySample(BaseModel):
    t: int = Field(ge=0, description="Seconds elapsed since trip start_time")
    rpm: int = Field(ge=0)
    speed: int = Field(ge=0, description="km/h")
    coolant_temp: int = Field(description="Degrees Celsius")
    load: int = Field(ge=0, le=100, description="Engine load percent")


class TripIngest(BaseModel):
    device_id: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=64, pattern=NO_NUL),
    ]
    vin: Annotated[str, StringConstraints(pattern=VIN_PATTERN)] | None = None
    start_time: AwareDatetime
    end_time: AwareDatetime
    dtc_codes: Annotated[
        list[Annotated[str, StringConstraints(pattern=DTC_PATTERN, max_length=5)]],
        Field(max_length=64),
    ]
    telemetry: Annotated[
        list[TelemetrySample],
        Field(min_length=1, max_length=7200),
    ]

    @field_validator("dtc_codes")
    @classmethod
    def validate_unique_dtc_codes(cls, codes: list[str]) -> list[str]:
        if len(set(codes)) != len(codes):
            msg = "dtc_codes must not contain duplicates"
            raise ValueError(msg)
        return codes

    @field_validator("start_time", "end_time", mode="before")
    @classmethod
    def reject_number_as_date(cls, value: Any) -> Any:
        if not isinstance(value, datetime) and not DATE_START.match(str(value)):
            msg = "timestamp must be an ISO 8601 date, e.g. 2026-11-01T11:00:00Z"
            raise ValueError(msg)
        return value

    @field_validator("start_time", "end_time")
    @classmethod
    def validate_utc(cls, value: datetime) -> datetime:
        if value.utcoffset() != timedelta(0):
            msg = "timestamp must be in UTC (Z or +00:00)"
            raise ValueError(msg)
        return value

    @field_validator("end_time")
    @classmethod
    def validate_end_time(cls, value: datetime, info: ValidationInfo) -> datetime:
        start = info.data.get("start_time")
        if start is not None and value < start:
            msg = "end_time must be greater than or equal to start_time"
            raise ValueError(msg)
        return value

    @field_validator("telemetry")
    @classmethod
    def validate_telemetry_continuity(cls, samples: list[TelemetrySample]) -> list[TelemetrySample]:
        for index, sample in enumerate(samples):
            if sample.t != index:
                msg = (
                    f"telemetry[{index}].t must be {index}, got {sample.t} "
                    "(t must be continuous from 0)"
                )
                raise ValueError(msg)
        return samples
