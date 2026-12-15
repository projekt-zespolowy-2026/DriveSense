import json
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.schemas.trip_ingest import TripIngest

COOLANT_SENSOR_FAULT_LOW = -40
COOLANT_SENSOR_FAULT_HIGH = 120

# Rozpiska wymagań dla plików wzorcowych - sprawdzenie czy nie zostały zmodyfikowane
CANONICAL_FIXTURES: dict[str, dict[str, Any]] = {
    "trip_healthy.json": {
        "device_id": "ESP32",
        "vin": "WVGZZZ1TZ6W121203",
        "duration_s": 300,
        "require_dtc_empty": True,
        "forbid_extreme_coolant": True,
        "sample_count": 300,
    },
    "trip_fault_p0115.json": {
        "device_id": "ESP32",
        "vin": "WVGZZZ1TZ6W121203",
        "duration_s": 300,
        "require_dtc": "P0115",
        "require_coolant_spikes": (-40, 125),
        "sample_count": 300,
    },
}


# Walidacja schematu Pydantic
def validate_trip_payload(payload: dict[str, Any]) -> tuple[TripIngest | None, list[str]]:
    try:
        trip = TripIngest.model_validate(payload)
    except ValidationError as exc:
        messages: list[str] = []
        for error in exc.errors():
            loc = ".".join(str(part) for part in error.get("loc", ()))
            prefix = f"{loc}: " if loc else ""
            messages.append(f"{prefix}{error['msg']}")
        return None, messages
    return trip, []


# Faktyczne sprawdzenie plików wzorcowych
def check_canonical_fixture(filename: str, trip: TripIngest) -> list[str]:
    rules = CANONICAL_FIXTURES.get(filename)
    if rules is None:
        return [f"{filename}: not a canonical fixture, use --no-canonical to check only the schema"]

    errors: list[str] = []

    expected_count = rules.get("sample_count")
    if expected_count is not None and len(trip.telemetry) != expected_count:
        errors.append(
            f"{filename}: expected {expected_count} telemetry samples, got {len(trip.telemetry)}"
        )

    expected_device_id = rules.get("device_id")
    if expected_device_id and trip.device_id != expected_device_id:
        errors.append(
            f"{filename}: expected device_id {expected_device_id!r}, got {trip.device_id!r}"
        )

    expected_vin = rules.get("vin")
    if expected_vin and trip.vin != expected_vin:
        errors.append(f"{filename}: expected vin {expected_vin!r}, got {trip.vin!r}")

    expected_duration = rules.get("duration_s")
    if expected_duration is not None:
        actual_duration = (trip.end_time - trip.start_time).total_seconds()
        if actual_duration != expected_duration:
            errors.append(
                f"{filename}: expected duration {expected_duration}s, got {actual_duration}s"
            )

    if rules.get("require_dtc_empty") and trip.dtc_codes:
        errors.append(f"{filename}: expected empty dtc_codes")

    required_dtc = rules.get("require_dtc")
    if required_dtc and required_dtc not in trip.dtc_codes:
        errors.append(f"{filename}: expected dtc_codes to include {required_dtc!r}")

    if rules.get("forbid_extreme_coolant"):
        for sample in trip.telemetry:
            if (
                sample.coolant_temp <= COOLANT_SENSOR_FAULT_LOW
                or sample.coolant_temp >= COOLANT_SENSOR_FAULT_HIGH
            ):
                errors.append(
                    f"{filename}: healthy fixture must not contain extreme coolant_temp "
                    f"(got {sample.coolant_temp} at t={sample.t})"
                )
                break

    spikes = rules.get("require_coolant_spikes")
    if spikes:
        low, high = spikes
        temps = {sample.coolant_temp for sample in trip.telemetry}
        if low not in temps or high not in temps:
            errors.append(
                f"{filename}: expected coolant_temp spikes {low} and {high} for regression tests"
            )

    return errors


# Główna funkcja spinająca
def load_and_validate_trip(
    path: Path,
    *,
    canonical: bool = False,
) -> list[str]:
    errors: list[str] = []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"{path.name}: invalid JSON ({exc.msg})"]
    except UnicodeDecodeError:
        return [f"{path.name}: file is not UTF-8"]
    except OSError as exc:
        return [f"{path.name}: cannot read file ({exc})"]

    trip, validation_errors = validate_trip_payload(payload)
    errors.extend(f"{path.name}: {msg}" for msg in validation_errors)
    if trip is None:
        return errors

    if canonical:
        errors.extend(check_canonical_fixture(path.name, trip))

    return errors
