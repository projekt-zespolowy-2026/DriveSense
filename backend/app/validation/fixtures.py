import json
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.schemas.trip_ingest import TripIngest

# Rozpiska wymagań dla plików wzorcowych - sprawdzenie czy nie zostały zmdyfikowane
CANONICAL_FIXTURES: dict[str, dict[str, Any]] = {
    "trip_healthy.json": {
        "require_dtc_empty": True,
        "forbid_extreme_coolant": True,
        "sample_count": 300,
    },
    "trip_fault_p0115.json": {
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
def assert_canonical_fixture(filename: str, trip: TripIngest) -> list[str]:
    rules = CANONICAL_FIXTURES.get(filename)
    if rules is None:
        return []

    errors: list[str] = []

    expected_count = rules.get("sample_count")
    if expected_count is not None and len(trip.telemetry) != expected_count:
        errors.append(
            f"{filename}: expected {expected_count} telemetry samples, got {len(trip.telemetry)}"
        )

    if rules.get("require_dtc_empty") and trip.dtc_codes:
        errors.append(f"{filename}: expected empty dtc_codes")

    required_dtc = rules.get("require_dtc")
    if required_dtc and required_dtc not in trip.dtc_codes:
        errors.append(f"{filename}: expected dtc_codes to include {required_dtc!r}")

    if rules.get("forbid_extreme_coolant"):
        for sample in trip.telemetry:
            if sample.coolant_temp <= -40 or sample.coolant_temp >= 120:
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
    except OSError as exc:
        return [f"{path.name}: cannot read file ({exc})"]

    trip, validation_errors = validate_trip_payload(payload)
    errors.extend(f"{path.name}: {msg}" for msg in validation_errors)
    if trip is None:
        return errors

    if canonical:
        errors.extend(assert_canonical_fixture(path.name, trip))

    return errors
