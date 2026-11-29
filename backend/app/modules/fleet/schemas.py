from datetime import datetime, timezone
from enum import Enum
from typing import List, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator


class VehicleStatus(str, Enum):
    """Consistent operational status taxonomy for fleet vehicles."""
    MOVING = "MOVING"
    STOPPED = "STOPPED"
    IDLE = "IDLE"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"
    MAINTENANCE = "MAINTENANCE"


class VehicleBase(BaseModel):
    """Base vehicle attributes shared across creation and retrieval schemas."""
    vehicle_id: str = Field(
        ...,
        min_length=2,
        max_length=30,
        description="Unique business vehicle code (e.g. FF-104)",
        examples=["FF-104"],
    )
    vehicle_type: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Classification or category (e.g. Delivery Van, Semi-Truck, Box Truck)",
        examples=["Delivery Van"],
    )
    registration_number: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Official registration plate number",
        examples=["CA-592-FF"],
    )
    make: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Vehicle manufacturer",
        examples=["Ford"],
    )
    model: str = Field(
        ...,
        min_length=1,
        max_length=50,
        description="Vehicle model specification",
        examples=["E-Transit 350"],
    )
    status: VehicleStatus = Field(
        default=VehicleStatus.IDLE,
        description="Current operational status",
    )
    current_speed: float = Field(
        default=0.0,
        ge=0.0,
        description="Current scalar speed in km/h",
        examples=[65.0],
    )
    latitude: Optional[float] = Field(
        default=None,
        ge=-90.0,
        le=90.0,
        description="Latitude in decimal degrees [-90.0, 90.0]",
        examples=[37.7749],
    )
    longitude: Optional[float] = Field(
        default=None,
        ge=-180.0,
        le=180.0,
        description="Longitude in decimal degrees [-180.0, 180.0]",
        examples=[-122.4194],
    )
    heading: float = Field(
        default=0.0,
        ge=0.0,
        lt=360.0,
        description="Azimuth heading in degrees [0.0, 360.0)",
        examples=[182.5],
    )
    assigned_driver: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Identifier or name of assigned driver",
        examples=["DRV-509"],
    )
    assigned_delivery: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Assigned logistics delivery manifest code",
        examples=["DEL-9842"],
    )

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, v):
        if isinstance(v, str):
            v_upper = v.upper()
            if v_upper in VehicleStatus.__members__:
                return VehicleStatus(v_upper)
        return v


class VehicleCreate(VehicleBase):
    """Schema for registering a new vehicle."""
    pass


class VehicleUpdate(BaseModel):
    """Schema for partially updating an existing vehicle."""
    vehicle_type: Optional[str] = Field(None, min_length=1, max_length=50)
    registration_number: Optional[str] = Field(None, min_length=1, max_length=50)
    make: Optional[str] = Field(None, min_length=1, max_length=50)
    model: Optional[str] = Field(None, min_length=1, max_length=50)
    status: Optional[VehicleStatus] = None
    current_speed: Optional[float] = Field(None, ge=0.0)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    heading: Optional[float] = Field(None, ge=0.0, lt=360.0)
    assigned_driver: Optional[str] = Field(None, max_length=100)
    assigned_delivery: Optional[str] = Field(None, max_length=100)


class VehicleResponse(VehicleBase):
    """Complete vehicle entity profile returned by API."""
    id: UUID = Field(..., description="Unique database UUID primary key")
    last_telemetry_timestamp: Optional[datetime] = Field(None, description="Timestamp of latest accepted telemetry reading")
    created_at: datetime = Field(..., description="Timestamp of record registration")
    updated_at: datetime = Field(..., description="Timestamp of latest state update")

    model_config = ConfigDict(from_attributes=True)


class PaginatedVehicleResponse(BaseModel):
    """Paginated list of vehicle records."""
    items: List[VehicleResponse] = Field(..., description="Array of vehicle records")
    total: int = Field(..., ge=0, description="Total matching records count")
    limit: int = Field(..., ge=1, description="Page size limit")
    offset: int = Field(..., ge=0, description="Page offset")


class FleetOverviewResponse(BaseModel):
    """High-level operational summary of fleet asset states."""
    total_vehicles: int = Field(..., ge=0, description="Total registered fleet assets")
    moving_vehicles: int = Field(..., ge=0, description="Vehicles currently in MOVING status")
    stopped_vehicles: int = Field(..., ge=0, description="Vehicles currently in STOPPED status")
    warning_vehicles: int = Field(..., ge=0, description="Vehicles currently in WARNING status")
    critical_vehicles: int = Field(..., ge=0, description="Vehicles currently in CRITICAL status")


class VehicleTelemetrySnapshot(BaseModel):
    """Latest spatial and operational telemetry snapshot for a specific vehicle."""
    vehicle_id: str = Field(..., description="Business identifier of the vehicle")
    timestamp: datetime = Field(..., description="Telemetry timestamp")
    current_speed: float = Field(..., ge=0.0, description="Speed in km/h")
    latitude: Optional[float] = Field(None, description="Latitude coordinate")
    longitude: Optional[float] = Field(None, description="Longitude coordinate")
    heading: float = Field(..., ge=0.0, lt=360.0, description="Azimuth direction degrees")
    status: VehicleStatus = Field(..., description="Operational status at ping time")
