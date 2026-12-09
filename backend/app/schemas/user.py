from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

Role = Literal["driver", "mechanic", "admin"]


class UserResponse(BaseModel):
    # from_attributes: model można zbudować wprost z obiektu User z bazy
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: Role
    status: Literal["active", "disabled"]
    created_at: datetime
