import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.core.streaming import StreamEventType, default_streaming_broker
from app.modules.actions.models import Action
from app.modules.actions.policies import ActionType, AutonomyLevel
from app.modules.actions.repository import InMemoryActionRepository
from app.modules.actions.router import (
    get_action_repository,
    get_action_service,
)
from app.modules.actions.schemas import ActionStatus
from app.modules.actions.service import ActionService
from app.modules.analytics.router import get_analytics_service
from app.modules.analytics.service import AnalyticsService
from app.modules.fleet.models import Vehicle
from app.modules.fleet.repository import InMemoryFleetRepository
from app.modules.fleet.router import get_fleet_repository
from app.modules.fleet.schemas import VehicleCreate, VehicleStatus
from app.modules.fleet_impact.kinematics import ImpactThresholds
from app.modules.fleet_impact.route_registry import PersistentVehicleRouteRegistry
from app.modules.fleet_impact.schemas import ThreatTier, VehicleRoutePlan
from app.modules.fleet_impact.service import FleetImpactService, VehicleSnapshot
from app.modules.incidents.models import Incident
from app.modules.incidents.repository import InMemoryIncidentRepository
from app.modules.incidents.router import get_incident_repository, get_incident_service
from app.modules.incidents.schemas import (
    IncidentCreate,
    IncidentResolveRequest,
    IncidentSeverity,
    IncidentStatus,
    IncidentType,
)
from app.modules.incidents.service import IncidentService
from app.modules.routing.models import PlannedRoute
from app.modules.routing.providers.base import RoutingProvider
from app.modules.routing.repository import InMemoryRouteRepository
from app.modules.routing.router import get_route_intelligence_service, get_route_repository
from app.modules.routing.schemas import RouteStatus
from app.modules.routing.service import RouteIntelligenceService
from app.modules.routing.tomtom_router import CalculatedRouteOption, RouteCalculationResult, RoutePoint
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import InMemoryTelemetryRepository
from app.modules.telemetry.router import get_telemetry_repository
from app.modules.telemetry.schemas import TelemetryEventInput, TelemetryBatchIngestRequest
from app.modules.telemetry.service import TelemetryService
from app.modules.verification.models import ActionVerification
from app.modules.verification.repository import InMemoryVerificationRepository
from app.modules.verification.router import (
    get_verification_repository,
    get_verification_service,
)
from app.modules.verification.schemas import ActionVerificationRequest, VerificationStatus
from app.modules.verification.service import VerificationService

client = TestClient(app)

# ==============================================================================
# Simulation Coordinates & Corridors
# ==============================================================================

# Corridor A (Eastbound, FF-104)
CORRIDOR_A_ROUTE = [
    [-122.4200, 37.7600],
    [-122.4000, 37.7600],
    [-122.3800, 37.7600],
]

# Corridor B (Northbound, FF-219, will be blocked at [-122.4100, 37.7800])
CORRIDOR_B_ROUTE = [
    [-122.4200, 37.7700],
    [-122.4100, 37.7800],  # Hazard intersection
    [-122.4000, 37.7900],
]

# Corridor C (Southbound, FF-302, isolated on west side, clear)
CORRIDOR_C_ROUTE = [
    [-122.4500, 37.7900],
    [-122.4500, 37.7700],
    [-122.4500, 37.7500],
]

# Feasible Bypass Alternative for FF-219 (North detour avoiding [-122.4100, 37.7800] by > 800m)
CORRIDOR_B_BYPASS = [
    [-122.4150, 37.7750],
    [-122.4250, 37.7850],  # Detours northwest
    [-122.4150, 37.7950],
    [-122.4000, 37.7900],
]

CORRIDOR_B_INCIDENT_GEOM = {
    "type": "Point",
    "coordinates": [-122.4100, 37.7800],
}

CORRIDOR_A_INCIDENT_GEOM = {
    "type": "Point",
    "coordinates": [-122.3950, 37.7600],
}


class SimulationRoutingProvider(RoutingProvider):
    """Simulated routing provider delivering deterministic primary and bypass geometries."""

    @property
    def provider_name(self) -> str:
        return "simulation_tomtom"

    @property
    def is_configured(self) -> bool:
        return True

    async def calculate_route(
        self,
        origin: RoutePoint,
        destination: RoutePoint,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg: float | None = None,
        vehicle_height_m: float | None = None,
        avoid_unpaved_roads: bool = False,
    ) -> RouteCalculationResult:
        primary = CalculatedRouteOption(
            distance_meters=3500.0,
            travel_time_seconds=550.0,
            traffic_delay_seconds=900.0,
            geometry_geojson={"type": "LineString", "coordinates": CORRIDOR_B_ROUTE},
            coordinates=CORRIDOR_B_ROUTE,
        )
        alt1 = CalculatedRouteOption(
            distance_meters=4100.0,
            travel_time_seconds=680.0,
            traffic_delay_seconds=0.0,
            geometry_geojson={"type": "LineString", "coordinates": CORRIDOR_B_BYPASS},
            coordinates=CORRIDOR_B_BYPASS,
        )
        return RouteCalculationResult(
            origin=origin,
            destination=destination,
            primary_route=primary,
            alternative_routes=[alt1],
        )


@pytest.fixture
def e2e_simulation_environment():
    """Sets up an isolated, cross-module in-memory architecture stack for end-to-end testing."""
    fleet_repo = InMemoryFleetRepository()
    telemetry_repo = InMemoryTelemetryRepository()
    incident_repo = InMemoryIncidentRepository()
    route_repo = InMemoryRouteRepository()
    action_repo = InMemoryActionRepository()
    verification_repo = InMemoryVerificationRepository()

    # Route adapter
    route_registry = PersistentVehicleRouteRegistry(route_repo)

    # Services
    telemetry_service = TelemetryService(telemetry_repo)
    incident_service = IncidentService(incident_repo)
    routing_service = RouteIntelligenceService(
        repository=route_repo,
        provider=SimulationRoutingProvider(),
    )
    impact_service = FleetImpactService(
        route_registry=route_registry,
        thresholds=ImpactThresholds(
            direct_obstruction_buffer_m=150.0,
            approaching_distance_m=1000.0,
            approaching_time_seconds=60.0,
        ),
    )
    action_service = ActionService(
        repository=action_repo,
        default_autonomy_level=AutonomyLevel.LEVEL_1,
    )
    verification_service = VerificationService(
        repository=verification_repo,
        action_service=action_service,
        route_service=routing_service,
    )
    analytics_service = AnalyticsService(
        fleet_repo=fleet_repo,
        incident_repo=incident_repo,
        action_repo=action_repo,
        route_repo=route_repo,
    )

    # Dependency overrides for FastAPI test client
    app.dependency_overrides[get_fleet_repository] = lambda: fleet_repo
    app.dependency_overrides[get_telemetry_repository] = lambda: telemetry_repo
    app.dependency_overrides[get_incident_repository] = lambda: incident_repo
    app.dependency_overrides[get_incident_service] = lambda: incident_service
    app.dependency_overrides[get_route_repository] = lambda: route_repo
    app.dependency_overrides[get_route_intelligence_service] = lambda: routing_service
    app.dependency_overrides[get_action_repository] = lambda: action_repo
    app.dependency_overrides[get_action_service] = lambda: action_service
    app.dependency_overrides[get_verification_repository] = lambda: verification_repo
    app.dependency_overrides[get_verification_service] = lambda: verification_service
    app.dependency_overrides[get_analytics_service] = lambda: analytics_service

    yield {
        "fleet_repo": fleet_repo,
        "telemetry_repo": telemetry_repo,
        "incident_repo": incident_repo,
        "route_repo": route_repo,
        "action_repo": action_repo,
        "verification_repo": verification_repo,
        "route_registry": route_registry,
        "telemetry_service": telemetry_service,
        "incident_service": incident_service,
        "routing_service": routing_service,
        "impact_service": impact_service,
        "action_service": action_service,
        "verification_service": verification_service,
        "analytics_service": analytics_service,
    }

    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_full_autonomous_incident_response_lifecycle(e2e_simulation_environment):
    """
    Executes and validates the complete 14-step incident-response lifecycle
    across FleetForge's modular architecture in full simulated execution mode.
    """
    env = e2e_simulation_environment
    fleet_repo = env["fleet_repo"]
    telemetry_service = env["telemetry_service"]
    route_repo = env["route_repo"]
    route_registry = env["route_registry"]
    incident_service = env["incident_service"]
    impact_service = env["impact_service"]
    routing_service = env["routing_service"]
    action_service = env["action_service"]
    verification_service = env["verification_service"]
    analytics_service = env["analytics_service"]

    # --------------------------------------------------------------------------
    # Step 1: Register 3 Vehicles (FF-104, FF-219, FF-302)
    # --------------------------------------------------------------------------
    now_utc = datetime.now(timezone.utc)
    v1_create = VehicleCreate(
        vehicle_id="FF-104",
        vehicle_type="Delivery Van",
        registration_number="CA-104-FF",
        make="Ford",
        model="E-Transit",
        status=VehicleStatus.MOVING,
        current_speed=40.0,
        latitude=37.7600,
        longitude=-122.4050,
        heading=90.0,
        assigned_driver="Alice Miller",
        assigned_delivery="DEL-A-104",
    )
    v2_create = VehicleCreate(
        vehicle_id="FF-219",
        vehicle_type="Heavy Truck",
        registration_number="CA-219-FF",
        make="Volvo",
        model="VNL 860",
        status=VehicleStatus.MOVING,
        current_speed=35.0,
        latitude=37.7750,
        longitude=-122.4150,
        heading=45.0,
        assigned_driver="Bob Vance",
        assigned_delivery="DEL-B-219",
    )
    v3_create = VehicleCreate(
        vehicle_id="FF-302",
        vehicle_type="Cargo Van",
        registration_number="CA-302-FF",
        make="Mercedes-Benz",
        model="Sprinter",
        status=VehicleStatus.MOVING,
        current_speed=45.0,
        latitude=37.7800,
        longitude=-122.4500,
        heading=180.0,
        assigned_driver="Charlie Diaz",
        assigned_delivery="DEL-C-302",
    )

    v1 = await fleet_repo.create(v1_create)
    v2 = await fleet_repo.create(v2_create)
    v3 = await fleet_repo.create(v3_create)

    overview = await fleet_repo.get_overview_counts()
    assert overview["total_vehicles"] == 3
    assert overview["moving_vehicles"] == 3

    # --------------------------------------------------------------------------
    # Step 2: Ingest Initial Telemetry for all 3 vehicles
    # --------------------------------------------------------------------------
    t1_input = TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id="FF-104",
        timestamp=now_utc - timedelta(seconds=10),
        latitude=37.7600,
        longitude=-122.4050,
        speed=40.0,
        heading=90.0,
        engine_temperature=88.5,
        fuel_level_percent=78.0,
    )
    t2_input = TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id="FF-219",
        timestamp=now_utc - timedelta(seconds=10),
        latitude=37.7750,
        longitude=-122.4150,
        speed=35.0,
        heading=45.0,
        engine_temperature=92.0,
        fuel_level_percent=64.0,
    )
    t3_input = TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id="FF-302",
        timestamp=now_utc - timedelta(seconds=10),
        latitude=37.7800,
        longitude=-122.4500,
        speed=45.0,
        heading=180.0,
        engine_temperature=85.0,
        fuel_level_percent=89.0,
    )

    ingest_result = await telemetry_service.ingest_batch(
        TelemetryBatchIngestRequest(events=[t1_input, t2_input, t3_input])
    )
    assert ingest_result.ingested_count == 3
    assert ingest_result.duplicate_count == 0

    # --------------------------------------------------------------------------
    # Step 3: Persist Planned Routes for all 3 Vehicles
    # --------------------------------------------------------------------------
    r1 = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        shipment_id="DEL-A-104",
        origin={"coordinates": [-122.4200, 37.7600]},
        destination={"coordinates": [-122.3800, 37.7600]},
        route_coordinates=CORRIDOR_A_ROUTE,
        distance_meters=4000.0,
        estimated_duration_seconds=600.0,
        scheduled_eta=now_utc + timedelta(minutes=10),
        sla_deadline=now_utc + timedelta(minutes=25),
        status="ACTIVE",
        version=1,
    )
    r2 = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        shipment_id="DEL-B-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=CORRIDOR_B_ROUTE,
        distance_meters=3500.0,
        estimated_duration_seconds=550.0,
        scheduled_eta=now_utc + timedelta(minutes=9),
        sla_deadline=now_utc + timedelta(minutes=20),
        status="ACTIVE",
        version=1,
    )
    r3 = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-302",
        shipment_id="DEL-C-302",
        origin={"coordinates": [-122.4500, 37.7900]},
        destination={"coordinates": [-122.4500, 37.7500]},
        route_coordinates=CORRIDOR_C_ROUTE,
        distance_meters=4800.0,
        estimated_duration_seconds=700.0,
        scheduled_eta=now_utc + timedelta(minutes=12),
        sla_deadline=now_utc + timedelta(minutes=30),
        status="ACTIVE",
        version=1,
    )

    await route_repo.save_route(r1)
    await route_repo.activate_route(r1.id)
    await route_repo.save_route(r2)
    await route_repo.activate_route(r2.id)
    await route_repo.save_route(r3)
    await route_repo.activate_route(r3.id)

    # --------------------------------------------------------------------------
    # Step 4: Simulate Road Incident Detection (Corridor B closure & Corridor A congestion)
    # --------------------------------------------------------------------------
    inc_b_id = uuid.uuid4()
    inc_b = await incident_service.create_incident(
        IncidentCreate(
            incident_type=IncidentType.ROAD_OBSTRUCTION,
            severity=IncidentSeverity.CRITICAL,
            title="Full Road Closure on Corridor B (Market / 8th St)",
            description="Major infrastructure repair blocking all northbound lanes.",
            latitude=37.7800,
            longitude=-122.4100,
            location=CORRIDOR_B_INCIDENT_GEOM,
            affected_roads=["Market St", "8th St"],
            delay_seconds=1200,
            source="tomtom",
            source_id="tt-closure-corridor-b",
        )
    )

    inc_a_id = uuid.uuid4()
    inc_a = await incident_service.create_incident(
        IncidentCreate(
            incident_type=IncidentType.TRAFFIC_CONGESTION,
            severity=IncidentSeverity.HIGH,
            title="Heavy Bottleneck Congestion on Corridor A",
            description="Lane restrictions causing traffic spillover.",
            latitude=37.7600,
            longitude=-122.3950,
            location=CORRIDOR_A_INCIDENT_GEOM,
            affected_roads=["Corridor A Expressway"],
            delay_seconds=450,
            source="tomtom",
            source_id="tt-congestion-corridor-a",
        )
    )

    # --------------------------------------------------------------------------
    # Step 5: Verify Incident Management records both active incidents
    # --------------------------------------------------------------------------
    assert inc_b.status == IncidentStatus.ACTIVE.value
    assert inc_b.severity == IncidentSeverity.CRITICAL.value
    assert inc_a.status == IncidentStatus.ACTIVE.value
    assert inc_a.severity == IncidentSeverity.HIGH.value

    active_incidents, total = await incident_service.list_incidents(
        status=IncidentStatus.ACTIVE.value
    )
    assert len(active_incidents) == 2
    assert total == 2

    # --------------------------------------------------------------------------
    # Step 6: Verify Fleet Impact Intelligence classifies all 3 vehicles correctly
    # --------------------------------------------------------------------------
    snapshots = [
        VehicleSnapshot(vehicle_id="FF-104", latitude=37.7600, longitude=-122.4050, speed_kmh=40.0, heading=90.0, assigned_delivery="DEL-A-104"),
        VehicleSnapshot(vehicle_id="FF-219", latitude=37.7750, longitude=-122.4150, speed_kmh=35.0, heading=45.0, assigned_delivery="DEL-B-219"),
        VehicleSnapshot(vehicle_id="FF-302", latitude=37.7800, longitude=-122.4500, speed_kmh=45.0, heading=180.0, assigned_delivery="DEL-C-302"),
    ]

    # Evaluate impact for critical closure on Corridor B
    impact_b = await impact_service.assess_fleet_impact_for_incident(
        incident_id=inc_b.id,
        geometry=CORRIDOR_B_INCIDENT_GEOM,
        incident_type="ROAD_CLOSURE",
        severity="CRITICAL",
        delay_seconds=1200,
        fleet_vehicles=snapshots,
    )

    assert impact_b.affected_vehicles_count >= 1
    assert (impact_b.tier_2_obstructed_count + impact_b.tier_1_approaching_count) >= 1
    # Check FF-219
    ff_219_eval = next((v for v in impact_b.affected_vehicles if v.vehicle_id == "FF-219"), None)
    assert ff_219_eval is not None
    assert ff_219_eval.threat_tier == ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED
    assert ff_219_eval.is_affected is True

    # Check FF-302 on west corridor
    ff_302_eval = next((v for v in impact_b.unaffected_vehicles if v.vehicle_id == "FF-302"), None)
    assert ff_302_eval is not None
    assert ff_302_eval.threat_tier == ThreatTier.UNAFFECTED

    # Evaluate impact for Corridor A
    impact_a = await impact_service.assess_fleet_impact_for_incident(
        incident_id=inc_a.id,
        geometry=CORRIDOR_A_INCIDENT_GEOM,
        incident_type="CONGESTION",
        severity="MAJOR",
        delay_seconds=450,
        fleet_vehicles=snapshots,
    )
    ff_104_eval = next((v for v in impact_a.affected_vehicles if v.vehicle_id == "FF-104"), None)
    assert ff_104_eval is not None
    assert ff_104_eval.threat_tier in [ThreatTier.APPROACHING_OBSTRUCTION, ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED]

    # --------------------------------------------------------------------------
    # Step 7: Verify Route Intelligence generates alternative bypass for FF-219
    # --------------------------------------------------------------------------
    comparison = await routing_service.find_incident_aware_alternatives(
        vehicle_id="FF-219",
        incident_geometry=CORRIDOR_B_INCIDENT_GEOM,
        incident_id=inc_b.id,
        current_vehicle_lat=37.7750,
        current_vehicle_lon=-122.4150,
    )

    assert len(comparison.candidates) >= 1
    # Look for recommended bypass
    viable_proposal = next((c for c in comparison.candidates if c.incident_intersection_status == "CLEAR"), None)
    assert viable_proposal is not None
    assert viable_proposal.recommendation_score > 50.0
    assert viable_proposal.delta_distance_meters > 0

    # Proposal persisted in database
    saved_proposal = await route_repo.get_proposal(viable_proposal.route_id)
    assert saved_proposal is not None
    assert saved_proposal.status == RouteStatus.PROPOSED.value

    # --------------------------------------------------------------------------
    # Step 8: Autonomous Action Engine proposes governed actions
    # --------------------------------------------------------------------------
    actions = await action_service.evaluate_impact_and_propose_actions(
        impact_result=impact_b,
        autonomy_level=AutonomyLevel.LEVEL_1,
        proposed_routes_map={"FF-219": viable_proposal.route_id},
    )

    assert len(actions) >= 1
    ff_219_action = next((a for a in actions if a.vehicle_id == "FF-219"), None)
    assert ff_219_action is not None
    assert ff_219_action.action_type == ActionType.REROUTE.value
    assert ff_219_action.status == ActionStatus.PENDING_APPROVAL.value
    assert ff_219_action.approval_required is True
    assert ff_219_action.execution_mode == "SIMULATED"

    # --------------------------------------------------------------------------
    # Step 9: Simulate Dispatcher Approval of FF-219 Reroute
    # --------------------------------------------------------------------------
    approved_action = await action_service.approve_action(
        action_id=ff_219_action.id,
        approved_by="dispatcher_dan",
    )
    assert approved_action.status == ActionStatus.APPROVED.value
    assert approved_action.approved_by == "dispatcher_dan"

    # Activate alternative route proposal
    new_active_route = await routing_service.approve_route(
        proposal_id=viable_proposal.route_id,
        actor="dispatcher_dan",
    )
    assert new_active_route.status == RouteStatus.ACTIVE.value
    assert new_active_route.version == 2
    # Prior route should be superseded
    old_route = await route_repo.get_route_by_id(r2.id)
    assert old_route.status == RouteStatus.SUPERSEDED.value

    # --------------------------------------------------------------------------
    # Step 10: Dispatch Simulated Action to Vehicle
    # --------------------------------------------------------------------------
    dispatched_action = await action_service.dispatch_action(
        action_id=ff_219_action.id,
        dispatched_by="dispatcher_dan",
    )
    assert dispatched_action.status == ActionStatus.DISPATCHED.value
    assert dispatched_action.execution_mode == "SIMULATED"

    # --------------------------------------------------------------------------
    # Step 11: Ingest Telemetry reflecting vehicle executing alternative bypass
    # --------------------------------------------------------------------------
    # FF-219 is now safely progressing northwest along CORRIDOR_B_BYPASS
    t2_bypass = TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id="FF-219",
        timestamp=now_utc + timedelta(seconds=60),
        latitude=37.7850,
        longitude=-122.4250,  # Northwest waypoint avoiding the hazard
        speed=32.0,
        heading=350.0,
        engine_temperature=91.0,
        fuel_level_percent=63.0,
    )
    ingest_bypass = await telemetry_service.ingest_batch(
        TelemetryBatchIngestRequest(events=[t2_bypass])
    )
    assert ingest_bypass.ingested_count == 1

    # --------------------------------------------------------------------------
    # Step 12: Verification Engine confirms closed-loop simulated execution
    # --------------------------------------------------------------------------
    verification_req = ActionVerificationRequest(
        action_id=ff_219_action.id,
        observed_vehicle_status="MOVING",
        observed_speed_kmh=32.0,
        observed_latitude=37.7850,
        observed_longitude=-122.4250,
        observed_heading=350.0,
        active_route_id=new_active_route.id,
    )

    verification = await verification_service.verify_action(
        action_id=ff_219_action.id,
        req=verification_req,
        action_obj=dispatched_action,
        active_route=new_active_route,
        incident_geometry=CORRIDOR_B_INCIDENT_GEOM,
    )

    assert verification.status == VerificationStatus.VERIFIED
    assert verification.evidence["hazard_cleared"] is True
    assert verification.evidence["distance_to_hazard_m"] > 150.0

    # Ensure action state is now VERIFIED
    verified_action = await action_service.get_action(ff_219_action.id)
    assert verified_action.status == ActionStatus.VERIFIED.value

    # --------------------------------------------------------------------------
    # Step 13: Verify Analytics reflects full lifecycle metrics
    # --------------------------------------------------------------------------
    analytics_summary = await analytics_service.get_consolidated_summary()
    assert analytics_summary.fleet.total_vehicles == 3
    assert analytics_summary.incidents.total_active_incidents == 2
    assert analytics_summary.actions.verified_actions >= 1
    assert analytics_summary.route_performance.proposals_generated >= 1

    # --------------------------------------------------------------------------
    # Step 14: Simulate Incident Clearance & Fleet Recovery
    # --------------------------------------------------------------------------
    resolved_incident = await incident_service.resolve_incident(
        incident_id=inc_b.id,
        req=IncidentResolveRequest(
            resolved_by="traffic_ops",
            resolution_notes="Hazard cleared and all lanes reopened.",
        ),
    )
    assert resolved_incident.status == IncidentStatus.RESOLVED.value

    # Re-evaluate fleet impact on cleared corridor
    recovered_impact = await impact_service.assess_fleet_impact_for_incident(
        incident_id=inc_b.id,
        geometry=CORRIDOR_B_INCIDENT_GEOM,
        incident_type="ROAD_CLOSURE",
        severity="LOW",
        delay_seconds=0,
        fleet_vehicles=[
            VehicleSnapshot(vehicle_id="FF-219", latitude=37.7850, longitude=-122.4250, speed_kmh=32.0, heading=350.0),
        ],
    )
    # The cleared incident no longer obstructs any vehicle
    assert recovered_impact.tier_2_obstructed_count == 0
    assert recovered_impact.affected_vehicles_count == 0
