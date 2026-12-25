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
def test_only_admin_can_create(client, session, role):
    session.get(User, 1).role = role
    session.commit()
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


def test_list_shows_disabled_users_and_accepts_max_limit(client, session):
    user = User(id=2, email="a@example.com", password_hash="x", role="driver", status="disabled")
    session.add(user)
    session.commit()

    body = client.get(URL, headers=auth(), params={"limit": 200}).json()

    assert [item["id"] for item in body["items"]] == [1, 2]
    assert body["total"] == 2


@pytest.mark.parametrize(
    "params", [{"limit": 0}, {"limit": 201}, {"offset": -1}, {"offset": 2**63}]
)
def test_list_rejects_bad_params(client, params):
    assert client.get(URL, headers=auth(), params=params).status_code == 422


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_list(client, session, role):
    session.get(User, 1).role = role
    session.commit()
    assert client.get(URL, headers=auth(role)).status_code == 403


def test_list_requires_token(client):
    assert client.get(URL).status_code == 401


def test_admin_gets_user(client, three_users):
    body = client.get(f"{URL}/2", headers=auth()).json()

    assert body.pop("created_at")
    assert body == {"id": 2, "email": "u2@example.com", "role": "driver", "status": "active"}


@pytest.mark.parametrize("change", [{"role": "mechanic"}, {"status": "disabled"}])
def test_admin_updates_only_sent_fields(client, three_users, change):
    before = client.get(f"{URL}/2", headers=auth()).json()

    response = client.patch(f"{URL}/2", headers=auth(), json=change)

    assert response.status_code == 200
    assert response.json() == before | change
    assert client.get(f"{URL}/2", headers=auth()).json() == response.json()


def test_admin_updates_both_fields_of_another_admin(client, session, three_users):
    session.get(User, 2).role = "admin"
    session.commit()
    change = {"role": "driver", "status": "disabled"}

    response = client.patch(f"{URL}/2", headers=auth(), json=change)

    assert response.status_code == 200
    assert response.json().items() >= change.items()


@pytest.mark.parametrize("change", [{"role": "driver"}, {"status": "disabled"}])
def test_admin_cannot_change_own_role_or_status(client, session, change):
    session.add(User(id=2, email="second@example.com", role="admin", password_hash="x"))
    session.commit()
    before = client.get(f"{URL}/1", headers=auth()).json()

    response = client.patch(f"{URL}/1", headers=auth(), json=change)

    assert response.status_code == 422
    assert [error["field"] for error in response.json()["errors"]] == list(change)
    assert client.get(f"{URL}/1", headers=auth()).json() == before


def test_admin_can_resend_own_unchanged_values(client):
    body = {"role": "admin", "status": "active"}

    assert client.patch(f"{URL}/1", headers=auth(), json=body).status_code == 200


def test_demoted_admin_cannot_restore_own_role_with_old_token(client, session):
    session.get(User, 1).role = "driver"
    session.commit()

    response = client.patch(f"{URL}/1", headers=auth(), json={"role": "admin"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"email": "x@example.com"},
        {"role": None},
        {"status": None},
        {"role": "boss"},
        {"status": "deleted"},
    ],
    ids=["empty", "only email", "null role", "null status", "unknown role", "unknown status"],
)
def test_invalid_update_gives_422(client, three_users, body):
    assert client.patch(f"{URL}/2", headers=auth(), json=body).status_code == 422


@pytest.mark.parametrize("user_id", [0, 2**63])
def test_out_of_range_id_gives_422(client, user_id):
    url = f"{URL}/{user_id}"

    assert client.get(url, headers=auth()).status_code == 422
    assert client.patch(url, headers=auth(), json={"role": "admin"}).status_code == 422


def test_missing_user_gives_404(client):
    assert client.get(f"{URL}/999", headers=auth()).status_code == 404
    assert client.patch(f"{URL}/999", headers=auth(), json={"role": "admin"}).status_code == 404


@pytest.mark.parametrize("role", ["driver", "mechanic"])
def test_only_admin_can_get_and_update(client, session, role):
    session.get(User, 1).role = role
    session.commit()
    assert client.get(f"{URL}/1", headers=auth(role)).status_code == 403
    assert client.patch(f"{URL}/1", headers=auth(role), json={"role": "admin"}).status_code == 403


def test_get_and_update_require_token(client):
    assert client.get(f"{URL}/1").status_code == 401
    assert client.patch(f"{URL}/1", json={"role": "admin"}).status_code == 401


@pytest.mark.parametrize("change", [{"role": "driver"}, {"status": "disabled"}])
def test_last_admin_is_protected(client, change):
    assert client.patch(f"{URL}/1", headers=auth(), json=change).status_code == 409


def test_email_must_match_login_form(client):
    body = NEW_USER | {"email": "łukasz@example.com"}
    assert client.post(URL, headers=auth(), json=body).status_code == 422
