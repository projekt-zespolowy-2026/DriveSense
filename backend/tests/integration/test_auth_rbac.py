import pytest
from sqlalchemy import select

from app.db.seed import SeedSettings, seed
from app.models import Trip, User

API = "/api/v1"


@pytest.mark.parametrize("path", ["users/me", "users", "trips"])
def test_missing_access_token(client, path):
    response = client.get(f"{API}/{path}")

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_refresh_requires_cookie(client):
    assert client.post(f"{API}/auth/refresh").status_code == 401


def test_refresh_uses_current_role(client, session, make_user, login):
    user = make_user("driver")
    original = login(user)
    assert client.get(f"{API}/users", headers=original).status_code == 403

    user.role = "admin"
    session.commit()
    assert client.get(f"{API}/users", headers=original).status_code == 403

    response = client.post(f"{API}/auth/refresh")
    assert response.status_code == 200
    updated = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert client.get(f"{API}/users", headers=updated).status_code == 200
    profile = client.get(f"{API}/users/me", headers=updated)
    assert profile.status_code == 200
    assert profile.json()["id"] == user.id
    assert profile.json()["role"] == "admin"


def test_disabled_account_cannot_log_in_or_refresh(client, session, make_user, login):
    password = "valid-test-password"
    user = make_user(password=password)
    headers = login(user, password)
    user.status = "disabled"
    session.commit()

    assert client.get(f"{API}/users/me", headers=headers).status_code == 401
    assert client.post(f"{API}/auth/refresh").status_code == 401
    response = client.post(f"{API}/auth/login", json={"email": user.email, "password": password})
    assert response.status_code == 401
    assert "access_token" not in response.json()


@pytest.mark.parametrize(("role", "expected"), [("driver", 403), ("mechanic", 403), ("admin", 200)])
def test_only_admin_can_list_users_and_devices(client, make_user, login, role, expected):
    headers = login(make_user(role))

    for path in ("users", "devices"):
        assert client.get(f"{API}/{path}", headers=headers).status_code == expected


@pytest.fixture
def seeded_trips(session):
    password = "seed-test-password"
    seed(
        session,
        SeedSettings(
            _env_file=None,
            seed_driver_password=password,
            seed_mechanic_password=password,
            seed_admin_password=password,
        ),
    )
    session.commit()
    users = {user.role: user for user in session.scalars(select(User))}
    trip_ids = set(session.scalars(select(Trip.id)))
    assert trip_ids
    return users, password, trip_ids


@pytest.mark.parametrize("role", ["driver", "mechanic", "admin"])
def test_owner_and_staff_can_read_trips(client, seeded_trips, login, role):
    users, password, trip_ids = seeded_trips
    headers = login(users[role], password)

    response = client.get(f"{API}/trips", headers=headers)
    assert response.status_code == 200
    assert {item["id"] for item in response.json()["items"]} == trip_ids
    for trip_id in trip_ids:
        detail = client.get(f"{API}/trips/{trip_id}", headers=headers)
        assert detail.status_code == 200
        assert detail.json()["id"] == trip_id


def test_driver_cannot_discover_another_drivers_trips(client, seeded_trips, make_user, login):
    _, _, trip_ids = seeded_trips
    headers = login(make_user("driver"))

    response = client.get(f"{API}/trips", headers=headers)
    assert response.status_code == 200
    assert response.json()["items"] == []
    assert response.json()["total"] == 0
    for trip_id in trip_ids:
        for suffix in ("", "/telemetry", "/health"):
            path = f"{API}/trips/{trip_id}{suffix}"
            hidden = client.get(path, headers=headers)
            assert hidden.status_code == 404
            assert hidden.json()["detail"] == f"Trip {trip_id} does not exist."
