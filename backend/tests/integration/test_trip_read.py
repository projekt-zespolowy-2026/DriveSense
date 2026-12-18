import json
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import DtcCatalog, Trip

API = "/api/v1"


@pytest.fixture
def driver_headers(seeded_trips, login):
    users, password, _ = seeded_trips
    return login(users["driver"], password)


def test_trip_pagination_and_vehicle_filter(client, session, driver_headers):
    trips = list(session.scalars(select(Trip).order_by(Trip.start_time.desc())))
    assert len(trips) == 2
    vehicle_id = trips[0].vehicle_id
    for offset, trip in enumerate(trips):
        params = {"vehicle_id": vehicle_id, "limit": 1, "offset": offset}
        response = client.get(f"{API}/trips", headers=driver_headers, params=params)
        assert response.status_code == 200
        page = response.json()
        assert (page["total"], page["limit"], page["offset"]) == (2, 1, offset)
        assert [row["id"] for row in page["items"]] == [trip.id]

    other = client.get(
        f"{API}/trips", headers=driver_headers, params={"vehicle_id": vehicle_id + 1}
    )
    assert other.status_code == 200
    assert other.json()["total"] == 0
    assert other.json()["items"] == []


def test_telemetry_sampling(client, session, driver_headers):
    trip_id = session.scalar(select(Trip.id).order_by(Trip.start_time))
    path = f"{API}/trips/{trip_id}/telemetry"
    fixture = Path(__file__).parents[3] / "data/trips/trip_healthy.json"
    samples = json.loads(fixture.read_text(encoding="utf-8"))["telemetry"]
    for params, step in [({}, 1), ({"downsample": 7}, 7), ({"max_points": 49}, 7)]:
        response = client.get(path, headers=driver_headers, params=params)
        assert response.status_code == 200
        assert response.json() == {
            "trip_id": trip_id,
            "total": len(samples),
            "items": samples[::step],
        }

    conflict = client.get(path, headers=driver_headers, params={"downsample": 2, "max_points": 50})
    assert conflict.status_code == 422
    assert conflict.json()["errors"][0]["field"] == "max_points"


@pytest.mark.parametrize("role", ["driver", "mechanic", "admin"])
def test_dtc_filter_and_advice_visibility(client, session, seeded_trips, login, role):
    users, password, _ = seeded_trips
    headers = login(users[role], password)
    entries = list(
        session.scalars(
            select(DtcCatalog).where(DtcCatalog.severity == "moderate").order_by(DtcCatalog.code)
        )
    )
    response = client.get(f"{API}/dtc", headers=headers, params={"severity": "moderate"})
    assert response.status_code == 200
    page = response.json()
    assert page["total"] == len(entries)
    assert [item["code"] for item in page["items"]] == [entry.code for entry in entries]
    detail = client.get(f"{API}/dtc/P0115", headers=headers)
    assert detail.status_code == 200
    assert detail.json() == next(item for item in page["items"] if item["code"] == "P0115")
    for item, entry in zip(page["items"], entries, strict=True):
        assert item["driver_advice"] == entry.driver_advice
        if role == "driver":
            assert "mechanic_advice" not in item
        else:
            assert item["mechanic_advice"] == entry.mechanic_advice
