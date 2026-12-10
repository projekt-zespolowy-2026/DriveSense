from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DeviceStatus = Literal["active", "revoked"]


class DeviceCreate(BaseModel):
    device_id: str = Field(min_length=1, max_length=64)
    vehicle_id: int | None = Field(default=None, ge=1, le=1234567)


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
