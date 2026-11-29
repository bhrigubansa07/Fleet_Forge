import logging
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.database import get_optional_db
from app.modules.fleet.repository import SQLAlchemyFleetRepository
from app.modules.fleet_impact.route_registry import (
    InMemoryVehicleRouteRegistry,
    PersistentVehicleRouteRegistry,
    VehicleRouteRegistryInterface,
)
from app.modules.fleet_impact.schemas import (
    FleetImpactAssessmentResult,
    VehicleImpactAssessment,
    VehicleRoutePlan,
)
from app.modules.fleet_impact.service import FleetImpactService, VehicleSnapshot
from app.modules.road_intelligence.events import default_event_publisher
from app.modules.routing.repository import RouteRepositoryInterface, SQLAlchemyRouteRepository

logger = logging.getLogger("fleetforge.fleet_impact.router")

router = APIRouter(prefix="/fleet-impact", tags=["Fleet Impact"])

_route_registry_instance = InMemoryVehicleRouteRegistry()


def get_route_registry(
    db: Optional[Any] = Depends(get_optional_db),
) -> VehicleRouteRegistryInterface:
    if db is not None:
        return PersistentVehicleRouteRegistry(SQLAlchemyRouteRepository(db))
    return _route_registry_instance


def get_fleet_impact_service(
    registry: VehicleRouteRegistryInterface = Depends(get_route_registry),
    db: Optional[Any] = Depends(get_optional_db),
) -> FleetImpactService:
    async def _get_live_fleet_vehicles() -> List[VehicleSnapshot]:
        if db is None:
            return []
        fleet_repo = SQLAlchemyFleetRepository(db)
        vehicles, _ = await fleet_repo.list_vehicles(limit=500)
        return [
            VehicleSnapshot(
                vehicle_id=v.vehicle_id,
                latitude=float(v.latitude),
                longitude=float(v.longitude),
                speed_kmh=float(v.current_speed or 0.0),
                heading=float(v.heading or 0.0),
                assigned_delivery=v.assigned_delivery,
            )
            for v in vehicles
            if v.latitude is not None and v.longitude is not None
        ]

    return FleetImpactService(
        route_registry=registry,
        publisher=default_event_publisher,
        fleet_vehicles_getter=_get_live_fleet_vehicles if db is not None else None,
    )


class AssessImpactRequest(BaseModel):
    incident_id: uuid.UUID
    geometry: Dict[str, Any]
    incident_type: str = "ROAD_OBSTRUCTION"
    severity: str = "HIGH"
    delay_seconds: Optional[int] = None
    affected_roads: List[str] = Field(default_factory=list)
    vehicles: Optional[List[Dict[str, Any]]] = None


@router.post(
    "/assess",
    response_model=FleetImpactAssessmentResult,
    summary="Assess Fleet Impact for an Incident",
)
async def assess_incident_impact(
    req: AssessImpactRequest,
    service: FleetImpactService = Depends(get_fleet_impact_service),
) -> FleetImpactAssessmentResult:
    """
    Evaluates topological intersection, direction, and kinematic progress
    across all active vehicles without naive geographic proximity assumptions.
    """
    fleet_snapshots: Optional[List[VehicleSnapshot]] = None
    if req.vehicles is not None:
        fleet_snapshots = [
            VehicleSnapshot(
                vehicle_id=v["vehicle_id"],
                latitude=float(v["latitude"]),
                longitude=float(v["longitude"]),
                speed_kmh=float(v.get("speed_kmh", 0.0)),
                heading=float(v.get("heading", 0.0)),
                assigned_delivery=v.get("assigned_delivery"),
            )
            for v in req.vehicles
        ]

    result = await service.assess_fleet_impact_for_incident(
        incident_id=req.incident_id,
        geometry=req.geometry,
        incident_type=req.incident_type,
        severity=req.severity,
        delay_seconds=req.delay_seconds,
        affected_roads=req.affected_roads,
        fleet_vehicles=fleet_snapshots,
    )
    return result


@router.post(
    "/routes",
    response_model=Dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Register or Update Planned Route for a Vehicle",
)
async def register_vehicle_route(
    route: VehicleRoutePlan,
    registry: VehicleRouteRegistryInterface = Depends(get_route_registry),
) -> Dict[str, Any]:
    """Registers authoritative route coordinates for a vehicle."""
    await registry.set_active_route(route)
    return {
        "status": "registered",
        "vehicle_id": route.vehicle_id,
        "coordinates_count": len(route.route_coordinates),
    }


@router.get(
    "/routes",
    response_model=List[VehicleRoutePlan],
    summary="List All Active Vehicle Routes",
)
async def list_active_routes(
    registry: VehicleRouteRegistryInterface = Depends(get_route_registry),
) -> List[VehicleRoutePlan]:
    """Returns all currently registered active planned vehicle routes."""
    return await registry.list_active_routes()


@router.get(
    "/routes/{vehicle_id}",
    response_model=VehicleRoutePlan,
    summary="Get Active Route for Specific Vehicle",
)
async def get_vehicle_route(
    vehicle_id: str,
    registry: VehicleRouteRegistryInterface = Depends(get_route_registry),
) -> VehicleRoutePlan:
    """Retrieves planned route coordinates for a single vehicle."""
    route = await registry.get_active_route(vehicle_id)
    if not route:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active route registered for vehicle '{vehicle_id}'.",
        )
    return route


@router.delete(
    "/routes/{vehicle_id}",
    response_model=Dict[str, Any],
    summary="Clear Active Route for Vehicle",
)
async def remove_vehicle_route(
    vehicle_id: str,
    registry: VehicleRouteRegistryInterface = Depends(get_route_registry),
) -> Dict[str, Any]:
    """Clears the active planned route upon mission or delivery completion."""
    await registry.remove_active_route(vehicle_id)
    return {"status": "cleared", "vehicle_id": vehicle_id}
