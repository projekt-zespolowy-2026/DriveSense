import json
from pathlib import Path

import pytest
import yaml
from jsonschema import Draft202012Validator
from sqlalchemy import func, select

from app.core.security import hash_device_token
from app.db.dtc_seed import load_dtc_catalog
from app.models import Device, TelemetrySample, Trip, TripDtc, Vehicle

TRIPS = "/api/v1/trips"
FIXTURES = Path(__file__).parents[3] / "data" / "trips"
TOKEN = {"X-Device-Token": "integration-device"}


@pytest.fixture
def device(session):
    vehicle = Vehicle(vin="WVGZZZ1TZ6W121203", make="VW", model="Golf", year=2010)
    session.add(vehicle)
    session.flush()
    device = Device(
        device_id="ESP32",
        vehicle_id=vehicle.id,
        token_hash=hash_device_token(TOKEN["X-Device-Token"]),
    )
    session.add(device)
    session.add_all(load_dtc_catalog())
    session.commit()
    return device


@pytest.mark.parametrize("filename", ["trip_healthy.json", "trip_fault_p0115.json"])
@pytest.mark.parametrize(
    ("path", "source"), [(TRIPS, "device"), (TRIPS + "/import", "import_json")]
)
def test_trip_saved_once(client, session, device, make_user, login, filename, path, source):
    payload = json.loads((FIXTURES / filename).read_text(encoding="utf-8"))
    headers = TOKEN if source == "device" else login(make_user("mechanic"))
    first = client.post(path, headers=headers, json=payload)
    assert first.status_code == 201, first.text
    assert first.json()["duplicate"] is False
    trip = first.json()["trip"]
    assert trip["source"] == source
    assert trip["vehicle_id"] == device.vehicle_id
    assert trip["dtc_codes"] == payload["dtc_codes"]

    retry = client.post(path, headers=headers, json=payload)
    assert retry.status_code == 200, retry.text
    assert retry.json() == {"duplicate": True, "trip": trip}
    assert session.scalars(select(Trip.id)).one() == trip["id"]
    assert session.scalar(select(func.count()).select_from(TelemetrySample)) == len(
        payload["telemetry"]
    )
    assert list(session.scalars(select(TripDtc.dtc_code))) == payload["dtc_codes"]


def test_import_recognizes_device_trip_and_rejects_conflict(
    client, session, device, make_user, login
):
    payload = json.loads((FIXTURES / "trip_healthy.json").read_text(encoding="utf-8"))
    first = client.post(TRIPS, headers=TOKEN, json=payload)
    assert first.status_code == 201
    trip = first.json()["trip"]
    headers = login(make_user("mechanic"))
    retry = client.post(TRIPS + "/import", headers=headers, json=payload)
    assert retry.status_code == 200
    assert retry.json() == {"duplicate": True, "trip": trip}

    payload["dtc_codes"] = ["P0115"]
    conflict = client.post(TRIPS + "/import", headers=headers, json=payload)
    assert conflict.status_code == 409
    assert session.scalars(select(Trip.id)).one() == trip["id"]
    assert session.scalar(select(TripDtc.dtc_code)) is None


@pytest.mark.parametrize("reason", ["revoked", "unassigned", "wrong_vin"])
def test_forbidden_ingest(client, session, device, reason):
    payload = json.loads((FIXTURES / "trip_healthy.json").read_text(encoding="utf-8"))
    if reason == "revoked":
        device.status = "revoked"
    elif reason == "unassigned":
        device.vehicle_id = None
    else:
        payload["vin"] = "WVGZZZ1TZ6W999999"
    session.commit()

    response = client.post(TRIPS, headers=TOKEN, json=payload)
    assert response.status_code == 403, response.text
    assert session.scalar(select(Trip.id)) is None


def test_import_rejects_unsupported_content_type(client, session, device, make_user, login):
    headers = login(make_user("mechanic")) | {"Content-Type": "text/plain"}
    response = client.post(
        TRIPS + "/import", headers=headers, content=(FIXTURES / "trip_healthy.json").read_bytes()
    )
    assert response.status_code == 415, response.text
    assert session.scalar(select(Trip.id)) is None


def test_openapi_example_and_import_response(client, device, make_user, login):
    path = Path(__file__).parents[3] / "docs/api/openapi.yaml"
    contract = yaml.safe_load(path.read_text(encoding="utf-8"))
    example = contract["components"]["schemas"]["TripIngest"]["examples"][0]
    headers = login(make_user("mechanic"))
    response = client.post(TRIPS + "/import", headers=headers, json=example)
    assert response.status_code == 201, response.text

    responses = contract["paths"]["/trips/import"]["post"]["responses"]
    schema = responses["201"]["content"]["application/json"]["schema"]
    # Dołączamy definicje, do których prowadzą odnośniki $ref.
    validator = Draft202012Validator({**schema, "components": contract["components"]})
    validator.validate(response.json())


def test_openapi_device_examples(client, device):
    path = Path(__file__).parents[3] / "docs/api/openapi.yaml"
    contract = yaml.safe_load(path.read_text(encoding="utf-8"))
    content = contract["paths"]["/trips"]["post"]["requestBody"]["content"]
    for example in content["application/json"]["examples"].values():
        response = client.post(TRIPS, headers=TOKEN, json=example["value"])
        assert response.status_code == 201, response.text
