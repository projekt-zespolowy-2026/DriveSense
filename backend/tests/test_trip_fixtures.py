# pytest backend/tests/test_trip_fixtures.py -v

import json
from copy import deepcopy
from pathlib import Path
from typing import Any, Callable

import pytest

from app.validation.fixtures import (
    CANONICAL_FIXTURES,
    check_canonical_fixture,
    load_and_validate_trip,
    validate_trip_payload,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
TRIPS_DIR = REPO_ROOT / "data" / "trips"


@pytest.fixture(scope="module")
def healthy_payload() -> dict[str, Any]:
    return json.loads((TRIPS_DIR / "trip_healthy.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("filename", sorted(CANONICAL_FIXTURES))
def test_canonical_fixtures_validate(filename: str) -> None:
    path = TRIPS_DIR / filename
    errors = load_and_validate_trip(path, canonical=True)
    assert errors == [], errors


@pytest.mark.parametrize(
    ("mutator", "needle"),
    [
        pytest.param(
            lambda p: {k: v for k, v in p.items() if k != "telemetry"},
            "telemetry",
            id="missing-telemetry",
        ),
        pytest.param(
            lambda p: {**p, "telemetry": [{**p["telemetry"][0], "t": 5}]},
            "telemetry[0].t",
            id="t-not-zero",
        ),
        pytest.param(
            lambda p: {**p, "dtc_codes": ["P01"]},
            "dtc_codes.0",
            id="invalid-dtc-pattern",
        ),
        pytest.param(
            lambda p: {**p, "end_time": "2020-01-01T00:00:00Z"},
            "end_time",
            id="end-before-start",
        ),
    ],
)
def test_invalid_trip_rejected(
    mutator: Callable[[dict[str, Any]], dict[str, Any]],
    needle: str,
    healthy_payload: dict[str, Any],
) -> None:
    broken = mutator(deepcopy(healthy_payload))
    trip, errors = validate_trip_payload(broken)
    assert trip is None
    assert any(needle in msg for msg in errors), errors


def test_check_canonical_healthy_rejects_dtc(
    healthy_payload: dict[str, Any],
) -> None:
    path = TRIPS_DIR / "trip_healthy.json"
    errors = load_and_validate_trip(path, canonical=False)
    assert not errors

    payload = deepcopy(healthy_payload)
    payload["dtc_codes"] = ["P0115"]
    trip, schema_errors = validate_trip_payload(payload)
    assert trip is not None and not schema_errors, schema_errors

    canonical_errors = check_canonical_fixture("trip_healthy.json", trip)
    assert any("empty dtc_codes" in err for err in canonical_errors), canonical_errors
