# uruchamiane ręcznie po migracjach: python -m app.db.seed
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.trips import (
    check_device_id,
    check_dtc_codes,
    check_vehicle,
    find_trip,
    save_trip,
)
from app.core.security import generate_device_token, hash_device_token, hash_password
from app.db.dtc_seed import load_dtc_catalog
from app.db.session import SessionLocal
from app.models import Device, User, Vehicle
from app.schemas.trip_ingest import TripIngest
from app.validation.fixtures import CANONICAL_FIXTURES

FIXTURE = CANONICAL_FIXTURES["trip_healthy.json"]
TRIPS_DIR = Path(__file__).resolve().parents[3] / "data" / "trips"


class SeedSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    seed_driver_password: SecretStr = Field(min_length=12, max_length=128)
    seed_mechanic_password: SecretStr = Field(min_length=12, max_length=128)
    seed_admin_password: SecretStr = Field(min_length=12, max_length=128)


def get_or_create_user(session: Session, role: str, password: SecretStr) -> User:
    email = f"{role}@example.com"
    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email, role=role, password_hash=hash_password(password.get_secret_value())
        )
        session.add(user)
        session.flush()
    return user


def import_trips(session: Session, device: Device) -> None:
    for entry in load_dtc_catalog():
        session.merge(entry)
    session.flush()

    for name in CANONICAL_FIXTURES:
        data = TripIngest.model_validate_json((TRIPS_DIR / name).read_text(encoding="utf-8"))
        check_device_id(device, data)
        check_vehicle(session, device, data)
        if find_trip(session, data.device_id, data.start_time) is None:
            check_dtc_codes(session, data.dtc_codes)
            save_trip(session, device, data, "import_json")


def seed(session: Session, passwords: SeedSettings) -> str | None:
    driver = get_or_create_user(session, "driver", passwords.seed_driver_password)
    get_or_create_user(session, "mechanic", passwords.seed_mechanic_password)
    get_or_create_user(session, "admin", passwords.seed_admin_password)

    vehicle = session.scalar(select(Vehicle).where(Vehicle.vin == FIXTURE["vin"]))
    if vehicle is None:
        vehicle = Vehicle(
            vin=FIXTURE["vin"], make="Volkswagen", model="Touran", year=2006, owner_id=driver.id
        )
        session.add(vehicle)
        session.flush()

    device_id = FIXTURE["device_id"]
    device = session.scalar(select(Device).where(Device.device_id == device_id))
    token = None
    if device is None:
        token = generate_device_token()
        device = Device(
            device_id=device_id, vehicle_id=vehicle.id, token_hash=hash_device_token(token)
        )
        session.add(device)
        session.flush()
    elif device.vehicle_id is None:
        device.vehicle_id = vehicle.id

    import_trips(session, device)
    return token


def main() -> None:
    passwords = SeedSettings()
    with SessionLocal.begin() as session:
        token = seed(session, passwords)

    print("Dane demo gotowe.")
    if token is None:
        print("Urządzenie już istniało. Nowy token: POST /api/v1/devices/{id}/token (admin).")
    else:
        print(f"Token urządzenia {FIXTURE['device_id']} (widoczny tylko raz): {token}")


if __name__ == "__main__":
    main()
