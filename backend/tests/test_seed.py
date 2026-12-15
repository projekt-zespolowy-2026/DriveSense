# pytest backend/tests/test_seed.py -v

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import hash_device_token, verify_password
from app.db import seed as seed_module
from app.db.seed import SeedSettings, seed
from app.models import Device, User, Vehicle
from app.schemas.auth import LoginRequest

PASSWORDS = {
    "seed_driver_password": "driver-password",
    "seed_mechanic_password": "mechanic-password",
    "seed_admin_password": "admin-password",
}


def make_settings(**changes):
    return SeedSettings(_env_file=None, **(PASSWORDS | changes))


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT,"
            " role TEXT, status TEXT DEFAULT 'active', created_at TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE vehicles (id INTEGER PRIMARY KEY, vin TEXT UNIQUE, make TEXT, model TEXT,"
            " year INTEGER, owner_id INTEGER, status TEXT DEFAULT 'active')"
        )
        connection.exec_driver_sql(
            "CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE,"
            " vehicle_id INTEGER, token_hash BLOB UNIQUE, status TEXT DEFAULT 'active',"
            " last_seen_at TIMESTAMP)"
        )
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine):
    with Session(engine) as session:
        yield session


def test_creates_user_for_each_role_with_password_from_env(session):
    seed(session, make_settings())

    users = {user.role: user for user in session.scalars(select(User))}
    assert set(users) == {"driver", "mechanic", "admin"}
    for role, user in users.items():
        password = PASSWORDS[f"seed_{role}_password"]
        assert verify_password(password, user.password_hash)
        assert LoginRequest(email=user.email, password=password).email == user.email


def test_vehicle_belongs_to_driver_and_device_to_vehicle(session):
    token = seed(session, make_settings())

    driver = session.scalar(select(User).where(User.role == "driver"))
    vehicle = session.scalar(select(Vehicle))
    device = session.scalar(select(Device))
    assert vehicle.vin == "WVGZZZ1TZ6W121203"
    assert vehicle.owner_id == driver.id
    assert device.device_id == "ESP32"
    assert device.vehicle_id == vehicle.id
    assert device.token_hash == hash_device_token(token)


def test_second_run_changes_nothing(session):
    token = seed(session, make_settings())

    assert seed(session, make_settings(seed_admin_password="another-password")) is None

    counts = [session.scalar(select(func.count()).select_from(m)) for m in (User, Vehicle, Device)]
    assert counts == [3, 1, 1]
    assert session.scalar(select(Device.token_hash)) == hash_device_token(token)
    admin = session.scalar(select(User).where(User.role == "admin"))
    assert verify_password(PASSWORDS["seed_admin_password"], admin.password_hash)


def test_main_saves_data_and_prints_token_once(engine, monkeypatch, capsys):
    monkeypatch.setattr(seed_module, "SessionLocal", sessionmaker(engine))
    monkeypatch.setattr(seed_module, "SeedSettings", make_settings)

    seed_module.main()
    token = capsys.readouterr().out.split()[-1]
    with Session(engine) as session:
        assert session.scalar(select(Device.token_hash)) == hash_device_token(token)

    seed_module.main()
    assert "już istniało" in capsys.readouterr().out


def test_missing_password_is_rejected(monkeypatch):
    monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)

    with pytest.raises(ValidationError, match="seed_admin_password"):
        SeedSettings(
            _env_file=None,
            seed_driver_password="driver-password",
            seed_mechanic_password="mechanic-password",
        )


def test_short_password_is_rejected_without_leaking_it():
    with pytest.raises(ValidationError) as error:
        make_settings(seed_admin_password="tajne-haslo")

    assert "tajne-haslo" not in str(error.value)
