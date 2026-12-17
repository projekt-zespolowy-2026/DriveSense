import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.models import User

URL = "/api/v1/users"
PASSWORD = "password-for-tests"
NEW_USER = {"email": "new@example.com", "password": PASSWORD, "role": "mechanic"}


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT,"
            " role TEXT, status TEXT DEFAULT 'active', created_at TIMESTAMP DEFAULT"
            " CURRENT_TIMESTAMP)"
        )
    with Session(engine) as session:
        session.add(User(id=1, email="admin@example.com", password_hash="x", role="admin"))
        session.commit()
        yield session
    engine.dispose()


def auth(role="admin"):
    return {"Authorization": f"Bearer {create_access_token(1, role)}"}


def test_admin_creates_user(client):
    response = client.post(URL, headers=auth(), json=NEW_USER)

    assert response.status_code == 201
    body = response.json()
    assert body.pop("created_at")
    assert body == {"id": 2, "email": "new@example.com", "role": "mechanic", "status": "active"}


def test_created_user_can_log_in(client):
    client.post(URL, headers=auth(), json=NEW_USER | {"email": "New.User@Example.com"})

    response = client.post(
        "/api/v1/auth/login", json={"email": "new.user@example.com", "password": PASSWORD}
    )

    assert response.status_code == 200


@pytest.mark.parametrize("email", ["admin@example.com", "ADMIN@example.com"])
def test_taken_email_gives_409(client, email):
    response = client.post(URL, headers=auth(), json=NEW_USER | {"email": email})

    assert response.status_code == 409
    assert response.json()["type"] == "urn:drivesense:problem:conflict"


@pytest.mark.parametrize(
    "change",
    [{"email": "not-an-email"}, {"password": "a" * 11}, {"password": "a" * 129}, {"role": "boss"}],
    ids=["bad email", "short password", "long password", "unknown role"],
)
def test_invalid_body_gives_422(client, change):
    response = client.post(URL, headers=auth(), json=NEW_USER | change)

    assert response.status_code == 422
    assert [error["field"] for error in response.json()["errors"]] == list(change)


@pytest.mark.parametrize("length", [12, 128])
def test_accepts_password_length_limits(client, length):
    body = NEW_USER | {"password": "a" * length}

    assert client.post(URL, headers=auth(), json=body).status_code == 201


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_create(client, role):
    assert client.post(URL, headers=auth(role), json=NEW_USER).status_code == 403


def test_create_requires_token(client):
    assert client.post(URL, json=NEW_USER).status_code == 401


@pytest.fixture
def three_users(session):
    session.add_all(
        User(id=i, email=f"u{i}@example.com", password_hash="x", role="driver") for i in (2, 3)
    )
    session.commit()


def test_admin_lists_users_sorted_by_id(client, session, three_users):
    session.connection().exec_driver_sql("PRAGMA reverse_unordered_selects = ON")

    body = client.get(URL, headers=auth()).json()

    assert [item["id"] for item in body["items"]] == [1, 2, 3]
    assert (body["total"], body["limit"], body["offset"]) == (3, 50, 0)
    assert set(body["items"][0]) == {"id", "email", "role", "status", "created_at"}


def test_paginates_with_limit_and_offset(client, three_users):
    body = client.get(URL, headers=auth(), params={"limit": 1, "offset": 1}).json()

    assert [item["id"] for item in body["items"]] == [2]
    assert (body["total"], body["limit"], body["offset"]) == (3, 1, 1)


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 201}, {"offset": -1}])
def test_list_rejects_bad_params(client, params):
    assert client.get(URL, headers=auth(), params=params).status_code == 422


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_list(client, role):
    assert client.get(URL, headers=auth(role)).status_code == 403


def test_list_requires_token(client):
    assert client.get(URL).status_code == 401
