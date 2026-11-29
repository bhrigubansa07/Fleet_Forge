import logging
from typing import Any, Dict
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.actions.repository import SQLAlchemyActionRepository
from app.modules.actions.router import get_action_repository
from app.modules.analytics.schemas import (
    ActionMetrics,
    ConsolidatedAnalyticsSummary,
    FleetMetrics,
    IncidentMetrics,
    RoutePerformanceMetrics,
)
from app.modules.analytics.service import AnalyticsService
from app.modules.fleet.repository import SQLAlchemyFleetRepository
from app.modules.fleet.router import get_fleet_repository
from app.modules.fuel.router import get_fuel_repository
from app.modules.incidents.repository import SQLAlchemyIncidentRepository
from app.modules.incidents.router import get_incident_repository
from app.modules.routing.repository import SQLAlchemyRouteRepository
from app.modules.routing.router import get_route_repository
from app.modules.tyres.router import get_tyre_repository
from app.modules.verification.repository import SQLAlchemyVerificationRepository
from app.modules.verification.router import get_verification_repository

logger = logging.getLogger("fleetforge.analytics.router")

router = APIRouter(prefix="/analytics", tags=["Analytics"])

_service_instance = AnalyticsService()


def get_analytics_service(
    fleet_repo=Depends(get_fleet_repository),
    incident_repo=Depends(get_incident_repository),
    action_repo=Depends(get_action_repository),
    route_repo=Depends(get_route_repository),
    verification_repo=Depends(get_verification_repository),
    fuel_repo=Depends(get_fuel_repository),
    tyre_repo=Depends(get_tyre_repository),
) -> AnalyticsService:
    return AnalyticsService(
        fleet_repo=fleet_repo,
        incident_repo=incident_repo,
        action_repo=action_repo,
        route_repo=route_repo,
        verification_repo=verification_repo,
        fuel_repo=fuel_repo,
        tyre_repo=tyre_repo,
    )


_cached_analytics_summary: Optional[tuple] = None
_ANALYTICS_CACHE_TTL: float = 10.0


@router.get(
    "/overview",
    response_model=ConsolidatedAnalyticsSummary,
    summary="Get Consolidated Fleet Intelligence KPIs",
)
@router.get(
    "/summary",
    response_model=ConsolidatedAnalyticsSummary,
    summary="Get Consolidated Fleet Intelligence KPIs (Dashboard Alias)",
)
async def get_analytics_overview(
    service: AnalyticsService = Depends(get_analytics_service),
) -> ConsolidatedAnalyticsSummary:
    """Returns dynamic high-level operational KPIs computed from persisted database tables."""
    global _cached_analytics_summary
    import time
    now = time.time()
    if _cached_analytics_summary and (now - _cached_analytics_summary[0]) < _ANALYTICS_CACHE_TTL:
        return _cached_analytics_summary[1]
    res = await service.get_consolidated_summary()
    _cached_analytics_summary = (now, res)
    return res


@router.get(
    "/fleet",
    response_model=FleetMetrics,
    summary="Get Fleet Operational Asset Metrics",
)
async def get_fleet_analytics(
    service: AnalyticsService = Depends(get_analytics_service),
) -> FleetMetrics:
    """Returns moving vs stopped vs alert fleet distribution."""
    return await service.get_fleet_metrics()


@router.get(
    "/incidents",
    response_model=IncidentMetrics,
    summary="Get Incident Lifecycle and MTTR Metrics",
)
async def get_incident_analytics(
    service: AnalyticsService = Depends(get_analytics_service),
) -> IncidentMetrics:
    """Returns active incidents, severity counts, and resolution metrics."""
    return await service.get_incident_metrics()


@router.get(
    "/actions",
    response_model=ActionMetrics,
    summary="Get Autonomous Action and Verification Metrics",
)
async def get_action_analytics(
    service: AnalyticsService = Depends(get_analytics_service),
) -> ActionMetrics:
    """Returns action state distributions and human-in-the-loop approval percentages."""
    return await service.get_action_metrics()


@router.get(
    "/routes",
    response_model=RoutePerformanceMetrics,
    summary="Get Dynamic Route Intelligence Performance Metrics",
)
async def get_route_analytics(
    service: AnalyticsService = Depends(get_analytics_service),
) -> RoutePerformanceMetrics:
    """Returns bypass proposal acceptance rates and delay avoidance metrics."""
    return await service.get_route_metrics()
