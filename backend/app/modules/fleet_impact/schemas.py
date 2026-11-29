import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel, Field


class ThreatTier(str, Enum):
    """
    Five-tier threat classification defined by FleetForge architecture:
    1. APPROACHING_OBSTRUCTION: Distance <= approaching_distance (1000m), time-to-impact <= 60s, ahead on route.
    2. ROUTE_DIRECTLY_OBSTRUCTED: Route traverses incident ahead, upstream (d > 1000m or t > 60s).
    3. POTENTIALLY_AFFECTED: Adjacent corridor or spillover congestion zone (within spillover buffer, 800m).
    4. UNAFFECTED: Planned route evaluated and zero topological or temporal overlap identified.
    5. UNASSESSED_NO_ROUTE: No usable planned route available for vehicle; route impact cannot be evaluated.
    """
    APPROACHING_OBSTRUCTION = "APPROACHING_OBSTRUCTION"
    ROUTE_DIRECTLY_OBSTRUCTED = "ROUTE_DIRECTLY_OBSTRUCTED"
    POTENTIALLY_AFFECTED = "POTENTIALLY_AFFECTED"
    UNAFFECTED = "UNAFFECTED"
    UNASSESSED_NO_ROUTE = "UNASSESSED_NO_ROUTE"


class KinematicProgress(BaseModel):
    """Kinematic trajectory and topological progress of a vehicle relative to an incident."""
    is_ahead: bool = Field(..., description="True if incident lies ahead on planned path; False if passed")
    distance_along_route_m: float = Field(..., description="Distance along route from vehicle to incident in meters")
    estimated_time_to_impact_s: Optional[float] = Field(None, description="Time to reach incident at current speed in seconds")
    route_intersection_point: Optional[Tuple[float, float]] = Field(None, description="[lon, lat] of closest route intersection")
    closest_point_on_route: Tuple[float, float] = Field(..., description="[lon, lat] of closest point on route to incident")
    distance_off_route_m: float = Field(..., description="Lateral/perpendicular distance from incident to route in meters")


class VehicleRoutePlan(BaseModel):
    """Authoritative planned route for a fleet vehicle executing a mission or delivery."""
    vehicle_id: str
    delivery_id: Optional[str] = None
    origin: Tuple[float, float]  # [lon, lat]
    destination: Tuple[float, float]  # [lon, lat]
    route_coordinates: List[List[float]] = Field(..., min_length=2, description="Sequence of [lon, lat] coordinates")
    scheduled_eta: Optional[datetime] = None
    sla_deadline: Optional[datetime] = None
    estimated_duration_seconds: float = 0.0
    total_distance_meters: float = 0.0


class VehicleImpactAssessment(BaseModel):
    """Impact analysis result for an individual fleet vehicle."""
    vehicle_id: str
    incident_id: uuid.UUID
    threat_tier: ThreatTier
    is_affected: bool = Field(..., description="True if Tier 1 or Tier 2")
    distance_to_incident_m: float
    estimated_time_to_impact_s: Optional[float] = None
    estimated_delay_seconds: int = 0
    delay_confidence: str = Field(default="CONFIRMED", description="'CONFIRMED', 'ESTIMATED_DEFAULT', or 'UNAVAILABLE'")
    delivery_id: Optional[str] = None
    sla_violation_risk: str = Field(default="NONE", description="'NONE', 'LOW', 'MODERATE', or 'HIGH'")
    new_estimated_arrival: Optional[datetime] = None
    reason: str
    kinematics: KinematicProgress


class FleetImpactAssessmentResult(BaseModel):
    """Consolidated impact assessment across all active fleet vehicles for an incident."""
    incident_id: uuid.UUID
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    total_fleet_evaluated: int
    affected_vehicles_count: int
    tier_1_approaching_count: int
    tier_2_obstructed_count: int
    tier_3_potentially_affected_count: int
    tier_4_unaffected_count: int
    unassessed_vehicles_count: int = 0
    affected_vehicles: List[VehicleImpactAssessment]
    unaffected_vehicles: List[VehicleImpactAssessment]
    unassessed_vehicles: List[VehicleImpactAssessment] = Field(default_factory=list)
