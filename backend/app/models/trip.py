from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Identity,
    Index,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (
        UniqueConstraint("device_id", "start_time"),
        CheckConstraint("end_time >= start_time", name="end_time_not_before_start_time"),
        CheckConstraint("source IN ('device', 'import_json', 'import_csv')", name="source"),
        Index("index_trips_vehicle_id_start_time", "vehicle_id", text("start_time DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    # tekstowy identyfikator urządzenia, to NIE jest devices.id
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.device_id", ondelete="RESTRICT"))
    vehicle_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("vehicles.id", ondelete="RESTRICT")
    )
    vin: Mapped[str | None]
    start_time: Mapped[datetime]
    end_time: Mapped[datetime]
    source: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class TelemetrySample(Base):
    __tablename__ = "telemetry_samples"
    __table_args__ = (UniqueConstraint("trip_id", "t"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    trip_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("trips.id", ondelete="CASCADE"))
    t: Mapped[int]
    rpm: Mapped[Decimal]
    speed: Mapped[Decimal]
    coolant_temp: Mapped[Decimal]
    load: Mapped[Decimal]
