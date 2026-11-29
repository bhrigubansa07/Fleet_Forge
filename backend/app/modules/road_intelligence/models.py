import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Float,
    Integer,
    DateTime,
    Text,
    UniqueConstraint,
    Index,
    Uuid,
    JSON,
)

from app.core.database import Base


class RoadIncident(Base):
    """
    Authoritative persistence model for external road traffic incidents.
    Deduplicated by (provider, provider_incident_id).
    """

    __tablename__ = "road_incidents"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    provider = Column(String(50), nullable=False)
    provider_incident_id = Column(String(100), nullable=False)
    incident_type = Column(String(50), nullable=False)
    severity = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, default="ACTIVE")
    original_category = Column(String(50), nullable=False)
    description = Column(Text, nullable=False)
    geometry = Column(JSON, nullable=False)
    affected_road_numbers = Column(JSON, nullable=False, default=list)
    delay_seconds = Column(Integer, nullable=True)
    length_meters = Column(Float, nullable=True)
    magnitude_of_delay = Column(String(30), nullable=True)
    start_time = Column(DateTime(timezone=True), nullable=True)
    end_time = Column(DateTime(timezone=True), nullable=True)
    last_report_time = Column(DateTime(timezone=True), nullable=True)
    data_freshness = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    confidence = Column(Float, nullable=True, default=1.0)
    missed_poll_cycles = Column(Integer, nullable=False, default=0)
    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    __table_args__ = (
        UniqueConstraint(
            "provider", "provider_incident_id", name="uq_road_incidents_provider_id"
        ),
        Index("idx_road_incidents_status", "status"),
        Index("idx_road_incidents_type", "incident_type"),
        Index("idx_road_incidents_freshness", "data_freshness"),
        Index("idx_road_incidents_provider", "provider", "provider_incident_id"),
    )

