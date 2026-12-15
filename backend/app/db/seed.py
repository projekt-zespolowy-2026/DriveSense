# Dane demo, uruchamiane ręcznie po migracjach: python -m app.db.seed
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import generate_device_token, hash_device_token, hash_password
from app.db.session import SessionLocal
from app.models import Device, User, Vehicle
from app.validation.fixtures import CANONICAL_FIXTURES

FIXTURE = CANONICAL_FIXTURES["trip_healthy.json"]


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
    if session.scalar(select(Device).where(Device.device_id == device_id)) is not None:
        return None
    token = generate_device_token()
    session.add(
        Device(device_id=device_id, vehicle_id=vehicle.id, token_hash=hash_device_token(token))
    )
    return token


def main() -> None:
    passwords = SeedSettings()
    with SessionLocal.begin() as session:
        token = seed(session, passwords)

    print("Dane demo gotowe. Istniejące konta, pojazd i urządzenie pozostały bez zmian.")
    if token is None:
        print("Urządzenie już istniało. Nowy token: POST /api/v1/devices/{id}/token (admin).")
    else:
        print(f"Token urządzenia {FIXTURE['device_id']} (widoczny tylko raz): {token}")


if __name__ == "__main__":
    main()
