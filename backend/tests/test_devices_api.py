import hashlib

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.models import Device, Vehicle

URL = "/api/v1/devices"


@pytest.fixture
def session(token_only):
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
        session.add(Vehicle(id=1, vin="WVGZZZ1TZ6W000001", make="VW", model="Golf", year=2010))
        session.commit()
        yield session
    engine.dispose()


def auth(role="admin"):
    return {"Authorization": f"Bearer {create_access_token(1, role)}"}


def create(client, **body):
    return client.post(URL, headers=auth(), json={"device_id": "ESP32"} | body)


def test_creates_device_and_stores_only_token_hash(client, session):
    response = create(client, vehicle_id=1)

    assert response.status_code == 201
    body = response.json()
    token = body.pop("token")
    assert len(token) == 43
    assert body == {
        "id": 1,
        "device_id": "ESP32",
        "vehicle_id": 1,
        "status": "active",
        "last_seen_at": None,
    }
    stored = session.scalar(select(Device.token_hash))
    assert stored == hashlib.sha256(token.encode()).digest()


def test_rotation_replaces_token_and_keeps_status(client, session):
    old_token = create(client).json()["token"]
    client.patch(f"{URL}/1", headers=auth(), json={"status": "revoked"})

    response = client.post(f"{URL}/1/token", headers=auth())

    assert response.status_code == 200
    new_token = response.json()["token"]
    assert new_token != old_token
    assert response.json()["status"] == "revoked"
    stored = session.scalar(select(Device.token_hash))
    assert stored == hashlib.sha256(new_token.encode()).digest()


def test_rotation_for_missing_device_gives_404(client):
    assert client.post(f"{URL}/999/token", headers=auth()).status_code == 404


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_rotate_token(client, role):
    assert client.post(f"{URL}/1/token", headers=auth(role)).status_code == 403


def test_list_paginates_and_never_shows_token(client):
    create(client, device_id="A")
    create(client, device_id="B")

    body = client.get(URL, headers=auth(), params={"limit": 1, "offset": 1}).json()

    assert (body["total"], body["limit"], body["offset"]) == (2, 1, 1)
    assert [item["device_id"] for item in body["items"]] == ["B"]
    assert not {"token", "token_hash"} & body["items"][0].keys()


def test_list_is_sorted_by_id(client, session):
    session.connection().exec_driver_sql("PRAGMA reverse_unordered_selects = ON")
    create(client, device_id="A")
    create(client, device_id="B")

    items = client.get(URL, headers=auth()).json()["items"]

    assert [item["device_id"] for item in items] == ["A", "B"]


@pytest.mark.parametrize("params", [{"limit": 201}, {"offset": -1}, {"offset": 2**63}])
def test_list_rejects_bad_params(client, params):
    assert client.get(URL, headers=auth(), params=params).status_code == 422


def test_spaces_around_device_id_are_removed(client):
    assert create(client, device_id=" ESP32 ").json()["device_id"] == "ESP32"
    assert create(client).status_code == 409


def test_duplicate_device_id_gives_409(client):
    create(client)

    assert create(client).status_code == 409


@pytest.mark.parametrize(
    "body",
    [
        {"device_id": ""},
        {"device_id": "   "},
        {"device_id": "x" * 65},
        {"device_id": "a\x00"},
        {"vehicle_id": 999},
    ],
    ids=["empty id", "blank id", "id too long", "nul in id", "unknown vehicle"],
)
def test_invalid_body_gives_422(client, body):
    response = create(client, **body)

    assert response.status_code == 422
    assert [error["field"] for error in response.json()["errors"]] == list(body)


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_has_access(client, role):
    assert client.get(URL, headers=auth(role)).status_code == 403
    assert client.post(URL, headers=auth(role), json={"device_id": "X"}).status_code == 403


def test_requires_token(client):
    assert client.get(URL).status_code == 401


def test_gets_one_device_without_token(client):
    create(client, vehicle_id=1)

    response = client.get(f"{URL}/1", headers=auth())

    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "device_id": "ESP32",
        "vehicle_id": 1,
        "status": "active",
        "last_seen_at": None,
    }


def test_update_changes_only_sent_fields(client):
    create(client, vehicle_id=1)

    revoked = client.patch(f"{URL}/1", headers=auth(), json={"status": "revoked"}).json()
    unassigned = client.patch(f"{URL}/1", headers=auth(), json={"vehicle_id": None}).json()

    assert (revoked["status"], revoked["vehicle_id"]) == ("revoked", 1)
    assert (unassigned["status"], unassigned["vehicle_id"]) == ("revoked", None)
    assert client.get(f"{URL}/1", headers=auth()).json() == unassigned


@pytest.mark.parametrize(
    "body",
    [{}, {"status": None}, {"status": "deleted"}, {"vehicle_id": 999}],
    ids=["empty", "null status", "unknown status", "unknown vehicle"],
)
def test_invalid_update_gives_422(client, body):
    create(client)

    assert client.patch(f"{URL}/1", headers=auth(), json=body).status_code == 422


def test_missing_device_gives_404(client):
    assert client.get(f"{URL}/999", headers=auth()).status_code == 404
    assert client.patch(f"{URL}/999", headers=auth(), json={"status": "active"}).status_code == 404


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_read_or_update_one_device(client, role):
    assert client.get(f"{URL}/1", headers=auth(role)).status_code == 403
    response = client.patch(f"{URL}/1", headers=auth(role), json={"status": "revoked"})
    assert response.status_code == 403
