# pytest backend/tests/test_trips_api.py -v

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token, hash_device_token
from app.db.session import get_session
from app.main import app
from app.models import Device, Vehicle

URL = "/api/v1/trips"
VIN = "WVGZZZ1TZ6W000001"


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE vehicles (id INTEGER PRIMARY KEY, vin TEXT, make TEXT, model TEXT,"
            " year INTEGER, owner_id INTEGER, status TEXT DEFAULT 'active')"
        )
        connection.exec_driver_sql(
            "CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE,"
            " vehicle_id INTEGER, token_hash BLOB UNIQUE, status TEXT DEFAULT 'active',"
            " last_seen_at TIMESTAMP)"
        )
    with Session(engine) as session:
        session.add(Vehicle(id=1, vin=VIN, make="VW", model="Golf", year=2010))
        session.add(Device(device_id="ESP32", vehicle_id=1, token_hash=hash_device_token("good")))
        session.add(Device(device_id="FREE", token_hash=hash_device_token("free")))
        session.add(
            Device(
                device_id="OLD", vehicle_id=1, token_hash=hash_device_token("old"), status="revoked"
            )
        )
        session.commit()
        app.dependency_overrides[get_session] = lambda: session
        yield TestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()


def send(client, headers=None, **changes):
    body = {
        "device_id": "ESP32",
        "vin": VIN,
        "start_time": "2026-11-01T11:00:00Z",
        "end_time": "2026-11-01T11:00:01Z",
        "dtc_codes": [],
        "telemetry": [{"t": 0, "rpm": 0, "speed": 0, "coolant_temp": 42, "load": 0}],
    } | changes
    if headers is None:
        headers = {"X-Device-Token": "good"}
    return client.post(URL, headers=headers, json=body)


# 501 oznacza, że kontrole tożsamości przeszły; w PZ-176 zmieni się na 201
@pytest.mark.parametrize("vin", [VIN, None], ids=["matching vin", "no vin"])
def test_matching_device_passes_identity_checks(client, vin):
    assert send(client, vin=vin).status_code == 501


@pytest.mark.parametrize(
    ("token", "changes"),
    [
        ("good", {"device_id": "FREE"}),
        ("good", {"vin": "WVGZZZ1TZ6W999999"}),
        ("free", {"device_id": "FREE", "vin": None}),
        ("old", {"device_id": "OLD"}),
    ],
    ids=["other device_id", "other vin", "no vehicle", "revoked"],
)
def test_identity_mismatch_gives_403(client, token, changes):
    response = send(client, {"X-Device-Token": token}, **changes)

    assert response.status_code == 403
    assert response.headers["content-type"] == "application/problem+json"


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": f"Bearer {create_access_token(1, 'admin')}"}],
    ids=["no token", "user bearer"],
)
def test_without_device_token_gives_401(client, headers):
    assert send(client, headers).status_code == 401


def test_invalid_payload_gives_422(client):
    assert send(client, telemetry=[]).status_code == 422
