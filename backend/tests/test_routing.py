import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.routing.models import PlannedRoute, RouteProposal
from app.modules.routing.providers.base import RoutingProvider
from app.modules.routing.repository import (
    InMemoryRouteRepository,
    RouteRepositoryInterface,
)
from app.modules.routing.router import (
    get_route_intelligence_service,
    get_route_repository,
)
from app.modules.routing.schemas import (
    PlannedRouteCreate,
    RouteStatus,
)
from app.modules.routing.service import RouteIntelligenceService
from app.modules.routing.tomtom_router import (
    CalculatedRouteOption,
    RouteCalculationResult,
    RoutePoint,
)

client = TestClient(app)

SAMPLE_SF_COORDS = [
    [-122.4200, 37.7700],
    [-122.4150, 37.7750],
    [-122.4100, 37.7800],
    [-122.4050, 37.7850],
    [-122.4000, 37.7900],
]

BYPASS_NORTH_COORDS = [
    [-122.4200, 37.7700],
    [-122.4250, 37.7850],  # Detours north around Market St
    [-122.4150, 37.7950],
    [-122.4000, 37.7900],
]

BLOCKED_ALTERNATIVE_COORDS = [
    [-122.4200, 37.7700],
    [-122.4120, 37.7780],  # Still runs straight through the hazard at [-122.4100, 37.7800]
    [-122.4100, 37.7800],
    [-122.4000, 37.7900],
]


class MockRoutingProvider(RoutingProvider):
    """Mock routing provider returning deterministic primary and bypass alternatives."""

    def __init__(self, bypass_coords=None):
        self.bypass_coords = bypass_coords or BYPASS_NORTH_COORDS

    @property
    def provider_name(self) -> str:
        return "mock_routing"

    @property
    def is_configured(self) -> bool:
        return True

    async def calculate_route(
        self,
        origin: RoutePoint,
        destination: RoutePoint,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg=None,
        vehicle_height_m=None,
    ) -> RouteCalculationResult:
        primary = CalculatedRouteOption(
            distance_meters=2800.0,
            travel_time_seconds=600.0,
            traffic_delay_seconds=0.0,
            geometry_geojson={"type": "LineString", "coordinates": SAMPLE_SF_COORDS},
            coordinates=SAMPLE_SF_COORDS,
        )
        alt = CalculatedRouteOption(
            distance_meters=3400.0,
            travel_time_seconds=750.0,
            traffic_delay_seconds=0.0,
            geometry_geojson={"type": "LineString", "coordinates": self.bypass_coords},
            coordinates=self.bypass_coords,
        )
        return RouteCalculationResult(
            origin=origin,
            destination=destination,
            primary_route=primary,
            alternative_routes=[alt],
        )


@pytest.fixture
def isolated_routing_stack():
    repo = InMemoryRouteRepository()
    provider = MockRoutingProvider()
    service = RouteIntelligenceService(repository=repo, provider=provider)

    app.dependency_overrides[get_route_repository] = lambda: repo
    app.dependency_overrides[get_route_intelligence_service] = lambda: service

    yield {"repo": repo, "service": service, "provider": provider}

    app.dependency_overrides.pop(get_route_repository, None)
    app.dependency_overrides.pop(get_route_intelligence_service, None)


@pytest.mark.asyncio
async def test_find_incident_aware_alternatives_clear_candidate(isolated_routing_stack):
    """
    When an alternative route successfully bypasses the road closure,
    it is marked CLEAR, scored positively, and selected as best_candidate.
    """
    repo = isolated_routing_stack["repo"]
    service = isolated_routing_stack["service"]

    # Seed active route
    now = datetime.now(timezone.utc)
    active_route = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=SAMPLE_SF_COORDS,
        distance_meters=2800.0,
        estimated_duration_seconds=600.0,
        scheduled_eta=now + timedelta(minutes=10),
        sla_deadline=now + timedelta(minutes=30),
        status="ACTIVE",
        version=1,
    )
    await repo.save_route(active_route)

    # Incident closure at [-122.4100, 37.7800]
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}
    inc_id = uuid.uuid4()

    res = await service.find_incident_aware_alternatives(
        vehicle_id="FF-219",
        incident_geometry=incident_geom,
        incident_id=inc_id,
    )

    assert res.vehicle_id == "FF-219"
    assert res.best_candidate is not None
    assert res.best_candidate.incident_intersection_status == "CLEAR"
    assert res.best_candidate.is_recommended is True
    assert res.best_candidate.recommendation_score > 50.0
    assert "Feasible bypass" in res.best_candidate.explanation


@pytest.mark.asyncio
async def test_hazard_intersection_candidate_rejected(isolated_routing_stack):
    """
    An alternative candidate that still passes through the confirmed closure
    must be rejected and scored 0.0 with explanation.
    """
    repo = isolated_routing_stack["repo"]
    # Mock provider returning an alternative that still intersects hazard
    service = RouteIntelligenceService(
        repository=repo,
        provider=MockRoutingProvider(bypass_coords=BLOCKED_ALTERNATIVE_COORDS),
    )

    active_route = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=SAMPLE_SF_COORDS,
        distance_meters=2800.0,
        estimated_duration_seconds=600.0,
        status="ACTIVE",
        version=1,
    )
    await repo.save_route(active_route)

    # Incident closure at [-122.4100, 37.7800]
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    res = await service.find_incident_aware_alternatives(
        vehicle_id="FF-219",
        incident_geometry=incident_geom,
    )

    # Both primary and alternative intersect the closure!
    assert res.best_candidate is None
    assert res.recommendation_strategy == "NO_FEASIBLE_ROUTE_ESCALATE"
    for cand in res.candidates:
        assert cand.incident_intersection_status == "INTERSECTS_HAZARD"
        assert cand.recommendation_score == 0.0


@pytest.mark.asyncio
async def test_route_proposal_approval_lifecycle_and_history(isolated_routing_stack):
    """
    Approving a route proposal elevates it to ACTIVE PlannedRoute (version 2),
    marks previous active route as SUPERSEDED, and marks proposal as APPROVED.
    """
    repo = isolated_routing_stack["repo"]
    service = isolated_routing_stack["service"]

    # Active route version 1
    active_route = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=SAMPLE_SF_COORDS,
        distance_meters=2800.0,
        estimated_duration_seconds=600.0,
        status="ACTIVE",
        version=1,
    )
    await repo.save_route(active_route)

    # Proposal
    proposal = RouteProposal(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        original_route_id=active_route.id,
        route_coordinates=BYPASS_NORTH_COORDS,
        distance_meters=3400.0,
        estimated_duration_seconds=750.0,
        traffic_delay_seconds=0.0,
        explanation="Detour north",
        status="PROPOSED",
    )
    await repo.save_proposal(proposal)

    # Approve
    activated = await service.approve_route(proposal.id, actor="dispatcher_dan")
    assert activated is not None
    assert activated.vehicle_id == "FF-219"
    assert activated.version == 2
    assert activated.status == "ACTIVE"

    # Previous route must now be SUPERSEDED
    old_route = await repo.get_route_by_id(active_route.id)
    assert old_route.status == "SUPERSEDED"

    # Proposal must be APPROVED
    prop = await repo.get_proposal(proposal.id)
    assert prop.status == "APPROVED"

    # History contains both versions
    history = await repo.list_vehicle_history("FF-219")
    assert len(history) == 2
    assert history[0].version == 2
    assert history[1].version == 1
