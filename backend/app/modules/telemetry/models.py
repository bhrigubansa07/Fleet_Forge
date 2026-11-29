import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Float,
    Integer,
    DateTime,
    Index,
    Uuid,
    JSON,
    UniqueConstraint,
)
from app.core.database import Base


class TelemetryEvent(Base):
    """
    Append-only time-series record of vehicle kinematic and sensor state.
    Designed for PostgreSQL / Supabase storage under table `telemetry_events`.
    """
    __tablename__ = "telemetry_events"

    # UUID primary key
    id = Column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
        nullable=False,
    )

    # Ingestion source UUID for deduplication & distributed tracing
    event_id = Column(Uuid, nullable=False, index=True)

    # Natural vehicle business code (e.g. FF-104)
    vehicle_id = Column(String(30), nullable=False, index=True)

    # Sensor reading timestamp (UTC)
    timestamp = Column(DateTime(timezone=True), nullable=False, index=True)

    # Spatial and Kinematic Measurements
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    speed_kmh = Column(Float, nullable=False)
    heading = Column(Float, nullable=False)

    # Vehicle Sensor Readings
    battery_soc = Column(Float, nullable=True)
    fuel_level = Column(Float, nullable=True)
    engine_temperature_c = Column(Float, nullable=True)
    tire_pressure_psi = Column(Float, nullable=True)

    # Expanded Condense / Telemetry Sensor Metrics
    tyre_pressure_front_psi = Column(Float, nullable=True)
    tyre_pressure_rear_psi = Column(Float, nullable=True)
    fuel_consumption_lph = Column(Float, nullable=True)
    odometer_km = Column(Float, nullable=True)
    trip_distance_km = Column(Float, nullable=True)
    coolant_temp_c = Column(Float, nullable=True)
    engine_rpm = Column(Integer, nullable=True)
    battery_voltage = Column(Float, nullable=True)

    # Condense Stream Pipeline Scoring
    anomaly_score = Column(Float, nullable=False, default=0.0)

    # CAN-Bus / Diagnostic Telemetry Payload
    raw_payload = Column(JSON, nullable=False, default=dict)

    # Telemetry Origin
    source = Column(String(50), nullable=False, default="simulated-edge")

    # DB persistence timestamp
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_telemetry_vehicle_time", "vehicle_id", "timestamp"),
        UniqueConstraint("event_id", name="uq_telemetry_event_id"),
        UniqueConstraint("vehicle_id", "timestamp", name="uq_telemetry_vehicle_timestamp"),
    )
