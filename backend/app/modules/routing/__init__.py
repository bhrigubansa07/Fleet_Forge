"""
Module 5 & 6: Route Intelligence (app.modules.routing)
Geospatial graph computation, incident-aware bypass generation,
route proposal scoring, and persistent lifecycle management of planned routes.
"""

from app.modules.routing.models import PlannedRoute, RouteProposal
from app.modules.routing.schemas import (
    PlannedRouteCreate,
    PlannedRouteRead,
    RouteCalculateRequest,
    RouteComparisonCandidate,
    RouteComparisonResult,
    RouteProposalRead,
    RouteStatus,
)
from app.modules.routing.repository import (
    RouteRepositoryInterface,
    SQLAlchemyRouteRepository,
    InMemoryRouteRepository,
)
from app.modules.routing.service import RouteIntelligenceService
from app.modules.routing.providers.base import RoutingProvider
from app.modules.routing.providers.tomtom import TomTomRoutingProvider
from app.modules.routing.tomtom_router import (
    CalculatedRouteOption,
    RouteCalculationResult,
    RoutePoint,
    TomTomRoutingClient,
)
from app.modules.routing.router import router

__all__ = [
    "PlannedRoute",
    "RouteProposal",
    "PlannedRouteCreate",
    "PlannedRouteRead",
    "RouteCalculateRequest",
    "RouteComparisonCandidate",
    "RouteComparisonResult",
    "RouteProposalRead",
    "RouteStatus",
    "RouteRepositoryInterface",
    "SQLAlchemyRouteRepository",
    "InMemoryRouteRepository",
    "RouteIntelligenceService",
    "RoutingProvider",
    "TomTomRoutingProvider",
    "CalculatedRouteOption",
    "RouteCalculationResult",
    "RoutePoint",
    "TomTomRoutingClient",
    "router",
]
