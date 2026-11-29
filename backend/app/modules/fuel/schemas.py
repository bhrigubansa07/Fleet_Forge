import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class FuelRecordRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    timestamp: datetime
    fuel_level_pct: float
    fuel_consumption_lph: Optional[float] = None
    fuel_remaining_litres: Optional[float] = None
    odometer_km: Optional[float] = None
    is_anomaly: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VehicleFuelStatusResponse(BaseModel):
    vehicle_id: str
    current_fuel_pct: float
    fuel_remaining_litres: float
    tank_capacity_litres: float
    current_consumption_lph: Optional[float] = None
    estimated_range_km: Optional[float] = None
    average_consumption_l_per_100km: Optional[float] = None
    last_updated: datetime
    status: str = Field(default="OPTIMAL", description="'OPTIMAL', 'LOW_FUEL', 'CRITICAL_FUEL', 'LEAK_DETECTED'")


class RefuellingEventRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    start_time: datetime
    end_time: datetime
    start_level_pct: float
    end_level_pct: float
    litres_added: float
    estimated_cost_usd: Optional[float] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FuelTheftAlertRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    timestamp: datetime
    drop_percentage: float
    time_window_seconds: int
    severity: str
    is_engine_running: bool
    resolved: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FuelFleetSummaryResponse(BaseModel):
    total_vehicles_tracked: int
    fleet_average_consumption_l_per_100km: float
    total_fuel_consumed_litres: float
    low_fuel_vehicles_count: int
    active_theft_alerts_count: int
    recent_refuelling_events_count: int
