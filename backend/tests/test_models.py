# pytest backend/tests/test_models.py -v

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateColumn

import app.models
from app.db.base import Base

TABLES = Base.metadata.tables

EXPECTED_COLUMNS = {
    "users": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "email TEXT NOT NULL",
        "password_hash TEXT NOT NULL",
        "role TEXT NOT NULL",
        "status TEXT DEFAULT 'active' NOT NULL",
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL",
    ],
    "vehicles": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "vin TEXT NOT NULL",
        "make TEXT NOT NULL",
        "model TEXT NOT NULL",
        "year INTEGER NOT NULL",
        "owner_id BIGINT",
        "status TEXT DEFAULT 'active' NOT NULL",
    ],
    "devices": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "device_id TEXT NOT NULL",
        "vehicle_id BIGINT",
        "token_hash BYTEA NOT NULL",
        "status TEXT DEFAULT 'active' NOT NULL",
        "last_seen_at TIMESTAMP WITH TIME ZONE",
    ],
    "trips": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "device_id TEXT NOT NULL",
        "vehicle_id BIGINT",
        "vin TEXT",
        "start_time TIMESTAMP WITH TIME ZONE NOT NULL",
        "end_time TIMESTAMP WITH TIME ZONE NOT NULL",
        "source TEXT NOT NULL",
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL",
    ],
    "telemetry_samples": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "trip_id BIGINT NOT NULL",
        "t INTEGER NOT NULL",
        "rpm NUMERIC NOT NULL",
        "speed NUMERIC NOT NULL",
        "coolant_temp NUMERIC NOT NULL",
        "load NUMERIC NOT NULL",
    ],
    "dtc_catalog": [
        "code TEXT NOT NULL",
        "description_pl TEXT NOT NULL",
        "severity TEXT NOT NULL",
        "driver_advice TEXT NOT NULL",
        "mechanic_advice TEXT NOT NULL",
    ],
    "trip_dtc": [
        "trip_id BIGINT NOT NULL",
        "dtc_code TEXT NOT NULL",
    ],
    "health_reports": [
        "id BIGINT GENERATED ALWAYS AS IDENTITY",
        "trip_id BIGINT NOT NULL",
        "score SMALLINT NOT NULL",
        "penalties JSONB DEFAULT '[]' NOT NULL",
        "anomalies JSONB DEFAULT '[]' NOT NULL",
        "model_version TEXT NOT NULL",
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL",
    ],
}


def column_sql(column) -> str:
    return str(CreateColumn(column).compile(dialect=postgresql.dialect()))


def test_all_tables_exist():
    assert set(TABLES) == set(EXPECTED_COLUMNS)


@pytest.mark.parametrize("table_name", EXPECTED_COLUMNS)
def test_columns(table_name):
    columns = [column_sql(column) for column in TABLES[table_name].columns]

    assert columns == EXPECTED_COLUMNS[table_name]


@pytest.mark.parametrize(
    ("table_name", "key_columns"),
    [
        ("users", ["id"]),
        ("vehicles", ["id"]),
        ("devices", ["id"]),
        ("trips", ["id"]),
        ("telemetry_samples", ["id"]),
        ("dtc_catalog", ["code"]),
        ("trip_dtc", ["trip_id", "dtc_code"]),
        ("health_reports", ["id"]),
    ],
)
def test_primary_key(table_name, key_columns):
    primary_key = TABLES[table_name].primary_key

    assert primary_key.name == f"primary_key_{table_name}"
    assert primary_key.columns.keys() == key_columns


@pytest.mark.parametrize("column_name", ["penalties", "anomalies"])
def test_none_is_not_saved_as_json_null(column_name):
    assert TABLES["health_reports"].columns[column_name].type.none_as_null
