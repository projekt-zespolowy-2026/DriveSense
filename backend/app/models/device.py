from datetime import datetime

from sqlalchemy import BigInteger, Identity
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    device_id: Mapped[str]
    vehicle_id: Mapped[int | None] = mapped_column(BigInteger)
    token_hash: Mapped[bytes]
    status: Mapped[str] = mapped_column(server_default="active")
    last_seen_at: Mapped[datetime | None]
