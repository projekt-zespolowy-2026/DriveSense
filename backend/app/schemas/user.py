import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, model_validator

Role = Literal["driver", "mechanic", "admin"]
UserStatus = Literal["active", "disabled"]
EMAIL_PATTERN = re.compile(
    r"^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@"
    r"(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$"
)


def validate_email(value: object) -> str:
    if not isinstance(value, str) or not EMAIL_PATTERN.fullmatch(value.strip()):
        raise ValueError("Invalid email address.")
    return value.strip().lower()


Email = Annotated[EmailStr, BeforeValidator(validate_email)]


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
