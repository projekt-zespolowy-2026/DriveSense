from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.limits import MAX_SAFE_INTEGER

VehicleStatus = Literal["active", "inactive"]
Year = Annotated[int, Field(ge=0, le=9999)]
OwnerId = Annotated[int, Field(ge=1, le=MAX_SAFE_INTEGER)]
# Postgres nie zapisze znaku NUL w tekście, więc odrzucamy go już tutaj
NO_NUL = r"^[^\x00]*$"
Text = Annotated[str, Field(pattern=NO_NUL)]


class VehicleCreate(BaseModel):
    vin: str = Field(pattern=r"^[A-HJ-NPR-Z0-9]{17}$")
    make: Text
    model: Text
    year: Year
    owner_id: OwnerId | None = None


class VehicleUpdate(BaseModel):
    make: Text = None
    model: Text = None
    year: Year = None
    owner_id: OwnerId | None = None
    status: VehicleStatus = None

    @model_validator(mode="after")
    def require_any_field(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to change.")
        return self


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
