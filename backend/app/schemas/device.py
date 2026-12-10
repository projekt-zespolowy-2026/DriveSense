from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.vehicle import NO_NUL

DeviceStatus = Literal["active", "revoked"]
VehicleId = Annotated[int, Field(ge=1, le=1234567)]


class DeviceCreate(BaseModel):
    device_id: str = Field(min_length=1, max_length=64, pattern=NO_NUL)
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
