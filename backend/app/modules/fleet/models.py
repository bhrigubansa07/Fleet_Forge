import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Float,
    DateTime,
    Enum as SQLEnum,
    Index,
    Uuid,
)
from app.core.database import Base
from app.modules.fleet.schemas import VehicleStatus


class Vehicle(Base):
    """
    Authoritative registry of physical and simulated vehicle assets.
    Designed for PostgreSQL / Supabase storage under table `vehicles`.
    """
    __tablename__ = "vehicles"

    # UUID primary key separate from natural vehicle_id
    id = Column(
        Uuid,
        primary_key=True,
        default=uuid.uuid4,
        nullable=False,
    )
    vehicle_id = Column(String(30), unique=True, nullable=False, index=True)
    vehicle_type = Column(String(50), nullable=False)
    registration_number = Column(String(50), unique=True, nullable=False, index=True)
    make = Column(String(50), nullable=False)
    model = Column(String(50), nullable=False)
    status = Column(
        SQLEnum(VehicleStatus, native_enum=False, length=20),
        nullable=False,
        default=VehicleStatus.IDLE,
        index=True,
    )
    current_speed = Column(Float, nullable=False, default=0.0)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    heading = Column(Float, nullable=False, default=0.0)
    assigned_driver = Column(String(100), nullable=True)
    assigned_delivery = Column(String(100), nullable=True)
    last_telemetry_timestamp = Column(
        DateTime(timezone=True),
        nullable=True,
        index=True,
    )
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_vehicles_coords", "latitude", "longitude"),
        Index("idx_vehicles_status_speed", "status", "current_speed"),
    )
