"""initial schema

Revision ID: 6402182ae579
Revises:
Create Date: 2026-12-06 20:45:25.252807
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "6402182ae579"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "dtc_catalog",
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("description_pl", sa.Text(), nullable=False),
        sa.Column("severity", sa.Text(), nullable=False),
        sa.Column("driver_advice", sa.Text(), nullable=False),
        sa.Column("mechanic_advice", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "severity IN ('critical', 'moderate', 'info')", name=op.f("check_dtc_catalog_severity")
        ),
        sa.PrimaryKeyConstraint("code", name=op.f("primary_key_dtc_catalog")),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="active", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role IN ('driver', 'mechanic', 'admin')", name=op.f("check_users_role")
        ),
        sa.CheckConstraint("status IN ('active', 'disabled')", name=op.f("check_users_status")),
        sa.CheckConstraint("email = lower(email)", name=op.f("check_users_email_lowercase")),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_users")),
        sa.UniqueConstraint("email", name=op.f("unique_users_email")),
    )
    op.create_table(
        "vehicles",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("vin", sa.Text(), nullable=False),
        sa.Column("make", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("owner_id", sa.BigInteger(), nullable=True),
        sa.Column("status", sa.Text(), server_default="active", nullable=False),
        sa.CheckConstraint("status IN ('active', 'inactive')", name=op.f("check_vehicles_status")),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("foreign_key_vehicles_owner_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_vehicles")),
        sa.UniqueConstraint("vin", name=op.f("unique_vehicles_vin")),
    )
    op.create_table(
        "devices",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("device_id", sa.Text(), nullable=False),
        sa.Column("vehicle_id", sa.BigInteger(), nullable=True),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("status", sa.Text(), server_default="active", nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('active', 'revoked')", name=op.f("check_devices_status")),
        sa.CheckConstraint(
            "octet_length(token_hash) = 32", name=op.f("check_devices_token_hash_length")
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
            name=op.f("foreign_key_devices_vehicle_id_vehicles"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_devices")),
        sa.UniqueConstraint("device_id", name=op.f("unique_devices_device_id")),
        sa.UniqueConstraint("token_hash", name=op.f("unique_devices_token_hash")),
    )
    op.create_index(op.f("index_devices_vehicle_id"), "devices", ["vehicle_id"], unique=False)
    op.create_table(
        "trips",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("device_id", sa.Text(), nullable=False),
        sa.Column("vehicle_id", sa.BigInteger(), nullable=True),
        sa.Column("vin", sa.Text(), nullable=True),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "source IN ('device', 'import_json', 'import_csv')", name=op.f("check_trips_source")
        ),
        sa.CheckConstraint(
            "end_time >= start_time", name=op.f("check_trips_end_time_not_before_start_time")
        ),
        sa.ForeignKeyConstraint(
            ["device_id"],
            ["devices.device_id"],
            name=op.f("foreign_key_trips_device_id_devices"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
            name=op.f("foreign_key_trips_vehicle_id_vehicles"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_trips")),
        sa.UniqueConstraint(
            "device_id", "start_time", name=op.f("unique_trips_device_id_start_time")
        ),
    )
    op.create_index(
        "index_trips_vehicle_id_start_time",
        "trips",
        ["vehicle_id", sa.literal_column("start_time DESC")],
        unique=False,
    )
    op.create_table(
        "health_reports",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("trip_id", sa.BigInteger(), nullable=False),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.Column(
            "penalties",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            server_default=sa.text("'[]'"),
            nullable=False,
        ),
        sa.Column(
            "anomalies",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            server_default=sa.text("'[]'"),
            nullable=False,
        ),
        sa.Column("model_version", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("score BETWEEN 0 AND 100", name=op.f("check_health_reports_score")),
        sa.ForeignKeyConstraint(
            ["trip_id"],
            ["trips.id"],
            name=op.f("foreign_key_health_reports_trip_id_trips"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_health_reports")),
        sa.UniqueConstraint("trip_id", name=op.f("unique_health_reports_trip_id")),
    )
    op.create_table(
        "telemetry_samples",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("trip_id", sa.BigInteger(), nullable=False),
        sa.Column("t", sa.Integer(), nullable=False),
        sa.Column("rpm", sa.Numeric(), nullable=False),
        sa.Column("speed", sa.Numeric(), nullable=False),
        sa.Column("coolant_temp", sa.Numeric(), nullable=False),
        sa.Column("load", sa.Numeric(), nullable=False),
        sa.ForeignKeyConstraint(
            ["trip_id"],
            ["trips.id"],
            name=op.f("foreign_key_telemetry_samples_trip_id_trips"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("primary_key_telemetry_samples")),
        sa.UniqueConstraint("trip_id", "t", name=op.f("unique_telemetry_samples_trip_id_t")),
    )
    op.create_table(
        "trip_dtc",
        sa.Column("trip_id", sa.BigInteger(), nullable=False),
        sa.Column("dtc_code", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["dtc_code"],
            ["dtc_catalog.code"],
            name=op.f("foreign_key_trip_dtc_dtc_code_dtc_catalog"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["trip_id"],
            ["trips.id"],
            name=op.f("foreign_key_trip_dtc_trip_id_trips"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("trip_id", "dtc_code", name=op.f("primary_key_trip_dtc")),
    )
    op.create_index(op.f("index_trip_dtc_dtc_code"), "trip_dtc", ["dtc_code"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("index_trip_dtc_dtc_code"), table_name="trip_dtc")
    op.drop_table("trip_dtc")
    op.drop_table("telemetry_samples")
    op.drop_table("health_reports")
    op.drop_index("index_trips_vehicle_id_start_time", table_name="trips")
    op.drop_table("trips")
    op.drop_index(op.f("index_devices_vehicle_id"), table_name="devices")
    op.drop_table("devices")
    op.drop_table("vehicles")
    op.drop_table("users")
    op.drop_table("dtc_catalog")
