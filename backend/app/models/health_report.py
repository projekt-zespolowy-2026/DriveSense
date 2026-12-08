from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, SmallInteger, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class HealthReport(Base):
    __tablename__ = "health_reports"
    __table_args__ = (CheckConstraint("score BETWEEN 0 AND 100", name="score"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    trip_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("trips.id", ondelete="CASCADE"), unique=True
    )
    score: Mapped[int] = mapped_column(SmallInteger)
    penalties: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB(none_as_null=True), server_default=text("'[]'")
    )
    anomalies: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB(none_as_null=True), server_default=text("'[]'")
    )
    model_version: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
