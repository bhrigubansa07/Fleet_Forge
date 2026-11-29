import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, Field, field_validator


class IncidentType(str, Enum):
    ROAD_OBSTRUCTION = "ROAD_OBSTRUCTION"
    ACCIDENT = "ACCIDENT"
    TRAFFIC_CONGESTION = "TRAFFIC_CONGESTION"
    ROADWORKS = "ROADWORKS"
    WEATHER_HAZARD = "WEATHER_HAZARD"
    VEHICLE_BREAKDOWN = "VEHICLE_BREAKDOWN"
    INFRASTRUCTURE_FAILURE = "INFRASTRUCTURE_FAILURE"


class IncidentSeverity(str, Enum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFO = "INFO"


class IncidentStatus(str, Enum):
    ACTIVE = "ACTIVE"
    INVESTIGATING = "INVESTIGATING"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    MITIGATED = "MITIGATED"
    RESOLVED = "RESOLVED"
    CLEARED = "CLEARED"


class TimelineEventType(str, Enum):
    CREATED = "CREATED"
    UPDATED = "UPDATED"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    RESOLVED = "RESOLVED"
    NOTE_ADDED = "NOTE_ADDED"
    EXTERNAL_UPDATE = "EXTERNAL_UPDATE"
    IMPACT_ASSESSED = "IMPACT_ASSESSED"


class IncidentCreate(BaseModel):
    incident_type: IncidentType
    severity: IncidentSeverity
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=3)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    location: Optional[Dict[str, Any]] = None
    radius_meters: float = Field(default=100.0, ge=1.0)
    affected_roads: List[str] = Field(default_factory=list)
    source: str = Field(default="manual")
    provider_incident_id: Optional[str] = None
    delay_seconds: Optional[int] = None
    source_data: Dict[str, Any] = Field(default_factory=dict)
    status: IncidentStatus = Field(default=IncidentStatus.ACTIVE)


class IncidentUpdate(BaseModel):
    severity: Optional[IncidentSeverity] = None
    status: Optional[IncidentStatus] = None
    title: Optional[str] = Field(None, min_length=3, max_length=255)
    description: Optional[str] = Field(None, min_length=3)
    delay_seconds: Optional[int] = None
    radius_meters: Optional[float] = Field(None, ge=1.0)
    affected_roads: Optional[List[str]] = None


class IncidentAcknowledgeRequest(BaseModel):
    acknowledged_by: str = Field(default="operator", min_length=1, max_length=100)
    notes: Optional[str] = None


class IncidentResolveRequest(BaseModel):
    resolved_by: str = Field(default="operator", min_length=1, max_length=100)
    resolution_notes: Optional[str] = None


class IncidentNoteCreate(BaseModel):
    actor: str = Field(default="operator", min_length=1, max_length=100)
    note: str = Field(..., min_length=1)


class IncidentTimelineRead(BaseModel):
    id: uuid.UUID
    incident_id: uuid.UUID
    event_type: str
    actor: str
    message: str
    metadata_json: Dict[str, Any]
    created_at: datetime

    class Config:
        from_attributes = True


class RoadIncidentLocation(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    radius_meters: float = Field(default=1000.0, ge=0.0)


class AffectedVehicleSnapshot(BaseModel):
    """Historical vehicle snapshot captured at incident creation/clearing time."""
    asset_id: str
    distance_meters: float = 0.0
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    speed: Optional[float] = None
    heading: Optional[float] = None


class AffectedVehicleLiveDetail(BaseModel):
    """Current live vehicle telemetry & status matched from Fleet module via asset_id."""
    asset_id: str
    vehicle_id: str
    registration_number: Optional[str] = None
    current_status: Optional[str] = None
    latest_latitude: Optional[float] = None
    latest_longitude: Optional[float] = None
    current_speed: Optional[float] = None
    heading: Optional[float] = None
    snapshot_distance_meters: float = 0.0
    current_distance_meters: Optional[float] = None
    incident_severity: Optional[str] = None
    last_telemetry_timestamp: Optional[datetime] = None


class RoadIncidentKafkaEvent(BaseModel):
    """Verified JSON event contract emitted by the Road Intelligence microservice."""
    event_id: uuid.UUID
    event_type: str  # ROAD_INCIDENT or ROAD_CLEARED
    incident_id: uuid.UUID
    incident_type: str
    severity: str
    status: str
    location: RoadIncidentLocation
    affected_vehicles: List[AffectedVehicleSnapshot] = Field(default_factory=list)
    affected_vehicle_count: int = 0
    description: str = ""
    source: str = "MANUAL"
    occurred_at: Optional[datetime] = None
    cleared_at: Optional[datetime] = None
    cleared_reason: Optional[str] = None
    cleared_by: Optional[str] = None
    published_at: Optional[datetime] = None


class IncidentRead(BaseModel):
    id: uuid.UUID
    incident_type: Union[IncidentType, str]
    severity: Union[IncidentSeverity, str]
    status: Union[IncidentStatus, str]
    title: str
    description: str
    location: Dict[str, Any]
    latitude: float
    longitude: float
    radius_meters: float
    affected_roads: List[str]
    source: str
    provider_incident_id: Optional[str] = None
    event_id: Optional[uuid.UUID] = None
    cleared_event_id: Optional[uuid.UUID] = None
    affected_vehicles: List[AffectedVehicleSnapshot] = Field(default_factory=list)
    affected_vehicle_count: int = 0
    affected_vehicles_live: List[AffectedVehicleLiveDetail] = Field(default_factory=list)
    delay_seconds: Optional[int] = None
    source_data: Dict[str, Any] = Field(default_factory=dict)
    occurred_at: Optional[datetime] = None
    published_at: Optional[datetime] = None
    acknowledged_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None
    resolved_at: Optional[datetime] = None
    resolved_by: Optional[str] = None
    resolution_notes: Optional[str] = None
    cleared_at: Optional[datetime] = None
    cleared_reason: Optional[str] = None
    cleared_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    @field_validator("affected_vehicles", "affected_roads", mode="before")
    @classmethod
    def coerce_none_list(cls, v: Any) -> List[Any]:
        return [] if v is None else v

    @field_validator("source_data", mode="before")
    @classmethod
    def coerce_none_dict(cls, v: Any) -> Dict[str, Any]:
        return {} if v is None else v

    @field_validator("affected_vehicle_count", mode="before")
    @classmethod
    def coerce_none_int(cls, v: Any) -> int:
        return 0 if v is None else v

    class Config:
        from_attributes = True


class IncidentListResponse(BaseModel):
    items: List[IncidentRead]
    total: int
    limit: int
    offset: int


class IncidentOverviewResponse(BaseModel):
    total_incidents: int
    active_incidents: int
    cleared_incidents: int
    critical_incidents: int
    high_severity_incidents: int
    by_incident_type: Dict[str, int] = Field(default_factory=dict)
    by_severity: Dict[str, int] = Field(default_factory=dict)
