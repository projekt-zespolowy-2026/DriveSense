# pytest backend/tests/test_trips_api.py -v

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, select, update
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api import trips
from app.core.security import create_access_token, hash_device_token
from app.db.dtc_seed import load_dtc_catalog
from app.models import Device, TelemetrySample, Trip, TripDtc, Vehicle

URL = "/api/v1/trips"
VIN = "WVGZZZ1TZ6W121203"
FIXTURES = Path(__file__).parents[2] / "data" / "trips"


@pytest.fixture
def session(token_only):
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE vehicles (id INTEGER PRIMARY KEY, vin TEXT, make TEXT, model TEXT,"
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
    with Session(engine) as session:
        session.add(Vehicle(id=1, vin=VIN, make="VW", model="Golf", year=2010))
        session.add(Device(device_id="ESP32", vehicle_id=1, token_hash=hash_device_token("good")))
        session.add(Device(device_id="FREE", token_hash=hash_device_token("free")))
        session.add(
            Device(
                device_id="OLD", vehicle_id=1, token_hash=hash_device_token("old"), status="revoked"
            )
        )
        session.add_all(load_dtc_catalog())
        session.commit()
        yield session
    engine.dispose()


def count(session, model):
    return session.scalar(select(func.count()).select_from(model))


def send(client, headers=None, **changes):
    body = {
        "device_id": "ESP32",
        "vin": VIN,
        "start_time": "2026-11-01T11:00:00Z",
        "end_time": "2026-11-01T11:00:01Z",
        "dtc_codes": [],
        "telemetry": [{"t": 0, "rpm": 0, "speed": 0, "coolant_temp": 42, "load": 0}],
    } | changes
    if headers is None:
        headers = {"X-Device-Token": "good"}
    return client.post(URL, headers=headers, json=body)


@pytest.mark.parametrize("vin", [VIN, None], ids=["matching vin", "no vin"])
def test_matching_device_saves_trip(client, vin):
    response = send(client, vin=vin)

    assert response.status_code == 201
    body = response.json()
    assert body["duplicate"] is False
    assert body["trip"]["vehicle_id"] == 1
    assert body["trip"]["vin"] == vin
    assert body["trip"]["source"] == "device"


@pytest.mark.parametrize(
    ("name", "codes"), [("trip_healthy.json", []), ("trip_fault_p0115.json", ["P0115"])]
)
def test_canonical_fixture_is_saved_whole(client, session, name, codes):
    payload = json.loads((FIXTURES / name).read_text(encoding="utf-8"))

    response = send(client, **payload)

    assert response.status_code == 201
    assert response.json()["trip"]["dtc_codes"] == codes
    assert count(session, Trip) == 1
    assert count(session, TelemetrySample) == len(payload["telemetry"]) == 300
    assert list(session.scalars(select(TripDtc.dtc_code))) == codes


def test_unknown_dtc_code_gives_422_and_saves_nothing(client, session):
    response = send(client, dtc_codes=["P0115", "P9999"])

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "dtc_codes[1]"
    assert count(session, Trip) == 0


def test_failed_write_leaves_no_partial_trip(client, session):
    session.connection().exec_driver_sql("DROP TABLE trip_dtc")
    session.commit()

    with pytest.raises(OperationalError):
        send(client, dtc_codes=["P0115"])
    session.rollback()

    assert count(session, Trip) == 0
    assert count(session, TelemetrySample) == 0


@pytest.mark.parametrize(
    ("token", "changes"),
    [
        ("good", {"device_id": "FREE"}),
        ("good", {"vin": "WVGZZZ1TZ6W999999"}),
        ("free", {"device_id": "FREE", "vin": None}),
        ("old", {"device_id": "OLD"}),
    ],
    ids=["other device_id", "other vin", "no vehicle", "revoked"],
)
def test_identity_mismatch_gives_403(client, token, changes):
    response = send(client, {"X-Device-Token": token}, **changes)

    assert response.status_code == 403
    assert response.headers["content-type"] == "application/problem+json"


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": f"Bearer {create_access_token(1, 'admin')}"}],
    ids=["no token", "user bearer"],
)
def test_without_device_token_gives_401(client, headers):
    assert send(client, headers).status_code == 401


def test_invalid_payload_gives_422(client):
    assert send(client, telemetry=[]).status_code == 422


def test_second_upload_returns_stored_trip(client, session):
    first = send(client, dtc_codes=["P0115"])

    second = send(client, dtc_codes=["P0115"])

    assert second.status_code == 200
    assert second.json() == first.json() | {"duplicate": True}
    assert count(session, Trip) == 1
    assert count(session, TelemetrySample) == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"end_time": "2026-11-01T11:00:02Z"},
        {"dtc_codes": ["P0115"]},
        {
            "telemetry": [
                {"t": t, "rpm": 0, "speed": 0, "coolant_temp": 42, "load": 0} for t in (0, 1)
            ]
        },
    ],
    ids=["end_time", "dtc codes", "samples"],
)
def test_duplicate_with_other_content_gives_409(client, session, changes):
    send(client)
    session.execute(update(Device).values(last_seen_at=None))
    session.commit()

    response = send(client, **changes)

    assert response.status_code == 409
    assert response.json()["type"] == "urn:drivesense:problem:conflict"
    assert (count(session, Trip), count(session, TelemetrySample)) == (1, 1)
    assert last_seen(session) is None


def test_retry_after_moving_device_to_another_vehicle(client, session):
    first = send(client)
    session.add(Vehicle(id=2, vin="WVGZZZ1TZ6W000002", make="VW", model="Polo", year=2012))
    session.flush()
    session.execute(update(Device).where(Device.device_id == "ESP32").values(vehicle_id=2))
    session.commit()

    retry = send(client)
    new_trip = send(client, start_time="2026-11-01T11:00:01Z")

    assert retry.status_code == 200
    assert retry.json() == first.json() | {"duplicate": True}
    assert new_trip.status_code == 403


def test_two_devices_can_start_at_the_same_time(client, session):
    session.add(Device(device_id="ESP2", vehicle_id=1, token_hash=hash_device_token("two")))
    session.commit()

    first = send(client)
    second = send(client, {"X-Device-Token": "two"}, device_id="ESP2")

    assert (first.status_code, second.status_code) == (201, 201)
    assert second.json()["trip"]["device_id"] == "ESP2"
    assert count(session, Trip) == 2


def test_start_and_end_time_are_saved(client):
    send(client)

    trip = get_one(client, 1).json()

    assert trip["start_time"] == "2026-11-01T11:00:00"
    assert trip["end_time"] == "2026-11-01T11:00:01"


def test_integrity_error_other_than_duplicate_is_not_hidden(client, monkeypatch):
    def broken_save(*args):
        raise IntegrityError("INSERT", {}, Exception("other constraint"))

    monkeypatch.setattr(trips, "save_trip", broken_save)

    with pytest.raises(IntegrityError):
        send(client)


def test_parallel_upload_returns_stored_trip(client, session, monkeypatch):
    first = send(client)
    real_find_trip = trips.find_trip
    results = iter([lambda *args: None, real_find_trip])
    monkeypatch.setattr(trips, "find_trip", lambda *args: next(results)(*args))

    second = send(client)

    assert second.status_code == 200
    assert second.json() == first.json() | {"duplicate": True}
    assert count(session, Trip) == 1


def last_seen(session):
    session.rollback()
    return session.scalar(select(Device.last_seen_at).where(Device.device_id == "ESP32"))


def test_new_and_duplicate_upload_update_last_seen(client, session):
    assert send(client).status_code == 201
    now = datetime.now(UTC).replace(tzinfo=None)
    assert timedelta() <= now - last_seen(session) < timedelta(minutes=1)

    session.execute(update(Device).values(last_seen_at=None))
    session.commit()

    assert send(client).status_code == 200
    assert last_seen(session) is not None


@pytest.mark.parametrize(
    "changes",
    [{"vin": "WVGZZZ1TZ6W999999"}, {"dtc_codes": ["P9999"]}, {"telemetry": []}],
    ids=["403", "422 unknown dtc", "422 payload"],
)
def test_rejected_upload_leaves_last_seen_empty(client, session, changes):
    assert send(client, **changes).status_code in (403, 422)
    assert last_seen(session) is None


def get_list(client, role="admin", user_id=1, **params):
    headers = {"Authorization": f"Bearer {create_access_token(user_id, role)}"}
    return client.get(URL, headers=headers, params=params)


@pytest.fixture
def stored_trips(client, session):
    session.execute(update(Vehicle).values(owner_id=7))
    session.add(
        Vehicle(id=2, vin="WVGZZZ1TZ6W000002", make="VW", model="Polo", year=2012, owner_id=8)
    )
    session.add(Device(device_id="ESP2", vehicle_id=2, token_hash=hash_device_token("two")))
    session.commit()
    send(client, dtc_codes=["P0115"])
    send(
        client,
        start_time="2026-11-03T11:00:00Z",
        end_time="2026-11-03T11:00:01Z",
    )
    send(
        client,
        {"X-Device-Token": "two"},
        device_id="ESP2",
        vin=None,
        start_time="2026-11-02T11:00:00Z",
        end_time="2026-11-02T11:00:01Z",
    )


def import_json(client, role="mechanic", headers=None, **changes):
    if headers is None:
        headers = {"Authorization": f"Bearer {create_access_token(1, role)}"}
    payload = json.loads((FIXTURES / "trip_fault_p0115.json").read_text(encoding="utf-8"))
    return client.post(f"{URL}/import", headers=headers, json=payload | changes)


@pytest.mark.parametrize("role", ["mechanic", "admin"])
def test_import_saves_whole_trip(client, session, role):
    response = import_json(client, role)

    assert response.status_code == 201
    body = response.json()
    assert body["duplicate"] is False
    assert body["trip"]["source"] == "import_json"
    assert body["trip"]["vehicle_id"] == 1
    assert body["trip"]["dtc_codes"] == ["P0115"]
    assert count(session, TelemetrySample) == 300
    assert last_seen(session) is None


def test_second_import_returns_stored_trip(client, session):
    first = import_json(client)

    second = import_json(client)

    assert second.status_code == 200
    assert second.json() == first.json() | {"duplicate": True}
    assert count(session, Trip) == 1


def fault_trip():
    return json.loads((FIXTURES / "trip_fault_p0115.json").read_text(encoding="utf-8"))


def test_cut_trip_from_device_does_not_hide_the_full_one(client, session):
    full = fault_trip()
    assert send(client, **full | {"telemetry": full["telemetry"][:1]}).status_code == 422
    assert count(session, TelemetrySample) == 0

    response = import_json(client)

    assert response.status_code == 201
    assert count(session, TelemetrySample) == len(full["telemetry"])


def test_import_of_trip_sent_by_device_keeps_the_original(client, session):
    send(client, **fault_trip())

    response = import_json(client)

    assert response.status_code == 200
    assert response.json()["duplicate"] is True
    assert response.json()["trip"]["source"] == "device"
    assert count(session, Trip) == 1


def test_import_accepts_old_trip_of_revoked_device(client):
    assert import_json(client, device_id="OLD").status_code == 201


@pytest.mark.parametrize(
    ("changes", "status", "field"),
    [
        ({"device_id": "NOPE"}, 422, "device_id"),
        ({"dtc_codes": ["P9999"]}, 422, "dtc_codes[0]"),
        ({"telemetry": []}, 422, "telemetry"),
        ({"device_id": "A\x00B"}, 422, "device_id"),
        ({"start_time": 2026}, 422, "start_time"),
        ({"end_time": "2026-11-02T11:06:45Z"}, 422, "telemetry"),
        ({"end_time": "2026-11-02T11:01:40Z"}, 422, "telemetry"),
        ({"device_id": "FREE"}, 403, None),
        ({"vin": "WVGZZZ1TZ6W999999"}, 403, None),
    ],
    ids=[
        "unknown device",
        "unknown dtc",
        "no samples",
        "nul",
        "number as date",
        "cut file",
        "samples after end",
        "no vehicle",
        "other vin",
    ],
)
def test_rejected_import_saves_nothing(client, session, changes, status, field):
    response = import_json(client, **changes)

    assert response.status_code == status
    if field is not None:
        assert response.json()["errors"][0]["field"] == field
    assert count(session, Trip) == 0


@pytest.mark.parametrize(("end", "status"), [("11:06:34", 201), ("11:06:33", 422)])
def test_last_sample_can_be_5_seconds_after_end_time(client, end, status):
    # ostatnia próbka ma t = 299, czyli 11:06:39
    assert import_json(client, end_time=f"2026-11-02T{end}Z").status_code == status


def test_import_is_forbidden_for_driver(client):
    assert import_json(client, "driver").status_code == 403


@pytest.mark.parametrize("headers", [{}, {"X-Device-Token": "good"}], ids=["none", "device"])
def test_import_without_user_token_gives_401(client, headers):
    assert import_json(client, headers=headers).status_code == 401


CSV_FILE = FIXTURES / "trip_fault_p0115.example.csv"


def import_csv(client, body=None, content_type="text/csv"):
    headers = {
        "Authorization": f"Bearer {create_access_token(1, 'mechanic')}",
        "Content-Type": content_type,
    }
    return client.post(
        f"{URL}/import", headers=headers, content=CSV_FILE.read_bytes() if body is None else body
    )


def csv_body(*rows):
    header = "device_id,vin,start_time,end_time,dtc_codes,t,rpm,speed,coolant_temp,load"
    return "\n".join([header, *rows]).encode()


def csv_row(t=0, device_id="ESP32", vin=VIN, codes="", load="0", start="2026-11-01T11:00:00Z"):
    return f"{device_id},{vin},{start},2026-11-01T11:00:01Z,{codes},{t},800,10,-40,{load}"


@pytest.mark.parametrize("content_type", ["text/csv", "Text/CSV; charset=utf-8"])
def test_csv_import_saves_same_samples_as_json_fixture(client, session, content_type):
    response = import_csv(client, content_type=content_type)

    assert response.status_code == 201
    assert response.json()["trip"]["source"] == "import_csv"
    assert response.json()["trip"]["dtc_codes"] == ["P0115"]
    payload = json.loads((FIXTURES / "trip_fault_p0115.json").read_text(encoding="utf-8"))
    items = get_telemetry(client).json()["items"]
    assert items == payload["telemetry"][:30]


def test_csv_import_of_stored_trip_is_duplicate(client, session):
    assert import_csv(client).status_code == 201

    response = import_csv(client)

    assert response.status_code == 200
    assert response.json()["duplicate"] is True
    assert count(session, TelemetrySample) == 30


def test_example_csv_does_not_block_full_json_trip(client):
    import_csv(client)

    assert import_json(client).status_code == 201


def test_json_import_accepts_bom(client):
    body = b"\xef\xbb\xbf" + (FIXTURES / "trip_healthy.json").read_bytes()

    assert import_csv(client, body, "application/json").status_code == 201


@pytest.mark.parametrize(("rows", "status"), [(26, 201), (25, 422)])
def test_cut_csv_is_rejected(client, session, rows, status):
    lines = CSV_FILE.read_bytes().splitlines(keepends=True)

    response = import_csv(client, b"".join(lines[: rows + 1]))

    assert response.status_code == status
    assert count(session, Trip) == (1 if status == 201 else 0)


@pytest.mark.parametrize(
    ("column", "old", "new"),
    [
        ("device_id", b"ESP32", b"ESP33"),
        ("vin", b"W121203", b"W121204"),
        ("start_time", b"11:01:40Z", b"11:01:41Z"),
        ("end_time", b"11:02:10Z", b"11:02:11Z"),
        ("dtc_codes", b"P0115", b"P0116"),
    ],
)
def test_csv_rows_must_describe_one_trip(client, session, column, old, new):
    head, last = CSV_FILE.read_bytes().rstrip().rsplit(b"\n", 1)

    response = import_csv(client, head + b"\n" + last.replace(old, new))

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == column
    assert response.json()["errors"][0]["code"] == "inconsistent_trip_metadata"
    assert count(session, Trip) == 0


def test_csv_import_reads_many_codes_and_empty_vin(client):
    codes = [entry.code for entry in load_dtc_catalog()][:2]

    response = import_csv(client, csv_body(csv_row(vin="", codes=";".join(codes))))

    assert response.status_code == 201
    assert response.json()["trip"]["dtc_codes"] == sorted(codes)
    assert response.json()["trip"]["vin"] is None


def test_csv_import_reads_file_saved_by_excel(client):
    body = b"\xef\xbb\xbf" + csv_body(csv_row(0), csv_row(1), "").replace(b"\n", b"\r\n")

    response = import_csv(client, body)

    assert response.status_code == 201
    assert response.json()["trip"]["dtc_codes"] == []


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"\xff\xfe",
        b"device_id,vin\nESP32,x",
        csv_body(),
        csv_body(csv_row() + ",1"),
        csv_body("ESP32," + VIN),
        csv_body('"ESP32'),
    ],
    ids=["empty", "not utf-8", "header", "no rows", "long row", "short row", "open quote"],
)
def test_broken_csv_gives_400(client, session, body):
    response = import_csv(client, body)

    assert response.status_code == 400
    assert response.headers["content-type"] == "application/problem+json"
    assert count(session, Trip) == 0


@pytest.mark.parametrize(
    ("rows", "field"),
    [
        ([csv_row(0), csv_row(1, load="101")], "telemetry[1].load"),
        ([csv_row(0, load="")], "telemetry[0].load"),
        ([csv_row(0), csv_row(2)], "telemetry"),
        ([csv_row(0), csv_row(1, device_id="FREE")], "device_id"),
        ([csv_row(0, device_id="NOPE")], "device_id"),
        ([csv_row(0, start="2026")], "start_time"),
        ([csv_row(0, start="46327.4583")], "start_time"),
    ],
    ids=[
        "bad value",
        "empty value",
        "gap in t",
        "two trips",
        "unknown device",
        "year only",
        "excel date",
    ],
)
def test_invalid_csv_values_give_422(client, session, rows, field):
    response = import_csv(client, csv_body(*rows))

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == field
    assert count(session, Trip) == 0


@pytest.mark.parametrize("body", [b"", b"{", CSV_FILE.read_bytes()], ids=["empty", "cut", "csv"])
def test_broken_json_gives_400(client, body):
    response = import_csv(client, body, "application/json; charset=utf-8")

    assert response.status_code == 400
    assert response.headers["content-type"] == "application/problem+json"


@pytest.mark.parametrize("content_type", ["", "text/plain", "multipart/form-data; boundary=x"])
def test_unsupported_content_type_gives_415(client, session, content_type):
    response = import_csv(client, content_type=content_type)

    assert response.status_code == 415
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json() == {
        "status": 415,
        "instance": f"{URL}/import",
        "type": "about:blank",
        "title": "Unsupported Media Type",
        "detail": "Content-Type must be application/json or text/csv.",
    }
    assert count(session, Trip) == 0


def test_import_without_content_type_gives_415(client):
    headers = {"Authorization": f"Bearer {create_access_token(1, 'mechanic')}"}

    response = client.post(f"{URL}/import", headers=headers, content=CSV_FILE.read_bytes())

    assert response.status_code == 415


def days(response):
    return [item["start_time"][8:10] for item in response.json()["items"]]


@pytest.mark.parametrize(
    ("role", "user_id", "expected"),
    [
        ("admin", 1, ["03", "02", "01"]),
        ("mechanic", 1, ["03", "02", "01"]),
        ("driver", 7, ["03", "01"]),
        ("driver", 8, ["02"]),
        ("driver", 9, []),
    ],
)
def test_list_is_newest_first_and_scoped_by_role(client, stored_trips, role, user_id, expected):
    response = get_list(client, role, user_id)

    assert response.status_code == 200
    assert days(response) == expected
    assert response.json()["total"] == len(expected)


def test_list_returns_dtc_codes_of_each_trip(client, stored_trips):
    items = get_list(client).json()["items"]

    assert [item["dtc_codes"] for item in items] == [[], [], ["P0115"]]


def test_list_is_paginated(client, stored_trips):
    response = get_list(client, limit=1, offset=1)

    assert days(response) == ["02"]
    assert response.json()["total"] == 3


@pytest.mark.parametrize(
    ("role", "user_id", "vehicle_id", "expected"),
    [("admin", 1, 2, ["02"]), ("driver", 7, 1, ["03", "01"]), ("driver", 7, 2, [])],
    ids=["admin", "driver own", "driver foreign"],
)
def test_list_filters_by_vehicle(client, stored_trips, role, user_id, vehicle_id, expected):
    assert days(get_list(client, role, user_id, vehicle_id=vehicle_id)) == expected


def test_trips_with_equal_start_are_sorted_by_id(client, session):
    session.add(Device(device_id="ESP2", vehicle_id=1, token_hash=hash_device_token("two")))
    session.commit()
    send(client)
    send(client, {"X-Device-Token": "two"}, device_id="ESP2")

    body = get_list(client).json()

    assert [item["id"] for item in body["items"]] == [2, 1]
    assert (body["limit"], body["offset"]) == (50, 0)


@pytest.mark.parametrize(
    "params",
    [{"limit": 0}, {"limit": 201}, {"offset": -1}, {"offset": 2**63}, {"vehicle_id": 0}],
)
def test_list_rejects_bad_params(client, params):
    assert get_list(client, **params).status_code == 422


def test_list_without_token_gives_401(client):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers={"X-Device-Token": "good"}).status_code == 401


def get_one(client, trip_id, role="admin", user_id=1):
    headers = {"Authorization": f"Bearer {create_access_token(user_id, role)}"}
    return client.get(f"{URL}/{trip_id}", headers=headers)


@pytest.mark.parametrize(("role", "user_id"), [("admin", 1), ("mechanic", 1), ("driver", 7)])
def test_get_trip_returns_it_with_dtc_codes(client, stored_trips, role, user_id):
    response = get_one(client, 1, role, user_id)

    assert response.status_code == 200
    assert response.json()["id"] == 1
    assert response.json()["dtc_codes"] == ["P0115"]


def test_get_trip_hides_foreign_trip_like_a_missing_one(client, stored_trips):
    foreign = get_one(client, 1, "driver", 8)
    missing = get_one(client, 999, "driver", 8)

    assert foreign.status_code == missing.status_code == 404
    assert foreign.json()["detail"] == "Trip 1 does not exist."
    assert missing.json()["detail"] == "Trip 999 does not exist."


@pytest.mark.parametrize("trip_id", [0, 2**53, 2**63, -(2**63) - 1])
def test_trip_id_out_of_range_gives_422(client, trip_id):
    assert get_one(client, trip_id).status_code == 422
    assert get_telemetry(client, trip_id).status_code == 422


def test_get_trip_without_vehicle_is_hidden_from_driver(client, session, stored_trips):
    session.execute(update(Trip).values(vehicle_id=None))
    session.commit()

    assert get_one(client, 1, "driver", 7).status_code == 404
    assert get_one(client, 1, "mechanic").status_code == 200


def test_get_trip_without_token_gives_401(client):
    assert client.get(f"{URL}/1").status_code == 401


def get_telemetry(client, trip_id=1, role="admin", user_id=1, **params):
    headers = {"Authorization": f"Bearer {create_access_token(user_id, role)}"}
    return client.get(f"{URL}/{trip_id}/telemetry", headers=headers, params=params)


@pytest.fixture
def ten_samples(client, session):
    session.execute(update(Vehicle).values(owner_id=7))
    session.commit()
    response = send(
        client,
        end_time="2026-11-01T11:00:09Z",
        telemetry=[
            {"t": t, "rpm": 800 + t, "speed": t, "coolant_temp": 42, "load": 10} for t in range(10)
        ],
    )
    assert response.status_code == 201


@pytest.mark.parametrize(
    ("params", "times"),
    [
        ({}, list(range(10))),
        ({"downsample": 3}, [0, 3, 6, 9]),
        ({"downsample": 10**30}, [0]),
        ({"max_points": 4}, [0, 3, 6, 9]),
        ({"max_points": 3}, [0, 4, 8]),
        ({"max_points": 1}, [0]),
        ({"max_points": 100}, list(range(10))),
    ],
)
def test_telemetry_is_downsampled(client, ten_samples, params, times):
    response = get_telemetry(client, **params)

    assert response.status_code == 200
    assert response.json()["total"] == 10
    assert [item["t"] for item in response.json()["items"]] == times


def test_telemetry_returns_all_fields_to_the_owner(client, ten_samples):
    body = get_telemetry(client, role="driver", user_id=7).json()

    assert body["trip_id"] == 1
    assert body["items"][1] == {"t": 1, "rpm": 801, "speed": 1, "coolant_temp": 42, "load": 10}


@pytest.mark.parametrize(
    "params",
    [{"downsample": 0}, {"max_points": 0}, {"downsample": 2, "max_points": 2}],
)
def test_telemetry_rejects_bad_params(client, ten_samples, params):
    assert get_telemetry(client, **params).status_code == 422


@pytest.mark.parametrize(("trip_id", "role", "user_id"), [(1, "driver", 8), (999, "admin", 1)])
def test_telemetry_of_foreign_or_missing_trip_gives_404(
    client, ten_samples, trip_id, role, user_id
):
    assert get_telemetry(client, trip_id, role, user_id).status_code == 404


def test_telemetry_without_token_gives_401(client):
    assert client.get(f"{URL}/1/telemetry").status_code == 401


@pytest.mark.parametrize(
    ("trip_id", "role", "user_id", "detail"),
    [
        (1, "driver", 7, "Trip 1 has no health report yet."),
        (1, "mechanic", 1, "Trip 1 has no health report yet."),
        (1, "driver", 8, "Trip 1 does not exist."),
        (999, "admin", 1, "Trip 999 does not exist."),
    ],
)
def test_health_gives_404(client, ten_samples, trip_id, role, user_id, detail):
    headers = {"Authorization": f"Bearer {create_access_token(user_id, role)}"}

    response = client.get(f"{URL}/{trip_id}/health", headers=headers)

    assert response.status_code == 404
    assert response.json()["detail"] == detail


def test_health_without_token_gives_401(client):
    assert client.get(f"{URL}/1/health").status_code == 401


@pytest.mark.parametrize("value", [True, False, "45", 2.5])
def test_telemetry_requires_json_integers(client, value):
    sample = {"t": 0, "rpm": value, "speed": 0, "coolant_temp": 42, "load": 0}
    assert send(client, telemetry=[sample]).status_code == 422


def test_device_checks_duration(client):
    response = send(client, end_time="2026-11-01T12:00:00Z")
    assert response.status_code == 422
    assert response.json()["errors"][0]["code"] == "duration_mismatch"


def test_duplicate_with_changed_rpm(client):
    assert send(client).status_code == 201
    sample = {"t": 0, "rpm": 12, "speed": 0, "coolant_temp": 42, "load": 0}
    assert send(client, telemetry=[sample]).status_code == 409
    assert send(client).status_code == 200


def test_readiness_without_all_tables(client):
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 503
