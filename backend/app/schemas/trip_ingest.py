import re
from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator

VIN_PATTERN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
DTC_PATTERN = re.compile(r"^P[0-9]{4}$")


def _parse_utc_datetime(value: str) -> datetime:
    normalized = value.replace("Z", "+00:00")
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        msg = "timestamp must include UTC offset or Z suffix"
        raise ValueError(msg)
    return parsed


class TelemetrySample(BaseModel):
    t: int = Field(ge=0, description="Seconds elapsed since trip start_time")
    rpm: int = Field(ge=0)
    speed: int = Field(ge=0, description="km/h")
    coolant_temp: int = Field(description="Degrees Celsius")
    load: int = Field(ge=0, le=100, description="Engine load percent")


class TripIngest(BaseModel):
    device_id: str = Field(min_length=1)
    vin: str
    start_time: str
    end_time: str
    dtc_codes: list[str]
    telemetry: list[TelemetrySample] = Field(min_length=1)

    @field_validator("vin")
    @classmethod
    def validate_vin(cls, value: str) -> str:
        if not VIN_PATTERN.fullmatch(value):
            msg = "vin must be 17 characters (ISO 3779, excluding I, O, Q)"
            raise ValueError(msg)
        return value

    @field_validator("dtc_codes")
    @classmethod
    def validate_dtc_codes(cls, codes: list[str]) -> list[str]:
        for code in codes:
            if not DTC_PATTERN.fullmatch(code):
                msg = f"invalid DTC code: {code!r}, expected pattern P####"
                raise ValueError(msg)
        return codes

    @model_validator(mode="after")
    def validate_times_and_telemetry(self) -> "TripIngest":
        start = _parse_utc_datetime(self.start_time)
        end = _parse_utc_datetime(self.end_time)
        if end < start:
            msg = "end_time must be greater than or equal to start_time"
            raise ValueError(msg)

        for index, sample in enumerate(self.telemetry):
            if sample.t != index:
                msg = (
                    f"telemetry[{index}].t must be {index}, got {sample.t} "
                    "(t must be continuous from 0)"
                )
                raise ValueError(msg)

        return self
