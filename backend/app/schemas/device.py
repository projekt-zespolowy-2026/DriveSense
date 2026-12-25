from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.limits import MAX_SAFE_INTEGER
from app.schemas.vehicle import NO_NUL

DeviceStatus = Literal["active", "revoked"]
DeviceId = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64, pattern=NO_NUL)
]
VehicleId = Annotated[int, Field(ge=1, le=MAX_SAFE_INTEGER)]


class DeviceCreate(BaseModel):
    device_id: DeviceId
    vehicle_id: VehicleId | None = None


class DeviceUpdate(BaseModel):
    vehicle_id: VehicleId | None = None
    status: DeviceStatus = None

    @model_validator(mode="after")
    def require_any_field(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to change.")
        return self


class DeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    device_id: str
    vehicle_id: int | None
    status: DeviceStatus
    last_seen_at: datetime | None


class DeviceWithToken(DeviceResponse):
    token: str


class DeviceList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[DeviceResponse]
