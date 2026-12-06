# pytest backend/tests/test_models.py -v

import pytest
from sqlalchemy import CheckConstraint, ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateColumn, CreateIndex

from app.models import User

TABLES = User.metadata.tables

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


def constraints_of_type(constraint_type):
    return [
        constraint
        for table in TABLES.values()
        for constraint in table.constraints
        if isinstance(constraint, constraint_type)
    ]


def test_unique_constraints():
    assert {constraint.name for constraint in constraints_of_type(UniqueConstraint)} == {
        "unique_users_email",
        "unique_vehicles_vin",
        "unique_devices_device_id",
        "unique_devices_token_hash",
        "unique_trips_device_id_start_time",
        "unique_telemetry_samples_trip_id_t",
        "unique_health_reports_trip_id",
    }


def test_check_constraints():
    checks = {
        constraint.name: str(constraint.sqltext)
        for constraint in constraints_of_type(CheckConstraint)
    }

    assert checks == {
        "check_users_email_lowercase": "email = lower(email)",
        "check_users_role": "role IN ('driver', 'mechanic', 'admin')",
        "check_users_status": "status IN ('active', 'disabled')",
        "check_vehicles_status": "status IN ('active', 'inactive')",
        "check_devices_status": "status IN ('active', 'revoked')",
        "check_devices_token_hash_length": "octet_length(token_hash) = 32",
        "check_trips_end_time_not_before_start_time": "end_time >= start_time",
        "check_trips_source": "source IN ('device', 'import_json', 'import_csv')",
        "check_dtc_catalog_severity": "severity IN ('critical', 'moderate', 'info')",
        "check_health_reports_score": "score BETWEEN 0 AND 100",
    }


def test_foreign_keys():
    foreign_keys = {
        constraint.name: (constraint.elements[0].target_fullname, constraint.ondelete)
        for constraint in constraints_of_type(ForeignKeyConstraint)
    }

    assert foreign_keys == {
        "foreign_key_vehicles_owner_id_users": ("users.id", "RESTRICT"),
        "foreign_key_devices_vehicle_id_vehicles": ("vehicles.id", "RESTRICT"),
        "foreign_key_trips_device_id_devices": ("devices.device_id", "RESTRICT"),
        "foreign_key_trips_vehicle_id_vehicles": ("vehicles.id", "RESTRICT"),
        "foreign_key_telemetry_samples_trip_id_trips": ("trips.id", "CASCADE"),
        "foreign_key_trip_dtc_trip_id_trips": ("trips.id", "CASCADE"),
        "foreign_key_trip_dtc_dtc_code_dtc_catalog": ("dtc_catalog.code", "RESTRICT"),
        "foreign_key_health_reports_trip_id_trips": ("trips.id", "CASCADE"),
    }


def test_indexes():
    indexes = {
        str(CreateIndex(index).compile(dialect=postgresql.dialect()))
        for table in TABLES.values()
        for index in table.indexes
    }

    assert indexes == {
        "CREATE INDEX index_devices_vehicle_id ON devices (vehicle_id)",
        "CREATE INDEX index_trips_vehicle_id_start_time ON trips (vehicle_id, start_time DESC)",
        "CREATE INDEX index_trip_dtc_dtc_code ON trip_dtc (dtc_code)",
    }


@pytest.mark.parametrize("column_name", ["penalties", "anomalies"])
def test_none_is_not_saved_as_json_null(column_name):
    assert TABLES["health_reports"].columns[column_name].type.none_as_null
