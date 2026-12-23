# pytest backend/tests/test_deps.py -v

from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.api.deps import CurrentUser, get_current_user, get_token_user, require_role
from app.api.errors import register_error_handlers
from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token

app = FastAPI()
app.dependency_overrides[get_current_user] = get_token_user
register_error_handlers(app)


@app.get("/any")
def any_user(user: Annotated[CurrentUser, Depends(get_current_user)]):
    return {"id": user.id, "role": user.role}


@app.get("/staff")
def staff_only(user: Annotated[CurrentUser, Depends(require_role("mechanic", "admin"))]):
    return {"id": user.id}


client = TestClient(app)


def get(path, token):
    return client.get(path, headers={"Authorization": f"Bearer {token}"})


def signed_token(**changes):
    now = datetime.now(UTC)
    payload = {
        "sub": "7",
        "role": "admin",
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=15),
    } | changes
    payload = {key: value for key, value in payload.items() if value is not None}
    return jwt.encode(payload, settings.jwt_secret.get_secret_value(), algorithm="HS256")


@pytest.mark.parametrize("role", ["driver", "mechanic", "admin"])
def test_valid_token_gives_user_id_and_role(role):
    response = get("/any", create_access_token(7, role))

    assert response.status_code == 200
    assert response.json() == {"id": 7, "role": role}


@pytest.mark.parametrize("role", ["mechanic", "admin"])
def test_allowed_role_gets_in(role):
    assert get("/staff", create_access_token(7, role)).status_code == 200


def test_wrong_role_gets_403():
    response = get("/staff", create_access_token(7, "driver"))

    assert response.status_code == 403
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json() == {
        "type": "urn:drivesense:problem:forbidden",
        "title": "Forbidden",
        "status": 403,
        "detail": "Role driver cannot access this resource.",
        "instance": "/staff",
    }


@pytest.mark.parametrize(
    "authorization",
    [
        None,
        "Basic ZGF3aWQ6aGFzbG8=",
        "Bearer not-a-jwt",
        f"Bearer {create_refresh_token(7)}",
        f"Bearer {signed_token(exp=datetime.now(UTC) - timedelta(seconds=1))}",
        f"Bearer {signed_token(sub='abc')}",
        f"Bearer {signed_token(role=None)}",
        f"Bearer {signed_token(role='superuser')}",
    ],
    ids=[
        "no header",
        "other scheme",
        "garbage",
        "refresh token",
        "expired",
        "non-numeric sub",
        "no role",
        "unknown role",
    ],
)
@pytest.mark.parametrize("path", ["/any", "/staff"])
def test_bad_credentials_get_401(path, authorization):
    headers = {"Authorization": authorization} if authorization else {}

    response = client.get(path, headers=headers)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json()["type"] == "urn:drivesense:problem:unauthorized"
