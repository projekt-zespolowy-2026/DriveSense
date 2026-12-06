from sqlalchemy import BigInteger, CheckConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DtcCatalog(Base):
    __tablename__ = "dtc_catalog"
    __table_args__ = (
        CheckConstraint("severity IN ('critical', 'moderate', 'info')", name="severity"),
    )

    code: Mapped[str] = mapped_column(primary_key=True)
    description_pl: Mapped[str]
    severity: Mapped[str]
    driver_advice: Mapped[str]
    mechanic_advice: Mapped[str]


class TripDtc(Base):
    __tablename__ = "trip_dtc"

    trip_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    dtc_code: Mapped[str] = mapped_column(primary_key=True)
