import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, model_validator


class RouteStatus(str, Enum):
    PROPOSED = "PROPOSED"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    ACTIVE = "ACTIVE"
    SUPERSEDED = "SUPERSEDED"
    FAILED = "FAILED"


class RouteCalculateRequest(BaseModel):
    origin_lat: float = Field(..., ge=-90.0, le=90.0)
    origin_lon: float = Field(..., ge=-180.0, le=180.0)
    dest_lat: float = Field(..., ge=-90.0, le=90.0)
    dest_lon: float = Field(..., ge=-180.0, le=180.0)
    vehicle_id: Optional[str] = None
    vehicle_type: str = Field(default="car", description="'car', 'van', or 'truck'")
    vehicle_weight_kg: Optional[float] = Field(default=None, ge=0.0)
    vehicle_height_m: Optional[float] = Field(default=None, ge=0.0)
    max_alternatives: int = Field(default=1, ge=0, le=3)


class PlannedRouteCreate(BaseModel):
    vehicle_id: str
    shipment_id: Optional[str] = None
    origin: Dict[str, Any]
    destination: Dict[str, Any]
    route_coordinates: List[List[float]] = Field(..., min_length=2)
    scheduled_departure: Optional[datetime] = None
    scheduled_eta: Optional[datetime] = None
    sla_deadline: Optional[datetime] = None
    distance_meters: float = Field(default=0.0, ge=0.0)
    estimated_duration_seconds: float = Field(default=0.0, ge=0.0)
    source: str = "tomtom"


class RouteActivateRequest(BaseModel):
    vehicle_id: str
    shipment_id: Optional[str] = None
    origin: Dict[str, Any]
    destination: Dict[str, Any]
    route_coordinates: List[List[float]] = Field(..., min_length=2)
    ordered_stops: List[Dict[str, Any]] = Field(default_factory=list)
    distance_meters: float = Field(default=0.0, ge=0.0)
    estimated_duration_seconds: float = Field(default=0.0, ge=0.0)
    scheduled_departure: Optional[datetime] = None
    scheduled_eta: Optional[datetime] = None
    sla_deadline: Optional[datetime] = None
    source: str = "tomtom"
    route_label: Optional[str] = None
    alternative_id: Optional[str] = None
    approval_status: str = "SELECTED"
    approved_by: Optional[str] = None
    proposal_id: Optional[uuid.UUID] = None


class PlannedRouteRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    shipment_id: Optional[str] = None
    origin: Dict[str, Any]
    destination: Dict[str, Any]
    route_coordinates: List[List[float]]
    scheduled_departure: Optional[datetime] = None
    scheduled_eta: Optional[datetime] = None
    sla_deadline: Optional[datetime] = None
    distance_meters: float
    estimated_duration_seconds: float
    source: str
    status: RouteStatus
    version: int
    created_at: datetime
    updated_at: datetime
    ordered_stops: List[Dict[str, Any]] = Field(default_factory=list)
    approval_status: Optional[str] = None
    approved_by: Optional[str] = None
    route_label: Optional[str] = None
    alternative_id: Optional[str] = None

    @model_validator(mode="after")
    def populate_route_metadata(self) -> "PlannedRouteRead":
        dest = self.destination or {}
        if not self.ordered_stops and isinstance(dest.get("stops"), list):
            self.ordered_stops = dest["stops"]
        if not self.approval_status and dest.get("approval_status"):
            self.approval_status = dest["approval_status"]
        if not self.approved_by and dest.get("approved_by"):
            self.approved_by = dest["approved_by"]
        if not self.route_label and dest.get("route_label"):
            self.route_label = dest["route_label"]
        if not self.alternative_id and dest.get("alternative_id"):
            self.alternative_id = dest["alternative_id"]
        return self

    class Config:
        from_attributes = True


class RouteComparisonCandidate(BaseModel):
    route_id: uuid.UUID
    vehicle_id: str
    incident_id: Optional[uuid.UUID] = None
    route_geometry: Dict[str, Any]
    distance_meters: float
    estimated_duration_seconds: float
    traffic_delay_seconds: float = 0.0
    delta_distance_meters: float = 0.0
    delta_duration_seconds: float = 0.0
    estimated_arrival: Optional[datetime] = None
    sla_impact: str = "NONE"
    incident_intersection_status: str = "CLEAR"  # "CLEAR" or "INTERSECTS_HAZARD"
    vehicle_restriction_status: str = "VALID"
    recommendation_score: float = 100.0
    explanation: str
    is_recommended: bool = False


class RouteComparisonResult(BaseModel):
    vehicle_id: str
    incident_id: Optional[uuid.UUID] = None
    active_route_id: Optional[uuid.UUID] = None
    candidates: List[RouteComparisonCandidate] = Field(default_factory=list)
    best_candidate: Optional[RouteComparisonCandidate] = None
    recommendation_strategy: str = "multi_attribute_penalty_score"


class RouteProposalRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    incident_id: Optional[uuid.UUID] = None
    original_route_id: Optional[uuid.UUID] = None
    route_coordinates: List[List[float]]
    distance_meters: float
    estimated_duration_seconds: float
    traffic_delay_seconds: float
    delta_distance_meters: float
    delta_duration_seconds: float
    estimated_arrival: Optional[datetime] = None
    sla_impact: str
    incident_intersection_status: str
    vehicle_restriction_status: str
    recommendation_score: float
    explanation: str
    status: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
