from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

VehicleStatus = Literal["active", "inactive"]


class VehicleCreate(BaseModel):
    vin: str = Field(pattern=r"^[A-HJ-NPR-Z0-9]{17}$")
    make: str
    model: str
    year: int = Field(ge=0, le=9999)
    owner_id: int | None = Field(default=None, ge=1, le=1234567)


class VehicleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vin: str
    make: str
    model: str
    year: int
    owner_id: int | None
    status: VehicleStatus


class VehicleList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[VehicleResponse]
