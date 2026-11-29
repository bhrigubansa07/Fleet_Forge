import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    Index,
    Integer,
    String,
    Uuid,
)
from app.core.database import Base


class FuelRecord(Base):
    """Time-series record of fuel level and consumption for a vehicle."""
    __tablename__ = "fuel_records"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    vehicle_id = Column(String(50), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    fuel_level_pct = Column(Float, nullable=False)
    fuel_consumption_lph = Column(Float, nullable=True)
    fuel_remaining_litres = Column(Float, nullable=True)
    odometer_km = Column(Float, nullable=True)
    is_anomaly = Column(Boolean, nullable=False, default=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_fuel_records_vehicle_time", "vehicle_id", "timestamp"),
    )

    def __init__(self, **kwargs):
        if "created_at" not in kwargs or kwargs["created_at"] is None:
            kwargs["created_at"] = datetime.now(timezone.utc)
        if "id" not in kwargs or kwargs["id"] is None:
            kwargs["id"] = uuid.uuid4()
        super().__init__(**kwargs)


class RefuellingEvent(Base):
    """Logged refuelling event when a significant fuel increase is verified."""
    __tablename__ = "refuelling_events"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    vehicle_id = Column(String(50), nullable=False, index=True)
    start_time = Column(DateTime(timezone=True), nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=False)
    start_level_pct = Column(Float, nullable=False)
    end_level_pct = Column(Float, nullable=False)
    litres_added = Column(Float, nullable=False)
    estimated_cost_usd = Column(Float, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_refuel_vehicle_start", "vehicle_id", "start_time"),
    )

    def __init__(self, **kwargs):
        if "created_at" not in kwargs or kwargs["created_at"] is None:
            kwargs["created_at"] = datetime.now(timezone.utc)
        if "id" not in kwargs or kwargs["id"] is None:
            kwargs["id"] = uuid.uuid4()
        super().__init__(**kwargs)


class FuelTheftAlert(Base):
    """Critical alert triggered upon rapid abnormal fuel drop while idle/parked."""
    __tablename__ = "fuel_theft_alerts"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    vehicle_id = Column(String(50), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    drop_percentage = Column(Float, nullable=False)
    time_window_seconds = Column(Integer, nullable=False)
    severity = Column(String(20), nullable=False, default="CRITICAL")
    is_engine_running = Column(Boolean, nullable=False, default=False)
    resolved = Column(Boolean, nullable=False, default=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_fuel_theft_vehicle_time", "vehicle_id", "timestamp"),
    )

    def __init__(self, **kwargs):
        if "created_at" not in kwargs or kwargs["created_at"] is None:
            kwargs["created_at"] = datetime.now(timezone.utc)
        if "id" not in kwargs or kwargs["id"] is None:
            kwargs["id"] = uuid.uuid4()
        super().__init__(**kwargs)
