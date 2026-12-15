# pytest backend/tests/test_seed.py -v

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import hash_device_token, verify_password
from app.db import seed as seed_module
from app.db.dtc_seed import load_dtc_catalog
from app.db.seed import SeedSettings, seed
from app.models import Device, DtcCatalog, TelemetrySample, Trip, TripDtc, User, Vehicle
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
        connection.exec_driver_sql(
            "CREATE TABLE trips (id INTEGER PRIMARY KEY, device_id TEXT, vehicle_id INTEGER,"
            " vin TEXT, start_time TIMESTAMP, end_time TIMESTAMP, source TEXT,"
            " created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (device_id, start_time))"
        )
        connection.exec_driver_sql(
            "CREATE TABLE telemetry_samples (id INTEGER PRIMARY KEY, trip_id INTEGER, t INTEGER,"
            " rpm NUMERIC, speed NUMERIC, coolant_temp NUMERIC, load NUMERIC, UNIQUE (trip_id, t))"
        )
        connection.exec_driver_sql(
            "CREATE TABLE trip_dtc (trip_id INTEGER, dtc_code TEXT,"
            " PRIMARY KEY (trip_id, dtc_code))"
        )
        connection.exec_driver_sql(
            "CREATE TABLE dtc_catalog (code TEXT PRIMARY KEY, description_pl TEXT, severity TEXT,"
            " driver_advice TEXT, mechanic_advice TEXT)"
        )
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine):
    with Session(engine) as session:
        yield session


def count(session, model):
    return session.scalar(select(func.count()).select_from(model))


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


def test_imports_both_trips_as_json_files(session):
    seed(session, make_settings())

    healthy, fault = session.scalars(select(Trip).order_by(Trip.start_time))
    device = session.scalar(select(Device))
    assert [healthy.source, fault.source] == ["import_json", "import_json"]
    assert healthy.vehicle_id == fault.vehicle_id == device.vehicle_id
    assert count(session, TelemetrySample) == 600
    codes = [(row.trip_id, row.dtc_code) for row in session.scalars(select(TripDtc))]
    assert codes == [(fault.id, "P0115")]
    assert count(session, DtcCatalog) == len(load_dtc_catalog())
    assert device.last_seen_at is None


def test_existing_device_still_gets_missing_trips(session):
    seed(session, make_settings())
    for model in (TripDtc, TelemetrySample, Trip):
        session.execute(delete(model))

    assert seed(session, make_settings()) is None

    assert count(session, Trip) == 2


def test_existing_device_without_vehicle_gets_demo_vehicle(session):
    session.add(Device(device_id="ESP32", token_hash=hash_device_token("old")))
    session.flush()

    assert seed(session, make_settings()) is None

    device = session.scalar(select(Device))
    assert device.vehicle_id == session.scalar(select(Vehicle.id))
    assert device.token_hash == hash_device_token("old")
    assert count(session, Trip) == 2


def test_device_of_another_vehicle_is_rejected(session):
    session.add(Vehicle(id=50, vin="WVGZZZ1TZ6W000001", make="VW", model="Golf", year=2010))
    session.add(Device(device_id="ESP32", vehicle_id=50, token_hash=hash_device_token("old")))
    session.flush()

    with pytest.raises(HTTPException, match="vin does not match"):
        seed(session, make_settings())

    assert count(session, Trip) == 0


def test_second_run_changes_nothing(session):
    token = seed(session, make_settings())

    assert seed(session, make_settings(seed_admin_password="another-password")) is None

    assert [count(session, model) for model in (User, Vehicle, Device)] == [3, 1, 1]
    assert [count(session, model) for model in (Trip, TelemetrySample, TripDtc)] == [2, 600, 1]
    assert session.scalar(select(Device.token_hash)) == hash_device_token(token)
    admin = session.scalar(select(User).where(User.role == "admin"))
    assert verify_password(PASSWORDS["seed_admin_password"], admin.password_hash)


def test_second_run_refreshes_dtc_catalog(session):
    seed(session, make_settings())
    entry = session.get(DtcCatalog, "P0115")
    original, entry.description_pl = entry.description_pl, "stary opis"
    session.flush()

    seed(session, make_settings())

    session.expire_all()
    assert session.get(DtcCatalog, "P0115").description_pl == original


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
