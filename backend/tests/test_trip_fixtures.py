# pytest backend/tests/test_trip_fixtures.py -v

from copy import deepcopy
from pathlib import Path

import pytest

from app.validation.fixtures import (
    assert_canonical_fixture,
    load_and_validate_trip,
    validate_trip_payload,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
TRIPS_DIR = REPO_ROOT / "data" / "trips"


@pytest.mark.parametrize(
    "filename",
    ["trip_healthy.json", "trip_fault_p0115.json"],
)
def test_canonical_fixtures_validate(filename: str) -> None:
    path = TRIPS_DIR / filename
    errors = load_and_validate_trip(path, canonical=True)
    assert errors == [], errors


@pytest.mark.parametrize(
    ("mutator", "needle"),
    [
        (lambda p: {k: v for k, v in p.items() if k != "telemetry"}, "telemetry"),
        (lambda p: {**p, "telemetry": [{**p["telemetry"][0], "t": 5}]}, "t must"),
        (lambda p: {**p, "dtc_codes": ["P01"]}, "DTC"),
        (lambda p: {**p, "end_time": "2020-01-01T00:00:00Z"}, "end_time"),
    ],
)
def test_invalid_trip_rejected(
    mutator,
    needle: str,
) -> None:
    base_path = TRIPS_DIR / "trip_healthy.json"
    payload = __import__("json").loads(base_path.read_text(encoding="utf-8"))
    broken = mutator(deepcopy(payload))
    trip, errors = validate_trip_payload(broken)
    assert trip is None
    assert any(needle in msg for msg in errors), errors


def test_assert_canonical_healthy_rejects_dtc() -> None:
    path = TRIPS_DIR / "trip_healthy.json"
    errors = load_and_validate_trip(path, canonical=False)
    assert not errors
    payload = __import__("json").loads(path.read_text(encoding="utf-8"))
    payload["dtc_codes"] = ["P0115"]
    trip, schema_errors = validate_trip_payload(payload)
    assert trip is not None and not schema_errors
    canonical_errors = assert_canonical_fixture("trip_healthy.json", trip)
    assert canonical_errors
