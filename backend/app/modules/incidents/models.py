import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Float,
    Integer,
    DateTime,
    Text,
    Index,
    Uuid,
    JSON,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


class Incident(Base):
    """
    Authoritative persistence model for FleetForge mobility hazards and incidents.
    Tracks lifecycle, severity, location geometry, provider source, and resolution state.
    """

    __tablename__ = "incidents"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    incident_type = Column(String(50), nullable=False)
    severity = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, default="ACTIVE")
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    location = Column(JSON, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    radius_meters = Column(Float, nullable=False, default=100.0)
    affected_roads = Column(JSON, nullable=False, default=list)
    source = Column(String(50), nullable=False, default="manual")
    provider_incident_id = Column(String(100), nullable=True)
    event_id = Column(Uuid, nullable=True, unique=True)
    cleared_event_id = Column(Uuid, nullable=True, unique=True)
    affected_vehicles = Column(JSON, nullable=False, default=list)
    affected_vehicle_count = Column(Integer, nullable=False, default=0)
    delay_seconds = Column(Integer, nullable=True)
    source_data = Column(JSON, nullable=False, default=dict)
    occurred_at = Column(DateTime(timezone=True), nullable=True)
    published_at = Column(DateTime(timezone=True), nullable=True)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    acknowledged_by = Column(String(100), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolved_by = Column(String(100), nullable=True)
    resolution_notes = Column(Text, nullable=True)
    cleared_at = Column(DateTime(timezone=True), nullable=True)
    cleared_reason = Column(Text, nullable=True)
    cleared_by = Column(String(100), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    timeline_entries = relationship(
        "IncidentTimeline",
        back_populates="incident",
        cascade="all, delete-orphan",
        order_by="IncidentTimeline.created_at.asc()",
    )

    __table_args__ = (
        Index("idx_incidents_status", "status"),
        Index("idx_incidents_severity", "severity"),
        Index("idx_incidents_type", "incident_type"),
        Index("idx_incidents_coords", "latitude", "longitude"),
        Index("idx_incidents_source_provider", "source", "provider_incident_id"),
        Index("idx_incidents_created_at", "created_at"),
        Index("idx_incidents_occurred_at", "occurred_at"),
    )


class IncidentTimeline(Base):
    """
    Immutable audit log recording state transitions, operator notes,
    external provider updates, and impact analyses for an incident.
    """

    __tablename__ = "incident_timeline"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    incident_id = Column(
        Uuid,
        ForeignKey("incidents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type = Column(String(50), nullable=False)
    actor = Column(String(100), nullable=False, default="system")
    message = Column(Text, nullable=False)
    metadata_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    incident = relationship("Incident", back_populates="timeline_entries")
