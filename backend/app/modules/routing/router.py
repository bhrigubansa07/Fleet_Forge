import logging
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.routing.models import PlannedRoute, RouteProposal
from app.modules.routing.providers.tomtom import TomTomRoutingProvider
from app.modules.routing.repository import (
    InMemoryRouteRepository,
    RouteRepositoryInterface,
    SQLAlchemyRouteRepository,
)
from app.modules.routing.schemas import (
    PlannedRouteCreate,
    PlannedRouteRead,
    RouteActivateRequest,
    RouteCalculateRequest,
    RouteComparisonResult,
    RouteProposalRead,
)
from app.modules.routing.service import RouteIntelligenceService
from app.modules.routing.tomtom_router import RouteCalculationResult

logger = logging.getLogger("fleetforge.routing.router")

router = APIRouter(prefix="/routes", tags=["Route Intelligence"])

_in_memory_repo = InMemoryRouteRepository()
_provider_instance = TomTomRoutingProvider()
_service_instance = RouteIntelligenceService(
    repository=_in_memory_repo, provider=_provider_instance
)


def get_route_repository(
    db: AsyncSession = Depends(get_db),
) -> RouteRepositoryInterface:
    """Dependency provider yielding persistent SQLAlchemy repository."""
    return SQLAlchemyRouteRepository(db)


def get_route_intelligence_service(
    repo: RouteRepositoryInterface = Depends(get_route_repository),
) -> RouteIntelligenceService:
    return RouteIntelligenceService(repository=repo)


class FindAlternativesRequest(BaseModel):
    vehicle_id: str
    incident_geometry: Dict[str, Any]
    incident_id: Optional[uuid.UUID] = None
    current_vehicle_lat: Optional[float] = None
    current_vehicle_lon: Optional[float] = None
    max_alternatives: int = Field(default=2, ge=1, le=3)


class RouteActionRejectRequest(BaseModel):
    reason: str = Field(default="Rejected by dispatcher", min_length=1)
    rejected_by: str = Field(default="operator", min_length=1)


# ==============================================================================
# Route Listing, Calculation & Alternative Generation Endpoints
# ==============================================================================


_routes_summary_cache: Dict[Tuple[int, bool], Tuple[float, Dict[str, Any]]] = {}


@router.get(
    "",
    response_model=Dict[str, Any],
    summary="List Active Planned Routes and Route Proposals",
)
async def list_routes(
    limit: int = Query(default=100, ge=1, le=500),
    include_proposal_coordinates: bool = Query(default=True),
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> Dict[str, Any]:
    """Returns active planned routes and bypass proposals for frontend Route Optimization view."""
    now = time.monotonic()
    cache_key = (limit, include_proposal_coordinates)
    cached = _routes_summary_cache.get(cache_key)
    if cached and (now - cached[0]) < 15.0:
        return cached[1]

    routes = await service.list_active_routes()
    proposals = await service.list_all_proposals(limit=limit)
    serialized_proposals = []
    for p in proposals:
        item = RouteProposalRead.model_validate(p)
        if not include_proposal_coordinates:
            item.route_coordinates = []
        serialized_proposals.append(item)

    payload = {
        "routes": [PlannedRouteRead.model_validate(r) for r in routes[:limit]],
        "proposals": serialized_proposals,
        "total_active_routes": len(routes),
        "total_proposals": len(proposals),
    }
    _routes_summary_cache[cache_key] = (time.monotonic(), payload)
    return payload


@router.post(
    "/calculate",
    response_model=RouteCalculationResult,
    summary="Calculate Primary and Alternative Routes via TomTom",
)
async def calculate_route(
    req: RouteCalculateRequest,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> RouteCalculationResult:
    """Calculates primary and alternative candidate routes using TomTom Routing API v1."""
    return await service.calculate_route(
        origin_lat=req.origin_lat,
        origin_lon=req.origin_lon,
        dest_lat=req.dest_lat,
        dest_lon=req.dest_lon,
        max_alternatives=req.max_alternatives,
        vehicle_type=req.vehicle_type,
        vehicle_weight_kg=req.vehicle_weight_kg,
        vehicle_height_m=req.vehicle_height_m,
    )


@router.post(
    "/alternatives",
    response_model=RouteComparisonResult,
    summary="Generate Incident-Aware Alternative Bypass Routes",
)
async def generate_incident_aware_alternatives(
    req: FindAlternativesRequest,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> RouteComparisonResult:
    """
    Evaluates alternative routes, filters out any paths that intersect confirmed road closures,
    scores feasible candidates, and persists proposals.
    """
    return await service.find_incident_aware_alternatives(
        vehicle_id=req.vehicle_id,
        incident_geometry=req.incident_geometry,
        incident_id=req.incident_id,
        current_vehicle_lat=req.current_vehicle_lat,
        current_vehicle_lon=req.current_vehicle_lon,
        max_alternatives=req.max_alternatives,
    )


@router.get(
    "/reverse-geocode",
    response_model=Dict[str, Any],
    summary="Reverse Geocode Coordinates via TomTom",
)
async def reverse_geocode_location(
    lat: float = Query(..., ge=-90.0, le=90.0, description="Latitude"),
    lon: float = Query(..., ge=-180.0, le=180.0, description="Longitude"),
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> Dict[str, Any]:
    """Reverse geocodes coordinates to a human-readable location address with caching."""
    return await service.reverse_geocode(latitude=lat, longitude=lon)


# ==============================================================================
# Specific Vehicle Route Endpoints
# ==============================================================================


@router.get(
    "/{vehicle_id}/alternatives",
    response_model=List[RouteProposalRead],
    summary="List Generated Route Proposals for Vehicle",
)
async def list_vehicle_route_proposals(
    vehicle_id: str,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> List[RouteProposalRead]:
    """Lists all bypass proposals generated for a specific vehicle."""
    proposals = await service.list_proposals(vehicle_id)
    return [RouteProposalRead.model_validate(p) for p in proposals]


@router.get(
    "/{vehicle_id}/comparison",
    response_model=List[RouteProposalRead],
    summary="Get Comparison of Active Route vs Latest Proposals",
)
async def get_vehicle_route_comparison(
    vehicle_id: str,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> List[RouteProposalRead]:
    """Retrieves proposals for vehicle comparison."""
    proposals = await service.list_proposals(vehicle_id)
    return [RouteProposalRead.model_validate(p) for p in proposals]


# ==============================================================================
# Route Proposal Approval & Rejection Endpoints
# ==============================================================================


@router.post(
    "/activate",
    response_model=PlannedRouteRead,
    summary="Activate or Approve a Selected Route for a Vehicle/Shipment",
)
async def activate_route_selection(
    req: RouteActivateRequest,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> PlannedRouteRead:
    """Transactionally persists a selected/approved route and supersedes prior active routes."""
    activated = await service.activate_route_selection(req)
    _routes_summary_cache.clear()
    return PlannedRouteRead.model_validate(activated)


@router.get(
    "/{vehicle_id}/history",
    response_model=List[PlannedRouteRead],
    summary="List Planned Route History for Vehicle",
)
async def list_vehicle_route_history(
    vehicle_id: str,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> List[PlannedRouteRead]:
    """Lists active and historical superseded planned routes for a vehicle."""
    history = await service.list_vehicle_history(vehicle_id)
    return [PlannedRouteRead.model_validate(r) for r in history]


@router.post(
    "/{route_id:uuid}/approve",
    response_model=PlannedRouteRead,
    summary="Approve Proposed Bypass Route and Set Active",
)
async def approve_route(
    route_id: uuid.UUID,
    approved_by: str = Query(default="operator"),
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> PlannedRouteRead:
    """Approves a proposal, supersedes the previous active route, and activates the bypass."""
    activated = await service.approve_route(route_id, actor=approved_by)
    if not activated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Route proposal '{route_id}' was not found.",
        )
    _routes_summary_cache.clear()
    return PlannedRouteRead.model_validate(activated)


@router.post(
    "/{route_id:uuid}/reject",
    response_model=RouteProposalRead,
    summary="Reject Proposed Bypass Route",
)
async def reject_route(
    route_id: uuid.UUID,
    req: RouteActionRejectRequest = RouteActionRejectRequest(),
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> RouteProposalRead:
    """Rejects a route proposal with reason logging."""
    rejected = await service.reject_route(route_id, reason=req.reason, actor=req.rejected_by)
    if not rejected:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Route proposal '{route_id}' was not found.",
        )
    _routes_summary_cache.clear()
    return RouteProposalRead.model_validate(rejected)


@router.get(
    "/{route_id:uuid}",
    response_model=PlannedRouteRead,
    summary="Get Planned Route by UUID",
)
async def get_route_by_uuid(
    route_id: uuid.UUID,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> PlannedRouteRead:
    """Retrieves a specific planned route by its UUID."""
    route = await service.get_route(route_id)
    if not route:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Planned route '{route_id}' not found.",
        )
    return PlannedRouteRead.model_validate(route)


@router.get(
    "/{vehicle_id}",
    response_model=PlannedRouteRead,
    summary="Get Active Planned Route for Vehicle",
)
async def get_active_route_for_vehicle(
    vehicle_id: str,
    service: RouteIntelligenceService = Depends(get_route_intelligence_service),
) -> PlannedRouteRead:
    """Retrieves the current authoritative active route for a vehicle."""
    route = await service.get_active_route(vehicle_id)
    if not route:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active route found for vehicle '{vehicle_id}'.",
        )
    return PlannedRouteRead.model_validate(route)
