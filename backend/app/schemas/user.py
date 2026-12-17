from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field

Role = Literal["driver", "mechanic", "admin"]
Email = Annotated[EmailStr, AfterValidator(str.lower)]


class UserCreate(BaseModel):
    email: Email
    password: str = Field(min_length=12, max_length=128)
    role: Role


class UserResponse(BaseModel):
    # from_attributes: model można zbudować wprost z obiektu User z bazy
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: Role
    status: Literal["active", "disabled"]
    created_at: datetime


class UserList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[UserResponse]
