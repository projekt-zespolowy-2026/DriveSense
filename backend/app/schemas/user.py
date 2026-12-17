from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, model_validator

Role = Literal["driver", "mechanic", "admin"]
UserStatus = Literal["active", "disabled"]
Email = Annotated[EmailStr, AfterValidator(str.lower)]


class UserCreate(BaseModel):
    email: Email
    password: str = Field(min_length=12, max_length=128)
    role: Role


class UserUpdate(BaseModel):
    role: Role = None
    status: UserStatus = None

    @model_validator(mode="after")
    def require_any_field(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to change.")
        return self


class UserResponse(BaseModel):
    # from_attributes: model można zbudować wprost z obiektu User z bazy
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: Role
    status: UserStatus
    created_at: datetime


class UserList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[UserResponse]
