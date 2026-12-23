# pytest backend/tests/test_login.py -v

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from argon2 import PasswordHasher
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api import auth
from app.api.errors import _field_path
from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    password_hasher,
    verify_password,
)
from app.models import User

LOGIN_URL = "/api/v1/auth/login"
REFRESH_URL = "/api/v1/auth/refresh"
LOGOUT_URL = "/api/v1/auth/logout"
ME_URL = "/api/v1/users/me"
EMAIL = "dawid@example.com"
PASSWORD = "example-password"


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    User.__table__.create(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def add_user(session, **changes):
    fields = {"id": 7, "email": EMAIL, "role": "mechanic", "status": "active"} | changes
    fields.setdefault("password_hash", hash_password(PASSWORD))
    user = User(**fields)
    session.add(user)
    session.commit()
    return user


def log_in(client, email=EMAIL, password=PASSWORD):
    return client.post(LOGIN_URL, json={"email": email, "password": password})


def test_login_returns_access_token_and_refresh_cookie(client, session, monkeypatch):
    monkeypatch.setattr(settings, "cookie_secure", True)
    add_user(session)

    response = log_in(client)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"access_token", "token_type", "expires_in"}
    assert (body["token_type"], body["expires_in"]) == ("bearer", 900)
    access = decode_token(body["access_token"], "access")
    assert (access["sub"], access["role"]) == ("7", "mechanic")

    cookie, *attributes = response.headers["set-cookie"].split("; ")
    name, refresh_token = cookie.split("=", 1)
    assert name == "refresh_token"
    assert decode_token(refresh_token, "refresh")["sub"] == "7"
    assert {item.lower() for item in attributes} == {
        "httponly",
        "secure",
        "samesite=lax",
        "path=/",
        "max-age=604800",
    }


def test_cookie_is_not_secure_when_disabled_for_local_http(client, session, monkeypatch):
    monkeypatch.setattr(settings, "cookie_secure", False)
    add_user(session)

    assert "secure" not in log_in(client).headers["set-cookie"].lower()


def test_email_is_case_insensitive(client, session):
    add_user(session)

    assert log_in(client, email="DAWID@Example.com").status_code == 200


@pytest.mark.parametrize(
    ("status", "email", "password"),
    [
        ("active", EMAIL, "wrong-password"),
        ("active", "anonim@example.com", PASSWORD),
        ("disabled", EMAIL, PASSWORD),
    ],
    ids=["wrong password", "unknown email", "disabled account"],
)
def test_every_failed_login_looks_the_same(client, session, status, email, password):
    add_user(session, status=status)

    response = log_in(client, email, password)

    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"
    assert "set-cookie" not in response.headers
    assert response.json() == {
        "type": "urn:drivesense:problem:unauthorized",
        "title": "Unauthorized",
        "status": 401,
        "detail": "Invalid email or password.",
        "instance": LOGIN_URL,
    }


def test_unknown_email_takes_as_long_as_wrong_password(client, session, monkeypatch):
    checked = []
    monkeypatch.setattr(auth, "verify_password", lambda *args: checked.append(args))

    log_in(client, email="anonim@example.com")

    assert checked == [(PASSWORD, auth.DUMMY_PASSWORD_HASH)]


def test_longest_allowed_password_works(client, session):
    add_user(session, password_hash=hash_password("x" * 128))

    assert log_in(client, password="x" * 128).status_code == 200


@pytest.mark.parametrize(
    "broken_hash",
    ["", "$2b$12$abcdefghijklmnopqrstuv", "$argon2id$v=19$m=65536,t=3,p=1$abc"],
    ids=["empty", "bcrypt", "truncated"],
)
def test_broken_password_hash_gives_401(client, session, broken_hash):
    add_user(session, password_hash=broken_hash)

    assert log_in(client).status_code == 401


def test_old_hash_is_upgraded_on_login(client, session):
    weak_hash = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1).hash(PASSWORD)
    user = add_user(session, password_hash=weak_hash)

    assert log_in(client).status_code == 200

    session.rollback()
    assert not password_hasher.check_needs_rehash(user.password_hash)
    assert verify_password(PASSWORD, user.password_hash)


def test_password_hash_uses_parameters_from_adr():
    assert hash_password(PASSWORD).startswith("$argon2id$v=19$m=65536,t=3,p=1$")


def test_invalid_fields_give_422_without_echoing_password(client):
    too_long = "x" * 129

    response = log_in(client, email="not-an-email", password=too_long)

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    problem = response.json()
    assert problem["type"] == "urn:drivesense:problem:validation"
    assert [error["field"] for error in problem["errors"]] == ["email", "password"]
    assert too_long not in response.text


def test_broken_json_gives_400(client):
    response = client.post(
        LOGIN_URL, content='{"email":', headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 400
    assert response.json()["type"] == "urn:drivesense:problem:bad-request"


def test_unknown_path_uses_problem_format(client):
    response = client.get("/api/v1/nope")

    assert response.status_code == 404
    assert response.json()["type"] == "urn:drivesense:problem:not-found"


def test_nested_field_path_matches_contract():

    assert _field_path(("body", "telemetry", 1, "t")) == "telemetry[1].t"
    assert _field_path(("body",)) == "body"


def refresh_with(client, token):
    client.cookies.set("refresh_token", token)
    return client.post(REFRESH_URL)


def signed_refresh_token(sub="7", age=timedelta()):
    issued = datetime.now(UTC) - age
    payload = {"sub": sub, "type": "refresh", "iat": issued, "exp": issued + timedelta(days=7)}
    return jwt.encode(payload, settings.jwt_secret.get_secret_value(), algorithm="HS256")


def test_refresh_uses_cookie_from_login_and_does_not_extend_session(client, session, monkeypatch):
    monkeypatch.setattr(settings, "cookie_secure", False)
    add_user(session)
    log_in(client)

    response = client.post(REFRESH_URL)

    assert response.status_code == 200
    assert (response.json()["token_type"], response.json()["expires_in"]) == ("bearer", 900)
    assert decode_token(response.json()["access_token"], "access")["sub"] == "7"
    assert "set-cookie" not in response.headers


def test_refresh_takes_current_role_from_database(client, session):
    user = add_user(session, role="driver")
    token = create_refresh_token(user.id)
    user.role = "admin"
    session.commit()

    response = refresh_with(client, token)

    assert decode_token(response.json()["access_token"], "access")["role"] == "admin"


@pytest.mark.parametrize(
    ("status", "token"),
    [
        ("active", None),
        ("active", "not-a-jwt"),
        ("active", create_access_token(7, "mechanic")),
        ("active", signed_refresh_token(age=timedelta(days=8))),
        ("active", signed_refresh_token(sub="abc")),
        ("active", create_refresh_token(999)),
        ("disabled", create_refresh_token(7)),
    ],
    ids=[
        "no cookie",
        "garbage",
        "access token",
        "expired",
        "non-numeric sub",
        "deleted user",
        "disabled user",
    ],
)
def test_refresh_is_rejected(client, session, status, token):
    add_user(session, status=status)

    response = client.post(REFRESH_URL) if token is None else refresh_with(client, token)

    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["type"] == "urn:drivesense:problem:unauthorized"


def get_me(client, token):
    return client.get(ME_URL, headers={"Authorization": f"Bearer {token}"})


def test_me_returns_user_without_password_hash(client, session):
    add_user(session)
    token = log_in(client).json()["access_token"]

    response = get_me(client, token)

    assert response.status_code == 200
    body = response.json()
    assert body.pop("created_at")
    assert body == {"id": 7, "email": EMAIL, "role": "mechanic", "status": "active"}


@pytest.mark.parametrize(
    ("status", "user_id"),
    [("disabled", 7), ("active", 999)],
    ids=["disabled user", "deleted user"],
)
def test_me_rejects_token_of_inactive_or_missing_user(client, session, status, user_id):
    add_user(session, status=status)

    response = get_me(client, create_access_token(user_id, "mechanic"))

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_role_change_invalidates_old_access_token(client, session):
    add_user(session, role="driver")

    headers = {"Authorization": f"Bearer {create_access_token(7, 'admin')}"}

    assert client.post("/api/v1/vehicles", headers=headers, json={}).status_code == 401


def test_me_requires_token(client):
    assert client.get(ME_URL).status_code == 401


def test_logout_removes_refresh_cookie(client, session, monkeypatch):
    monkeypatch.setattr(settings, "cookie_secure", False)
    add_user(session)
    log_in(client)

    response = client.post(LOGOUT_URL)

    assert response.status_code == 204
    assert "refresh_token" not in client.cookies
    assert client.post(REFRESH_URL).status_code == 401


def test_logout_without_cookie_still_succeeds(client, monkeypatch):
    monkeypatch.setattr(settings, "cookie_secure", True)

    response = client.post(LOGOUT_URL)

    assert response.status_code == 204
    cookie, *attributes = response.headers["set-cookie"].split("; ")
    assert cookie == 'refresh_token=""'
    assert {"max-age=0", "httponly", "secure", "samesite=lax", "path=/"} <= {
        item.lower() for item in attributes
    }
