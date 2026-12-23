import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.models import User, Vehicle

URL = "/api/v1/vehicles"
NEW_VEHICLE = {"vin": "WVGZZZ1TZ6W121203", "make": "Volkswagen", "model": "Touran", "year": 2006}


@pytest.fixture
def session(token_only):
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT, role TEXT,"
            " status TEXT DEFAULT 'active', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE vehicles (id INTEGER PRIMARY KEY, vin TEXT UNIQUE, make TEXT, model TEXT,"
            " year INTEGER, owner_id INTEGER, status TEXT DEFAULT 'active')"
        )
    with Session(engine) as session:
        session.add_all(
            User(id=i, email=f"u{i}@example.com", password_hash="x", role="driver") for i in (1, 2)
        )
        session.add_all(
            Vehicle(
                id=i, vin=f"WVGZZZ1TZ6W00000{i}", make="VW", model="Golf", year=2010, owner_id=owner
            )
            for i, owner in ((1, 1), (2, 2), (3, None))
        )
        session.commit()
        yield session
    engine.dispose()


def auth(role, user_id=1):
    return {"Authorization": f"Bearer {create_access_token(user_id, role)}"}


def test_driver_sees_only_own_vehicles(client):
    body = client.get(URL, headers=auth("driver")).json()

    assert [item["id"] for item in body["items"]] == [1]
    assert body["total"] == 1


@pytest.mark.parametrize("role", ["mechanic", "admin"])
def test_mechanic_and_admin_see_all_vehicles(client, role):
    body = client.get(URL, headers=auth(role)).json()

    assert [item["id"] for item in body["items"]] == [1, 2, 3]
    assert body["total"] == 3


def test_paginates_with_limit_and_offset(client):
    body = client.get(URL, headers=auth("admin"), params={"limit": 1, "offset": 1}).json()

    assert [item["id"] for item in body["items"]] == [2]
    assert (body["total"], body["limit"], body["offset"]) == (3, 1, 1)


def test_list_is_sorted_by_id(client, session):
    session.connection().exec_driver_sql("PRAGMA reverse_unordered_selects = ON")

    items = client.get(URL, headers=auth("admin")).json()["items"]

    assert [item["id"] for item in items] == [1, 2, 3]


@pytest.mark.parametrize("params", [{"limit": 201}, {"offset": -1}, {"offset": 2**63}])
def test_list_rejects_bad_params(client, params):
    assert client.get(URL, headers=auth("admin"), params=params).status_code == 422


def test_requires_token(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, json=NEW_VEHICLE).status_code == 401


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_create(client, role):
    assert client.post(URL, headers=auth(role), json=NEW_VEHICLE).status_code == 403


@pytest.mark.parametrize(
    "change",
    [{"vin": "ZA_KROTKI"}, {"vin": "IVGZZZ1TZ6W121203"}, {"year": 10**30}, {"owner_id": 999}],
    ids=["short vin", "vin with I", "huge year", "unknown owner"],
)
def test_invalid_body_gives_422(client, change):
    response = client.post(URL, headers=auth("admin"), json=NEW_VEHICLE | change)

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    assert [error["field"] for error in response.json()["errors"]] == list(change)


def test_duplicate_vin_gives_409(client):
    response = client.post(
        URL, headers=auth("admin"), json=NEW_VEHICLE | {"vin": "WVGZZZ1TZ6W000001"}
    )

    assert response.status_code == 409
    assert response.json()["type"] == "urn:drivesense:problem:conflict"


def test_admin_creates_vehicle(client):
    response = client.post(URL, headers=auth("admin"), json=NEW_VEHICLE | {"owner_id": 2})

    assert response.status_code == 201
    assert response.json() == NEW_VEHICLE | {"id": 4, "owner_id": 2, "status": "active"}
    assert client.get(f"{URL}/4", headers=auth("admin")).json() == response.json()


@pytest.mark.parametrize("role, vehicle_id", [("driver", 1), ("mechanic", 2), ("admin", 3)])
def test_gets_vehicle_allowed_for_role(client, role, vehicle_id):
    response = client.get(f"{URL}/{vehicle_id}", headers=auth(role))

    assert response.status_code == 200
    assert response.json()["id"] == vehicle_id


@pytest.mark.parametrize("vehicle_id", [2, 3, 999])
def test_driver_gets_404_for_foreign_or_missing_vehicle(client, vehicle_id):
    response = client.get(f"{URL}/{vehicle_id}", headers=auth("driver"))

    assert response.status_code == 404
    assert response.json()["type"] == "urn:drivesense:problem:not-found"


def test_admin_updates_only_sent_fields(client):
    change = {"owner_id": 2, "status": "inactive", "vin": "WVGZZZ1TZ6W999999"}

    response = client.patch(f"{URL}/1", headers=auth("admin"), json=change)

    assert response.status_code == 200
    assert response.json() == {
        "id": 1,
        "vin": "WVGZZZ1TZ6W000001",
        "make": "VW",
        "model": "Golf",
        "year": 2010,
        "owner_id": 2,
        "status": "inactive",
    }
    assert client.get(f"{URL}/1", headers=auth("admin")).json() == response.json()


def test_admin_can_unassign_owner(client):
    response = client.patch(f"{URL}/1", headers=auth("admin"), json={"owner_id": None})

    assert response.json()["owner_id"] is None


@pytest.mark.parametrize(
    "body",
    [{}, {"vin": "WVGZZZ1TZ6W999999"}, {"make": None}, {"status": "deleted"}, {"owner_id": 999}],
    ids=["empty", "only vin", "null make", "unknown status", "unknown owner"],
)
def test_invalid_update_gives_422(client, body):
    assert client.patch(f"{URL}/1", headers=auth("admin"), json=body).status_code == 422


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_update(client, role):
    assert client.patch(f"{URL}/1", headers=auth(role), json={"make": "X"}).status_code == 403


def test_update_of_missing_vehicle_gives_404(client):
    assert client.patch(f"{URL}/999", headers=auth("admin"), json={"make": "X"}).status_code == 404


@pytest.mark.parametrize("field", ["make", "model"])
def test_nul_character_gives_422(client, field):
    body = {field: "a\x00"}

    assert client.post(URL, headers=auth("admin"), json=NEW_VEHICLE | body).status_code == 422
    assert client.patch(f"{URL}/1", headers=auth("admin"), json=body).status_code == 422
