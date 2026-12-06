from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, CheckConstraint, Identity, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (
        UniqueConstraint("device_id", "start_time"),
        CheckConstraint("end_time >= start_time", name="end_time_not_before_start_time"),
        CheckConstraint("source IN ('device', 'import_json', 'import_csv')", name="source"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    device_id: Mapped[str]  # tekstowy identyfikator urządzenia, to NIE jest devices.id
    vehicle_id: Mapped[int | None] = mapped_column(BigInteger)
    vin: Mapped[str | None]
    start_time: Mapped[datetime]
    end_time: Mapped[datetime]
    source: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TelemetrySample(Base):
    __tablename__ = "telemetry_samples"
    __table_args__ = (UniqueConstraint("trip_id", "t"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    trip_id: Mapped[int] = mapped_column(BigInteger)
    t: Mapped[int]
    rpm: Mapped[Decimal]
    speed: Mapped[Decimal]
    coolant_temp: Mapped[Decimal]
    load: Mapped[Decimal]
