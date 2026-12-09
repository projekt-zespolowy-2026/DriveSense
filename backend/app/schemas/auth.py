from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: Annotated[EmailStr, AfterValidator(str.lower)]
    password: str = Field(max_length=128)


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Access token lifetime in seconds")
