from typing import Literal

from pydantic import BaseModel, ConfigDict

DtcSeverity = Literal["critical", "moderate", "info"]


class DtcCodeResponse(BaseModel):
    # model budowany wprost z obiektu DtcCatalog z bazy (czyta entry.code a nie entry["code"])
    model_config = ConfigDict(from_attributes=True)

    code: str
    description_pl: str
    severity: DtcSeverity
    driver_advice: str
    mechanic_advice: str | None = None


class DtcCodeList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[DtcCodeResponse]
