from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class FleetMetrics(BaseModel):
    total_vehicles: int = 0
    moving_vehicles: int = 0
    stopped_vehicles: int = 0
    idle_vehicles: int = 0
    warning_vehicles: int = 0
    critical_vehicles: int = 0
    maintenance_vehicles: int = 0


class IncidentMetrics(BaseModel):
    total_active_incidents: int = 0
    total_historical_incidents: int = 0
    incidents_by_severity: Dict[str, int] = Field(default_factory=dict)
    incidents_by_category: Dict[str, int] = Field(default_factory=dict)
    average_resolution_time_minutes: float = 0.0


class ImpactMetrics(BaseModel):
    total_evaluated: int = 0
    directly_obstructed_vehicles: int = 0
    approaching_vehicles: int = 0
    potentially_affected_vehicles: int = 0
    unaffected_vehicles: int = 0
    unassessed_vehicles: int = 0
    total_estimated_delay_minutes: float = 0.0
    high_sla_risk_count: int = 0


class ActionMetrics(BaseModel):
    proposed_actions: int = 0
    approved_actions: int = 0
    dispatched_actions: int = 0
    verified_actions: int = 0
    failed_actions: int = 0
    rejected_actions: int = 0
    human_approval_rate_percent: float = 0.0
    verification_success_rate_percent: float = 0.0


class RoutePerformanceMetrics(BaseModel):
    proposals_generated: int = 0
    proposals_approved: int = 0
    acceptance_rate_percent: float = 0.0
    average_delta_distance_km: float = 0.0
    average_delta_duration_minutes: float = 0.0
    total_delay_avoided_minutes: float = 0.0


from app.modules.fuel.schemas import FuelFleetSummaryResponse
from app.modules.tyres.schemas import TyreFleetSummaryResponse


class ConsolidatedAnalyticsSummary(BaseModel):
    fleet: FleetMetrics
    incidents: IncidentMetrics
    impact: ImpactMetrics
    actions: ActionMetrics
    route_performance: RoutePerformanceMetrics
    fuel: Optional[FuelFleetSummaryResponse] = None
    tyres: Optional[TyreFleetSummaryResponse] = None
    generated_at: datetime
