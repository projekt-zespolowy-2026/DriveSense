# pytest backend/tests/test_security.py -v

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.core.security import create_access_token, create_refresh_token, decode_token

SECRET = settings.jwt_secret.get_secret_value()


def make_payload(**changes):
    now = datetime.now(UTC)
    payload = {"sub": "7", "type": "access", "iat": now, "exp": now + timedelta(minutes=15)}
    return payload | changes


def test_access_token_has_role_and_lives_15_minutes():
    payload = decode_token(create_access_token(7, "driver"), "access")

    assert set(payload) == {"sub", "role", "type", "iat", "exp"}
    assert (payload["sub"], payload["role"], payload["type"]) == ("7", "driver", "access")
    assert payload["exp"] - payload["iat"] == 15 * 60


def test_refresh_token_has_no_role_and_lives_7_days():
    payload = decode_token(create_refresh_token(7), "refresh")

    assert set(payload) == {"sub", "type", "iat", "exp"}
    assert (payload["sub"], payload["type"]) == ("7", "refresh")
    assert payload["exp"] - payload["iat"] == 7 * 24 * 60 * 60


def test_wrong_token_type_is_rejected():
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(create_refresh_token(7), "access")
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(create_access_token(7, "driver"), "refresh")


def test_expired_token_is_rejected():
    expired = make_payload(exp=datetime.now(UTC) - timedelta(seconds=1))

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_token(jwt.encode(expired, SECRET, algorithm="HS256"), "access")


@pytest.mark.parametrize(
    "token",
    [
        "not-a-jwt",
        jwt.encode(make_payload(), "another-secret-0123456789-0123456789", algorithm="HS256"),
        jwt.encode(make_payload(), None, algorithm="none"),
    ],
    ids=["garbage", "wrong secret", "unsigned"],
)
def test_forged_token_is_rejected(token):
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token, "access")


@pytest.mark.parametrize("claim", ["sub", "type", "iat", "exp"])
def test_token_without_required_claim_is_rejected(claim):
    payload = make_payload()
    del payload[claim]

    with pytest.raises(jwt.MissingRequiredClaimError):
        decode_token(jwt.encode(payload, SECRET, algorithm="HS256"), "access")


def test_short_secret_is_rejected_and_not_printed():
    short_secret = "x" * 31

    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, jwt_secret=short_secret)

    assert short_secret not in str(error.value)


def test_secret_is_required(monkeypatch):
    monkeypatch.delenv("JWT_SECRET")

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_cookie_is_secure_by_default(monkeypatch):
    monkeypatch.delenv("COOKIE_SECURE", raising=False)

    assert Settings(_env_file=None).cookie_secure is True
