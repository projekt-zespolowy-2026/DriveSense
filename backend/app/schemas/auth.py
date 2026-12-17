from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.user import Email


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(max_length=128)


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="Access token lifetime in seconds")
