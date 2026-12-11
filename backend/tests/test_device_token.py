from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.deps import get_device_by_token
from app.core.security import create_access_token, hash_device_token
from app.db.session import get_session
from app.models import Device

probe = FastAPI()


@probe.get("/probe")
def read_device(device: Annotated[Device, Depends(get_device_by_token)]) -> str:
    return device.device_id


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE,"
            " vehicle_id INTEGER, token_hash BLOB UNIQUE, status TEXT DEFAULT 'active',"
            " last_seen_at TIMESTAMP)"
        )
    with Session(engine) as session:
        session.add(Device(device_id="ESP32", token_hash=hash_device_token("good")))
        session.add(
            Device(device_id="OLD", token_hash=hash_device_token("revoked"), status="revoked")
        )
        session.commit()
        probe.dependency_overrides[get_session] = lambda: session
        yield TestClient(probe)
    probe.dependency_overrides.clear()
    engine.dispose()


def test_valid_token_returns_its_device(client):
    response = client.get("/probe", headers={"X-Device-Token": "good"})

    assert response.status_code == 200
    assert response.json() == "ESP32"


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"X-Device-Token": ""},
        {"X-Device-Token": "wrong"},
        {"Authorization": f"Bearer {create_access_token(1, 'admin')}"},
        {"X-Device-Token": create_access_token(1, "admin")},
    ],
    ids=["no header", "empty", "unknown", "user bearer", "user token as device token"],
)
def test_missing_or_wrong_token_gives_401(client, headers):
    response = client.get("/probe", headers=headers)

    assert response.status_code == 401
    assert "WWW-Authenticate" not in response.headers


def test_revoked_device_gives_403(client):
    assert client.get("/probe", headers={"X-Device-Token": "revoked"}).status_code == 403
