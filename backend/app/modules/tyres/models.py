import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    Index,
    String,
    Uuid,
)
from app.core.database import Base


class TyreRecord(Base):
    """Time-series record of axle-level tyre pressures and temperatures."""
    __tablename__ = "tyre_records"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    vehicle_id = Column(String(50), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    pressure_front_psi = Column(Float, nullable=False)
    pressure_rear_psi = Column(Float, nullable=False)
    temperature_c = Column(Float, nullable=True)
    odometer_km = Column(Float, nullable=True)
    is_anomaly = Column(Boolean, nullable=False, default=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_tyre_records_vehicle_time", "vehicle_id", "timestamp"),
    )

    def __init__(self, **kwargs):
        if "created_at" not in kwargs or kwargs["created_at"] is None:
            kwargs["created_at"] = datetime.now(timezone.utc)
        if "id" not in kwargs or kwargs["id"] is None:
            kwargs["id"] = uuid.uuid4()
        super().__init__(**kwargs)


class TyreAlert(Base):
    """Puncture, deflation, imbalance, or threshold breach alert."""
    __tablename__ = "tyre_alerts"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    vehicle_id = Column(String(50), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False)
    alert_type = Column(String(50), nullable=False)  # RAPID_DEFLATION, LOW_PRESSURE, HIGH_PRESSURE, PRESSURE_IMBALANCE
    axle = Column(String(20), nullable=False)  # FRONT, REAR, ALL
    measured_value = Column(Float, nullable=False)
    threshold_value = Column(Float, nullable=False)
    severity = Column(String(20), nullable=False)  # WARNING, CRITICAL
    status = Column(String(20), nullable=False, default="ACTIVE")  # ACTIVE, ACKNOWLEDGED, RESOLVED
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_tyre_alerts_vehicle_status", "vehicle_id", "status"),
    )

    def __init__(self, **kwargs):
        if "created_at" not in kwargs or kwargs["created_at"] is None:
            kwargs["created_at"] = datetime.now(timezone.utc)
        if "id" not in kwargs or kwargs["id"] is None:
            kwargs["id"] = uuid.uuid4()
        super().__init__(**kwargs)


class TyreWearEstimate(Base):
    """Cumulative tread depth and wear percentage estimate per vehicle."""
    __tablename__ = "tyre_wear_estimates"

    vehicle_id = Column(String(50), primary_key=True, nullable=False)
    estimated_tread_depth_mm = Column(Float, nullable=False, default=8.0)
    wear_percentage = Column(Float, nullable=False, default=0.0)
    last_service_odometer_km = Column(Float, nullable=False, default=0.0)
    projected_replacement_date = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __init__(self, **kwargs):
        if "updated_at" not in kwargs or kwargs["updated_at"] is None:
            kwargs["updated_at"] = datetime.now(timezone.utc)
        super().__init__(**kwargs)
