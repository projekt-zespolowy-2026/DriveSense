import json
import os
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, make_url, select, text
from sqlalchemy.orm import Session

from alembic import command
from app.core.security import create_access_token
from app.db import session as db
from app.db.seed import SeedSettings, seed
from app.models import User

DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
BACKEND = Path(__file__).resolve().parents[1]
TRIP_FILE = BACKEND.parent / "data" / "trips" / "trip_fault_p0115.json"

pytestmark = pytest.mark.skipif(not DATABASE_URL, reason="brak TEST_DATABASE_URL")


def alembic_config():
    return Config(BACKEND / "alembic.ini")


def clear(engine):
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))


@pytest.fixture
def engine(monkeypatch):
    assert make_url(DATABASE_URL).database.endswith("_test"), "nazwa bazy musi kończyć się na _test"
    engine = create_engine(DATABASE_URL, connect_args={"options": "-c timezone=UTC"})
    monkeypatch.setattr(db, "engine", engine)
    clear(engine)
    command.upgrade(alembic_config(), "head")
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine):
    with Session(engine) as session:
        yield session


@pytest.fixture
def device_token(session):
    password = "password-for-tests"
    passwords = SeedSettings(
        _env_file=None,
        seed_driver_password=password,
        seed_mechanic_password=password,
        seed_admin_password=password,
    )
    token = seed(session, passwords)
    session.commit()
    return token


def describe(engine):
    queries = [
        "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) FROM pg_constraint"
        " WHERE connamespace = 'public'::regnamespace AND conrelid::regclass::text <> :skip",
        "SELECT tablename, indexname, indexdef FROM pg_indexes"
        " WHERE schemaname = 'public' AND tablename <> :skip",
        "SELECT table_name, column_name, data_type, is_nullable, column_default, is_identity"
        " FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> :skip",
    ]
    with engine.connect() as connection:
        return [
            {tuple(row) for row in connection.execute(text(query), {"skip": "alembic_version"})}
            for query in queries
        ]


def test_migrations_create_the_same_tables_as_models(engine):
    migrated = describe(engine)

    clear(engine)
    User.metadata.create_all(engine)

    assert describe(engine) == migrated


def test_migrations_can_be_undone(engine):
    command.downgrade(alembic_config(), "base")

    assert describe(engine) == [set(), set(), set()]


def test_trip_is_saved_once_and_read_back_in_utc(client, device_token, session):
    trip = json.loads(TRIP_FILE.read_text(encoding="utf-8"))
    trip |= {"start_time": "2026-12-01T10:00:00Z", "end_time": "2026-12-01T10:05:00Z"}
    headers = {"X-Device-Token": device_token}

    first = client.post("/api/v1/trips", headers=headers, json=trip)
    retry = client.post("/api/v1/trips", headers=headers, json=trip)
    cut = client.post(
        "/api/v1/trips", headers=headers, json=trip | {"telemetry": trip["telemetry"][:1]}
    )

    assert [first.status_code, retry.status_code, cut.status_code] == [201, 200, 422]
    saved = first.json()["trip"]
    assert (saved["start_time"], saved["end_time"]) == (trip["start_time"], trip["end_time"])
    assert saved["created_at"].endswith("Z")

    user = {"Authorization": f"Bearer {role_token(session, 'mechanic')}"}
    body = client.get(f"/api/v1/trips/{saved['id']}/telemetry", headers=user).json()
    assert body["items"] == trip["telemetry"]


@pytest.mark.parametrize(
    "path", ["dtc/P0115%00", "dtc?offset=9223372036854775808", "trips/-9223372036854775809"]
)
def test_values_rejected_by_postgres_give_422(client, path, session, device_token):
    user = {"Authorization": f"Bearer {role_token(session, 'mechanic')}"}

    assert client.get(f"/api/v1/{path}", headers=user).status_code == 422


def test_duplicate_vin_gives_409(client, device_token, session):
    admin = {"Authorization": f"Bearer {role_token(session, 'admin')}"}
    vehicle = {"vin": "WVGZZZ1TZ6W121203", "make": "VW", "model": "Touran", "year": 2006}

    assert client.post("/api/v1/vehicles", headers=admin, json=vehicle).status_code == 409


def role_token(session, role):
    user = session.scalar(select(User).where(User.role == role))
    return create_access_token(user.id, role)


def test_ready_after_migration(client):
    assert client.get("/ready").status_code == 200
