# pytest backend/tests/test_trip_fixtures.py -v

import json
from pathlib import Path
from typing import Any

import pytest

from app.validation.fixtures import (
    CANONICAL_FIXTURES,
    check_canonical_fixture,
    load_and_validate_trip,
    validate_trip_payload,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
TRIPS_DIR = REPO_ROOT / "data" / "trips"


# POMOCNICZE FUNKCJE: budują dane testowe i sprawdzają wyniki


def make_proper_sample(t: int = 0, **changes: Any) -> dict[str, Any]:
    return {"t": t, "rpm": 800, "speed": 0, "coolant_temp": 80, "load": 20, **changes}


def make_proper_trip(**changes: Any) -> dict[str, Any]:
    trip = {
        "device_id": "ESP32",
        "vin": "WVGZZZ1TZ6W121203",
        "start_time": "2024-01-01T10:00:00Z",
        "end_time": "2024-01-01T10:00:02Z",
        "dtc_codes": [],
        "telemetry": [make_proper_sample(0), make_proper_sample(1), make_proper_sample(2)],
    }
    return {**trip, **changes}


def make_fixture_trip(filename: str, **changes: Any) -> dict[str, Any]:
    payload = json.loads((TRIPS_DIR / filename).read_text(encoding="utf-8"))
    return {**payload, **changes}


def assert_rejected(payload: dict[str, Any], field: str) -> None:
    trip, errors = validate_trip_payload(payload)
    assert trip is None, "trasa powinna zostać odrzucona"
    assert any(field in msg for msg in errors), errors


def canonical_errors(filename: str, payload: dict[str, Any]) -> list[str]:
    trip, schema_errors = validate_trip_payload(payload)
    assert trip is not None, schema_errors
    return check_canonical_fixture(filename, trip)


# POPRAWNE DANE: czy dobra trasa i prawdziwe pliki z data/trips przechodzą


def test_make_trip_is_valid() -> None:
    trip, errors = validate_trip_payload(make_proper_trip())
    assert trip is not None and errors == []


@pytest.mark.parametrize("filename", sorted(CANONICAL_FIXTURES))
def test_canonical_fixtures_are_valid(filename: str) -> None:
    errors = load_and_validate_trip(TRIPS_DIR / filename, canonical=True)
    assert errors == [], errors


# SCHEMAT TripIngest, POLA TRASY: device_id, VIN, kody DTC, telemetria


def test_missing_telemetry_is_rejected() -> None:
    payload = make_proper_trip()
    del payload["telemetry"]
    assert_rejected(payload, "telemetry")


def test_empty_telemetry_is_rejected() -> None:
    assert_rejected(make_proper_trip(telemetry=[]), "telemetry")


def test_blank_device_id_is_rejected() -> None:
    assert_rejected(make_proper_trip(device_id="   "), "device_id")


def test_vin_with_forbidden_letter_is_rejected() -> None:
    # w numerze VIN nie wolno używać I, O, Q.
    assert_rejected(make_proper_trip(vin="WVGZZZ1TZ6W12120I"), "vin")


def test_dtc_code_with_wrong_format_is_rejected() -> None:
    assert_rejected(make_proper_trip(dtc_codes=["P01"]), "dtc_codes.0")


def test_duplicate_dtc_codes_are_rejected() -> None:
    assert_rejected(make_proper_trip(dtc_codes=["P0115", "P0115"]), "duplicates")


def test_dtc_code_must_start_with_p() -> None:
    assert_rejected(make_proper_trip(dtc_codes=["C0115"]), "dtc_codes.0")


@pytest.mark.parametrize(
    ("field", "longest"),
    [
        ("device_id", "x" * 64),
        ("dtc_codes", [f"P{number:04}" for number in range(64)]),
        ("telemetry", [make_proper_sample(t) for t in range(7200)]),
    ],
)
def test_length_limits(field: str, longest: Any) -> None:
    extra = {
        "device_id": "x",
        "dtc_codes": ["P9999"],
        "telemetry": [make_proper_sample(7200)],
    }[field]

    assert validate_trip_payload(make_proper_trip(**{field: longest}))[1] == []
    assert_rejected(make_proper_trip(**{field: longest + extra}), field)


def test_end_time_before_start_time_is_rejected() -> None:
    assert_rejected(make_proper_trip(end_time="2020-01-01T00:00:00Z"), "end_time")


def test_end_time_equal_to_start_time_is_accepted() -> None:
    assert validate_trip_payload(make_proper_trip(end_time="2024-01-01T10:00:00Z"))[1] == []


def test_time_with_non_utc_offset_is_rejected() -> None:
    assert_rejected(make_proper_trip(start_time="2024-01-01T10:00:00+02:00"), "UTC")
    assert_rejected(make_proper_trip(end_time="2024-01-01T10:00:02-02:00"), "UTC")


def test_time_without_timezone_is_rejected() -> None:
    assert_rejected(make_proper_trip(start_time="2024-01-01T10:00:00"), "start_time")


def test_first_sample_must_start_at_t_zero() -> None:
    assert_rejected(make_proper_trip(telemetry=[make_proper_sample(5)]), "telemetry[0].t")


def test_gap_in_t_is_rejected() -> None:
    # próbki muszą mieć t = 0, 1, 2, ... bez dziur.
    telemetry = [make_proper_sample(0), make_proper_sample(5)]
    assert_rejected(make_proper_trip(telemetry=telemetry), "telemetry[1].t")


@pytest.mark.parametrize("bad_load", [-1, 101])
def test_load_must_be_between_0_and_100(bad_load: int) -> None:
    assert_rejected(make_proper_trip(telemetry=[make_proper_sample(0, load=bad_load)]), "load")


@pytest.mark.parametrize(
    ("field", "lowest", "highest"),
    [("rpm", 0, 20000), ("speed", 0, 500), ("coolant_temp", -60, 250)],
)
def test_sample_value_limits(field: str, lowest: int, highest: int) -> None:
    for value in (lowest, highest):
        sample = make_proper_sample(0, **{field: value})
        assert validate_trip_payload(make_proper_trip(telemetry=[sample]))[1] == []
    for value in (lowest - 1, highest + 1):
        sample = make_proper_sample(0, **{field: value})
        assert_rejected(make_proper_trip(telemetry=[sample]), field)


def test_healthy_fixture_must_have_no_dtc() -> None:
    payload = make_fixture_trip("trip_healthy.json", dtc_codes=["P0115"])
    errors = canonical_errors("trip_healthy.json", payload)
    assert any("empty dtc_codes" in e for e in errors), errors


def test_healthy_fixture_must_have_300_samples() -> None:
    healthy = make_fixture_trip("trip_healthy.json")
    payload = {**healthy, "telemetry": healthy["telemetry"][:10]}
    errors = canonical_errors("trip_healthy.json", payload)
    assert any("samples" in e for e in errors), errors


def test_healthy_fixture_must_keep_device_id() -> None:
    payload = make_fixture_trip("trip_healthy.json", device_id="OTHER")
    errors = canonical_errors("trip_healthy.json", payload)
    assert any("device_id" in e for e in errors), errors


def test_healthy_fixture_must_keep_vin() -> None:
    payload = make_fixture_trip("trip_healthy.json", vin="1HGCM82633A004352")
    errors = canonical_errors("trip_healthy.json", payload)
    assert any("vin" in e for e in errors), errors


def test_healthy_fixture_must_not_have_sensor_fault_temperature() -> None:
    healthy = make_fixture_trip("trip_healthy.json")
    telemetry = [{**healthy["telemetry"][0], "coolant_temp": 125}, *healthy["telemetry"][1:]]
    errors = canonical_errors("trip_healthy.json", {**healthy, "telemetry": telemetry})
    assert any("extreme coolant_temp" in e for e in errors), errors


def test_fault_fixture_must_contain_p0115() -> None:
    payload = make_fixture_trip("trip_fault_p0115.json", dtc_codes=[])
    errors = canonical_errors("trip_fault_p0115.json", payload)
    assert any("P0115" in e for e in errors), errors


def test_fault_fixture_must_contain_temperature_spikes() -> None:
    fault = make_fixture_trip("trip_fault_p0115.json")
    telemetry = [{**sample, "coolant_temp": 90} for sample in fault["telemetry"]]
    errors = canonical_errors("trip_fault_p0115.json", {**fault, "telemetry": telemetry})
    assert any("spikes" in e for e in errors), errors


def test_invalid_json_file_is_reported(tmp_path: Path) -> None:
    bad_file = tmp_path / "bad.json"
    bad_file.write_text("{not json", encoding="utf-8")
    assert "invalid JSON" in load_and_validate_trip(bad_file)[0]


def test_missing_file_is_reported(tmp_path: Path) -> None:
    assert "cannot read file" in load_and_validate_trip(tmp_path / "missing.json")[0]


def test_file_in_other_encoding_is_reported(tmp_path: Path) -> None:
    bad_file = tmp_path / "bad.json"
    bad_file.write_bytes(b"\xff\xfe")
    assert "not UTF-8" in load_and_validate_trip(bad_file)[0]


def test_unknown_file_is_not_called_canonical(tmp_path: Path) -> None:
    copy = tmp_path / "renamed.json"
    copy.write_bytes((TRIPS_DIR / "trip_healthy.json").read_bytes())
    assert "not a canonical fixture" in load_and_validate_trip(copy, canonical=True)[0]
    assert load_and_validate_trip(copy) == []
