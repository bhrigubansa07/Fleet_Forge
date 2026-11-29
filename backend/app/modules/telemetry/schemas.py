import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


class TelemetryEventInput(BaseModel):
    """
    Schema for an incoming vehicle telemetry sensor packet.
    Supports flexible field names compatible with edge generators and Condense.
    """
    event_id: UUID = Field(
        default_factory=uuid.uuid4,
        description="Unique event UUID for tracing and idempotent deduplication",
    )
    vehicle_id: str = Field(
        ...,
        min_length=2,
        max_length=30,
        description="Business vehicle identifier (e.g. FF-104)",
        examples=["FF-104"],
    )
    timestamp: datetime = Field(
        ...,
        description="UTC timestamp of the sensor reading at edge/sensor level",
    )
    latitude: float = Field(
        ...,
        ge=-90.0,
        le=90.0,
        description="GPS latitude coordinate [-90.0, 90.0]",
        examples=[37.7312],
    )
    longitude: float = Field(
        ...,
        ge=-180.0,
        le=180.0,
        description="GPS longitude coordinate [-180.0, 180.0]",
        examples=[-122.3921],
    )
    speed: float = Field(
        ...,
        ge=0.0,
        validation_alias=AliasChoices("speed", "speed_kmh"),
        description="Current scalar vehicle speed in km/h",
        examples=[41.2],
    )
    heading: float = Field(
        ...,
        ge=0.0,
        lt=360.0,
        description="Azimuth heading in degrees [0.0, 360.0)",
        examples=[182.5],
    )
    # Sensor Readings
    battery_soc: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=100.0,
        description="Battery State of Charge percentage [0.0, 100.0]",
        examples=[64.0],
    )
    fuel_level: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=100.0,
        description="Fuel tank level percentage [0.0, 100.0]",
        examples=[64.0],
    )
    engine_temperature: Optional[float] = Field(
        default=None,
        validation_alias=AliasChoices("engine_temperature", "engine_temperature_c"),
        description="Core engine/motor thermal reading in Celsius",
        examples=[44.8],
    )
    tire_pressure_psi: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Primary tire pressure reading in PSI",
        examples=[88.0],
    )
    tyre_pressure_front_psi: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Front axle tyre pressure in PSI",
        examples=[34.8],
    )
    tyre_pressure_rear_psi: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Rear axle tyre pressure in PSI",
        examples=[35.2],
    )
    fuel_consumption_lph: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Instantaneous fuel consumption rate in litres per hour",
        examples=[18.2],
    )
    odometer_km: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Cumulative vehicle odometer reading in kilometers",
        examples=[142850.3],
    )
    trip_distance_km: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Current trip distance in kilometers",
        examples=[342.1],
    )
    coolant_temp_c: Optional[float] = Field(
        default=None,
        description="Engine coolant temperature in Celsius",
        examples=[85.5],
    )
    engine_rpm: Optional[int] = Field(
        default=None,
        ge=0,
        description="Engine rotational speed in RPM",
        examples=[1650],
    )
    battery_voltage: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Electrical system voltage in Volts",
        examples=[24.2],
    )
    anomaly_score: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Anomaly score calculated by Condense sliding-window pipeline [0.0, 1.0]",
        examples=[0.05],
    )
    raw_payload: Dict[str, Any] = Field(
        default_factory=dict,
        description="Additional CAN-bus sensors or unstructured diagnostic metrics",
    )

    @field_validator("timestamp", mode="before")
    @classmethod
    def ensure_utc_timestamp(cls, v):
        if isinstance(v, str):
            # Enforce timezone awareness in string timestamps
            has_tz = False
            if "Z" in v or "z" in v:
                has_tz = True
            elif "T" in v and ("+" in v.split("T")[1] or "-" in v.split("T")[1]):
                has_tz = True

            if not has_tz:
                raise ValueError(
                    "Timestamp must be timezone-aware (e.g., ISO 8601 with 'Z' or offset like '+00:00')"
                )

            try:
                dt = datetime.fromisoformat(v.replace("Z", "+00:00").replace("z", "+00:00"))
            except Exception as exc:
                raise ValueError(f"Invalid ISO 8601 timestamp string: {v}") from exc

            return dt.astimezone(timezone.utc)
        elif isinstance(v, datetime):
            if v.tzinfo is None:
                raise ValueError("Timestamp must be timezone-aware with UTC offset")
            return v.astimezone(timezone.utc)
        raise ValueError("Invalid timestamp value")


class TelemetryBatchIngestRequest(BaseModel):
    """Payload envelope for batch telemetry stream ingestion."""
    schema_version: str = Field(
        default="1.0",
        description="Protocol schema version",
    )
    source: str = Field(
        default="simulated-edge",
        description="Ingestion origin identifier (e.g. simulated-edge, condense-kafka)",
    )
    events: List[TelemetryEventInput] = Field(
        ...,
        min_length=1,
        description="List of telemetry events to ingest",
    )


class TelemetryEventResponse(BaseModel):
    """Stored telemetry event record profile."""
    id: UUID
    event_id: UUID
    vehicle_id: str
    timestamp: datetime
    latitude: float
    longitude: float
    speed_kmh: float
    heading: float
    battery_soc: Optional[float] = None
    fuel_level: Optional[float] = None
    engine_temperature_c: Optional[float] = None
    tire_pressure_psi: Optional[float] = None
    tyre_pressure_front_psi: Optional[float] = None
    tyre_pressure_rear_psi: Optional[float] = None
    fuel_consumption_lph: Optional[float] = None
    odometer_km: Optional[float] = None
    trip_distance_km: Optional[float] = None
    coolant_temp_c: Optional[float] = None
    engine_rpm: Optional[int] = None
    battery_voltage: Optional[float] = None
    anomaly_score: float
    raw_payload: Dict[str, Any] = Field(default_factory=dict)
    source: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TelemetryIngestResponse(BaseModel):
    """Acknowledgement of ingested telemetry batch."""
    status: str = Field(default="accepted")
    ingested_count: int = Field(..., ge=0)
    duplicate_count: int = Field(default=0, ge=0)
    event_ids: List[UUID]
    processed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class HistoricalTelemetryResponse(BaseModel):
    """Time-series query response of historical telemetry points."""
    vehicle_id: str
    total: int = Field(..., ge=0)
    limit: int = Field(..., ge=1)
    offset: int = Field(..., ge=0)
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    items: List[TelemetryEventResponse]
