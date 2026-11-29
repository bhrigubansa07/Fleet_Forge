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
)
from app.core.database import Base


class PlannedRoute(Base):
    """
    Authoritative persistence model for active and historical planned vehicle routes.
    Maintains one identifiable ACTIVE route per vehicle while preserving version history.
    """

    __tablename__ = "planned_routes"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    vehicle_id = Column(String(50), nullable=False, index=True)
    shipment_id = Column(String(100), nullable=True, index=True)
    origin = Column(JSON, nullable=False)
    destination = Column(JSON, nullable=False)
    route_coordinates = Column(JSON, nullable=False)  # List of [lon, lat]
    scheduled_departure = Column(DateTime(timezone=True), nullable=True)
    scheduled_eta = Column(DateTime(timezone=True), nullable=True)
    sla_deadline = Column(DateTime(timezone=True), nullable=True)
    distance_meters = Column(Float, nullable=False, default=0.0)
    estimated_duration_seconds = Column(Float, nullable=False, default=0.0)
    source = Column(String(50), nullable=False, default="tomtom")
    status = Column(String(30), nullable=False, default="ACTIVE", index=True)
    version = Column(Integer, nullable=False, default=1)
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

    __table_args__ = (
        Index("idx_planned_routes_vehicle_status", "vehicle_id", "status"),
        Index("idx_planned_routes_created", "created_at"),
    )


class RouteProposal(Base):
    """
    Dynamic alternative route candidate generated in response to incident impact.
    Persists evaluation deltas, obstacle avoidance verification, SLA impact, and deterministic scores.
    """

    __tablename__ = "route_proposals"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    vehicle_id = Column(String(50), nullable=False, index=True)
    incident_id = Column(Uuid, nullable=True, index=True)
    original_route_id = Column(Uuid, nullable=True)
    route_coordinates = Column(JSON, nullable=False)
    distance_meters = Column(Float, nullable=False)
    estimated_duration_seconds = Column(Float, nullable=False)
    traffic_delay_seconds = Column(Float, nullable=False, default=0.0)
    delta_distance_meters = Column(Float, nullable=False, default=0.0)
    delta_duration_seconds = Column(Float, nullable=False, default=0.0)
    estimated_arrival = Column(DateTime(timezone=True), nullable=True)
    sla_impact = Column(String(20), nullable=False, default="NONE")
    incident_intersection_status = Column(
        String(30), nullable=False, default="CLEAR"
    )  # CLEAR or INTERSECTS_HAZARD
    vehicle_restriction_status = Column(
        String(30), nullable=False, default="VALID"
    )
    recommendation_score = Column(Float, nullable=False, default=100.0)
    explanation = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="PROPOSED", index=True)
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

    __table_args__ = (
        Index("idx_route_proposals_veh_inc", "vehicle_id", "incident_id"),
        Index("idx_route_proposals_score", "recommendation_score"),
    )
