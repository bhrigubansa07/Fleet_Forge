import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class TyreRecordRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    timestamp: datetime
    pressure_front_psi: float
    pressure_rear_psi: float
    temperature_c: Optional[float] = None
    odometer_km: Optional[float] = None
    is_anomaly: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VehicleTyreStatusResponse(BaseModel):
    vehicle_id: str
    pressure_front_psi: float
    pressure_rear_psi: float
    temperature_c: Optional[float] = None
    target_psi: float = 35.0
    pressure_imbalance_psi: float
    status: str = Field(default="OPTIMAL", description="'OPTIMAL', 'WARNING', 'CRITICAL', 'PUNCTURE'")
    estimated_tread_depth_mm: float = 8.0
    wear_percentage: float = 0.0
    last_updated: datetime


class TyreAlertRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    timestamp: datetime
    alert_type: str
    axle: str
    measured_value: float
    threshold_value: float
    severity: str
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TyreFleetSummaryResponse(BaseModel):
    total_vehicles_tracked: int
    compliant_tyres_percentage: float
    under_inflated_vehicles_count: int
    active_puncture_alerts_count: int
    vehicles_needing_replacement_count: int
