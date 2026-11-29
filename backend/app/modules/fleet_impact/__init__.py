"""
Module 4: Fleet Impact Intelligence (app.modules.fleet_impact)
Topological route intersection, ahead/behind kinematic progress analysis,
and delivery delay estimation without naive geographic proximity assumptions.
"""

from app.modules.fleet_impact.schemas import (
    ThreatTier,
    KinematicProgress,
    VehicleRoutePlan,
    VehicleImpactAssessment,
    FleetImpactAssessmentResult,
)
from app.modules.fleet_impact.route_registry import (
    VehicleRouteRegistryInterface,
    InMemoryVehicleRouteRegistry,
)
from app.modules.fleet_impact.service import (
    FleetImpactService,
    VehicleSnapshot,
)
from app.modules.fleet_impact.kinematics import (
    haversine_distance,
    project_point_onto_polyline,
    evaluate_incident_on_route,
)
from app.modules.fleet_impact.router import router

__all__ = [
    "ThreatTier",
    "KinematicProgress",
    "VehicleRoutePlan",
    "VehicleImpactAssessment",
    "FleetImpactAssessmentResult",
    "VehicleRouteRegistryInterface",
    "InMemoryVehicleRouteRegistry",
    "FleetImpactService",
    "VehicleSnapshot",
    "haversine_distance",
    "project_point_onto_polyline",
    "evaluate_incident_on_route",
    "router",
]
