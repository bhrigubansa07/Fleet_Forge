import logging
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.database import get_optional_db
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventPublisher,
    default_event_publisher,
)
from app.modules.road_intelligence.monitor import RoadMonitorService
from app.modules.road_intelligence.providers.base import TrafficProvider
from app.modules.road_intelligence.providers.tomtom import TomTomTrafficProvider
from app.modules.road_intelligence.repository import (
    InMemoryRoadIncidentRepository,
    RoadIncidentRepositoryInterface,
    SQLAlchemyRoadIncidentRepository,
)
from app.modules.road_intelligence.schemas import (
    BoundingBox,
    FleetForgeIncidentType,
    IncidentSeverity,
    RoadIncidentImpactView,
    RoadIncidentRead,
    RoadIncidentStatus,
    RoadIntelligenceStatus,
)
from app.modules.road_intelligence.service import RoadIntelligenceService
from app.modules.routing.tomtom_router import (
    RoutePoint,
    RouteCalculationResult,
    TomTomRoutingClient,
)

logger = logging.getLogger("fleetforge.road_intelligence.router")

router = APIRouter(prefix="/road-intelligence", tags=["Road Intelligence"])

# Persistent in-memory repository instance for runtime & testing
_in_memory_repository = InMemoryRoadIncidentRepository()
_provider_instance = TomTomTrafficProvider(api_key=settings.TOMTOM_API_KEY)
_service_instance = RoadIntelligenceService(
    repository=_in_memory_repository, publisher=default_event_publisher
)
_monitor_instance = RoadMonitorService(
    provider=_provider_instance, service=_service_instance
)
_routing_client_instance = TomTomRoutingClient(api_key=settings.TOMTOM_API_KEY)


# ==============================================================================
# Dependency Injection Callables
# ==============================================================================


def get_event_publisher() -> RoadIncidentEventPublisher:
    return default_event_publisher


def get_road_incident_repository(
    db: Optional[Any] = Depends(get_optional_db),
) -> RoadIncidentRepositoryInterface:
    if db is not None:
        return SQLAlchemyRoadIncidentRepository(db)
    return _in_memory_repository


def get_traffic_provider() -> TrafficProvider:
    return _provider_instance


def get_road_intelligence_service(
    repo: RoadIncidentRepositoryInterface = Depends(get_road_incident_repository),
    provider: TrafficProvider = Depends(get_traffic_provider),
) -> RoadIntelligenceService:
    return RoadIntelligenceService(repository=repo, publisher=default_event_publisher)


def get_road_monitor(
    service: RoadIntelligenceService = Depends(get_road_intelligence_service),
    provider: TrafficProvider = Depends(get_traffic_provider),
) -> RoadMonitorService:
    global _monitor_instance
    if _monitor_instance.service != service or _monitor_instance.provider != provider:
        _monitor_instance = RoadMonitorService(provider=provider, service=service)
    return _monitor_instance


def get_routing_client() -> TomTomRoutingClient:
    return _routing_client_instance


# ==============================================================================
# Request/Response Schemas for Routing Preparation
# ==============================================================================


class RouteCalculationRequest(BaseModel):
    origin_lat: float = Field(..., ge=-90.0, le=90.0)
    origin_lon: float = Field(..., ge=-180.0, le=180.0)
    dest_lat: float = Field(..., ge=-90.0, le=90.0)
    dest_lon: float = Field(..., ge=-180.0, le=180.0)
    max_alternatives: int = Field(default=1, ge=0, le=3)
    vehicle_type: str = Field(default="car", description="'car', 'van', or 'truck'")
    vehicle_weight_kg: Optional[float] = Field(default=None, ge=0.0)
    vehicle_height_m: Optional[float] = Field(default=None, ge=0.0)


# ==============================================================================
# Endpoints
# ==============================================================================


@router.get(
    "/status",
    response_model=RoadIntelligenceStatus,
    summary="Get Road Intelligence Configuration & Monitor Status",
)
async def get_status(
    monitor: RoadMonitorService = Depends(get_road_monitor),
) -> RoadIntelligenceStatus:
    """
    Returns the real-time status of the road intelligence module,
    including provider configuration, monitor heartbeat, and active incident counts.
    Never exposes API secrets.
    """
    return await monitor.get_status()


@router.get(
    "/incidents",
    response_model=Dict[str, Any],
    summary="List Active and Historical Road Incidents",
)
async def list_incidents(
    incident_type: Optional[FleetForgeIncidentType] = None,
    severity: Optional[IncidentSeverity] = None,
    incident_status: Optional[RoadIncidentStatus] = Query(None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: RoadIntelligenceService = Depends(get_road_intelligence_service),
):
    """
    Queries detected road incidents with optional filtering by type, severity, and status.
    """
    items, total = await service.list_incidents(
        incident_type=incident_type,
        severity=severity,
        status=incident_status,
        limit=limit,
        offset=offset,
    )
    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get(
    "/incidents/{incident_id}",
    response_model=RoadIncidentRead,
    summary="Get Road Incident Details",
)
async def get_incident(
    incident_id: uuid.UUID,
    service: RoadIntelligenceService = Depends(get_road_intelligence_service),
) -> RoadIncidentRead:
    """
    Retrieves full details for a specific road incident including
    GeoJSON geometry, affected road segments, and delay magnitude.
    """
    incident = await service.get_incident(incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Road incident with ID '{incident_id}' was not found.",
        )
    return incident


@router.get(
    "/impact-feed",
    response_model=List[RoadIncidentImpactView],
    summary="Get Active Incident Impact Feed for Fleet Impact Intelligence",
)
async def get_impact_feed(
    service: RoadIntelligenceService = Depends(get_road_intelligence_service),
) -> List[RoadIncidentImpactView]:
    """
    Dedicated programmatic interface for Module 4 (Fleet Impact Intelligence).
    Exposes active incidents with precise geometry, road identifiers, severity,
    and freshness for topological route intersection computation.
    """
    return await service.get_active_incidents_for_impact()


@router.get(
    "/events/recent",
    response_model=List[Dict[str, Any]],
    summary="Get Recent Frontend Broadcast Events",
)
async def get_recent_events(
    publisher: RoadIncidentEventPublisher = Depends(get_event_publisher),
) -> List[Dict[str, Any]]:
    """
    Returns recent broadcasted frontend events conforming to the Phase 6 contract.
    """
    events = publisher.get_recent_events(limit=30)
    return [ev.to_frontend_dict() for ev in events]


@router.post(
    "/monitor/poll",
    response_model=Dict[str, Any],
    summary="Trigger Manual Incident Poll Cycle",
)
async def trigger_poll(
    min_lon: Optional[float] = Query(None, ge=-180.0, le=180.0),
    min_lat: Optional[float] = Query(None, ge=-90.0, le=90.0),
    max_lon: Optional[float] = Query(None, ge=-180.0, le=180.0),
    max_lat: Optional[float] = Query(None, ge=-90.0, le=90.0),
    monitor: RoadMonitorService = Depends(get_road_monitor),
):
    """
    Manually triggers an incident discovery poll for a corridor or custom bounding box.
    If the external provider is not configured, returns HTTP 503.
    """
    if not monitor.provider.is_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"External traffic provider '{monitor.provider.provider_name}' is not configured. "
                "Set the TOMTOM_API_KEY environment variable to enable live road incident detection."
            ),
        )

    custom_bbox = None
    if all(x is not None for x in [min_lon, min_lat, max_lon, max_lat]):
        custom_bbox = BoundingBox(
            min_lon=min_lon, min_lat=min_lat, max_lon=max_lon, max_lat=max_lat
        )

    result = await monitor.poll_once(custom_bbox=custom_bbox)
    if result.get("status") == "error":
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Provider request failed: {result.get('error')}",
        )
    return result


@router.post(
    "/monitor/start",
    summary="Start Background Road Monitor",
)
async def start_monitor(
    monitor: RoadMonitorService = Depends(get_road_monitor),
):
    """Starts the continuous background polling worker with leader locking."""
    if not monitor.provider.is_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Cannot start monitor: TOMTOM_API_KEY is not configured.",
        )
    started = monitor.start()
    return {"status": "started" if started else "already_running"}


@router.post(
    "/monitor/stop",
    summary="Stop Background Road Monitor",
)
async def stop_monitor(
    monitor: RoadMonitorService = Depends(get_road_monitor),
):
    """Stops the continuous background polling worker and releases leader lock."""
    stopped = monitor.stop()
    return {"status": "stopped" if stopped else "already_stopped"}


@router.post(
    "/routing/calculate",
    response_model=RouteCalculationResult,
    summary="Calculate Route with Primary and Alternative Paths (Phase 5 Preparation)",
)
async def calculate_route(
    req: RouteCalculationRequest,
    routing_client: TomTomRoutingClient = Depends(get_routing_client),
) -> RouteCalculationResult:
    """
    Calculates primary and alternative routes via TomTom Calculate Route service.
    Exposes distance, travel time, traffic delays, and route geometry.
    """
    if not routing_client.is_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="TomTom routing service is unconfigured. Set TOMTOM_API_KEY environment variable.",
        )

    origin = RoutePoint(latitude=req.origin_lat, longitude=req.origin_lon)
    destination = RoutePoint(latitude=req.dest_lat, longitude=req.dest_lon)

    try:
        result = await routing_client.calculate_route(
            origin=origin,
            destination=destination,
            max_alternatives=req.max_alternatives,
            vehicle_type=req.vehicle_type,
            vehicle_weight_kg=req.vehicle_weight_kg,
            vehicle_height_m=req.vehicle_height_m,
        )
        return result
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Route calculation failed: {exc}",
        )
