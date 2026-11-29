import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.actions.policies import ActionType, AutonomyLevel
from app.modules.actions.repository import InMemoryActionRepository
from app.modules.actions.schemas import ActionCreate, ActionStatus
from app.modules.actions.service import ActionService
from app.modules.analytics.service import AnalyticsService
from app.modules.fleet.in_memory_repository import InMemoryFleetRepository
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus
from app.modules.fuel.models import FuelRecord
from app.modules.fuel.repository import InMemoryFuelRepository
from app.modules.incidents.models import Incident
from app.modules.incidents.orchestrator import IncidentResponseOrchestrator
from app.modules.incidents.repository import InMemoryIncidentRepository
from app.modules.routing.models import PlannedRoute
from app.modules.routing.repository import InMemoryRouteRepository
from app.modules.routing.router import get_route_intelligence_service
from app.modules.routing.service import RouteIntelligenceService
from app.modules.routing.tomtom_router import CalculatedRouteOption, RouteCalculationResult, RoutePoint
from app.modules.tyres.models import TyreRecord
from app.modules.tyres.repository import InMemoryTyreRepository
from app.modules.verification.repository import InMemoryVerificationRepository
from app.modules.verification.schemas import VerificationStatus
from app.modules.verification.service import VerificationService

client = TestClient(app)


class StubRoutingProvider:
    async def calculate_route(self, origin, destination, max_alternatives=2, **kwargs):
        # Primary route passes straight through hazard at (79.112405, 14.645547)
        primary = CalculatedRouteOption(
            is_primary=True,
            distance_meters=10000.0,
            travel_time_seconds=600.0,
            geometry_geojson={"type": "LineString", "coordinates": [[79.10, 14.645547], [79.112405, 14.645547], [79.15, 14.645547]]},
            coordinates=[[79.10, 14.645547], [79.112405, 14.645547], [79.15, 14.645547]],
        )
        # Alternative bypasses 5km north of hazard
        alt = CalculatedRouteOption(
            is_primary=False,
            distance_meters=11200.0,
            travel_time_seconds=660.0,
            geometry_geojson={"type": "LineString", "coordinates": [[79.10, 14.645547], [79.12, 14.695000], [79.15, 14.645547]]},
            coordinates=[[79.10, 14.645547], [79.12, 14.695000], [79.15, 14.645547]],
        )
        return RouteCalculationResult(
            origin=origin,
            destination=destination,
            primary_route=primary,
            alternative_routes=[alt],
        )


def test_get_routes_endpoint_contract():
    repo = InMemoryRouteRepository()
    service = RouteIntelligenceService(repository=repo, provider=StubRoutingProvider())
    app.dependency_overrides[get_route_intelligence_service] = lambda: service
    try:
        res = client.get("/api/v1/routes")
        assert res.status_code == 200
        data = res.json()
        assert "routes" in data
        assert "proposals" in data
        assert data["total_active_routes"] == 0
    finally:
        app.dependency_overrides.pop(get_route_intelligence_service, None)


@pytest.mark.asyncio
async def test_action_dispatch_executes_reroute_and_stop_safely():
    fleet_repo = InMemoryFleetRepository()
    route_repo = InMemoryRouteRepository()
    route_service = RouteIntelligenceService(repository=route_repo, provider=StubRoutingProvider())
    action_repo = InMemoryActionRepository()
    action_service = ActionService(
        repository=action_repo,
        route_service=route_service,
        fleet_repo=fleet_repo,
    )
    ver_repo = InMemoryVerificationRepository()
    ver_service = VerificationService(
        repository=ver_repo,
        action_service=action_service,
        route_service=route_service,
        fleet_repo=fleet_repo,
    )

    now = datetime.now(timezone.utc)
    veh = Vehicle(
        id=uuid.uuid4(),
        vehicle_id="FF-656",
        vehicle_type="Heavy Truck",
        registration_number="AP-01-FF-656",
        make="Volvo",
        model="FH16",
        status=VehicleStatus.MOVING,
        current_speed=65.0,
        latitude=14.645547,
        longitude=79.10,
        heading=90.0,
        created_at=now,
        updated_at=now,
    )
    fleet_repo.vehicles[veh.vehicle_id] = veh

    # Create STOP_SAFELY action requiring approval -> verify PENDING before dispatch -> approve -> dispatch -> verify VERIFIED from live DB state
    stop_act = await action_service.create_action(
        ActionCreate(
            vehicle_id="FF-656",
            action_type=ActionType.STOP_SAFELY,
            autonomy_level=AutonomyLevel.LEVEL_1,
            approval_required=True,
            reason="Hazard ahead",
            policy_applied="POLICY_STOP_TEST",
        )
    )
    pending_ver = await ver_service.verify_action(action_id=stop_act.id, action_obj=stop_act)
    assert pending_ver.status == VerificationStatus.PENDING.value

    await action_service.approve_action(stop_act.id, approved_by="dispatcher")
    await action_service.dispatch_action(stop_act.id, dispatched_by="dispatcher")

    updated_veh = await fleet_repo.get_by_vehicle_id("FF-656")
    assert updated_veh.current_speed == 0.0
    assert updated_veh.status == VehicleStatus.WARNING

    verified = await ver_service.verify_action(action_id=stop_act.id, action_obj=stop_act)
    assert verified.status == VerificationStatus.VERIFIED.value


@pytest.mark.asyncio
async def test_full_orchestrator_incident_to_verification_and_analytics():
    fleet_repo = InMemoryFleetRepository()
    route_repo = InMemoryRouteRepository()
    action_repo = InMemoryActionRepository()
    ver_repo = InMemoryVerificationRepository()
    inc_repo = InMemoryIncidentRepository()
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()

    now = datetime.now(timezone.utc)
    veh = Vehicle(
        id=uuid.uuid4(),
        vehicle_id="FF-656",
        vehicle_type="Heavy Truck",
        registration_number="AP-01-FF-656",
        make="Volvo",
        model="FH16",
        status=VehicleStatus.MOVING,
        current_speed=60.0,
        latitude=14.645547,
        longitude=79.105000,
        heading=90.0,
        created_at=now,
        updated_at=now,
    )
    fleet_repo.vehicles[veh.vehicle_id] = veh

    planned = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-656",
        origin={"type": "Point", "coordinates": [79.10, 14.645547]},
        destination={"type": "Point", "coordinates": [79.15, 14.645547]},
        route_coordinates=[[79.10, 14.645547], [79.112405, 14.645547], [79.15, 14.645547]],
        scheduled_departure=now,
        scheduled_eta=now + timedelta(minutes=15),
        distance_meters=10000.0,
        estimated_duration_seconds=600.0,
        source="test",
        status="ACTIVE",
        version=1,
        created_at=now,
        updated_at=now,
    )
    await route_repo.save_route(planned)

    await fuel_repo.save_fuel_record(
        FuelRecord(vehicle_id="FF-656", timestamp=now, fuel_level_pct=75.0, fuel_consumption_lph=26.0)
    )
    await tyre_repo.save_tyre_record(
        TyreRecord(vehicle_id="FF-656", timestamp=now, pressure_front_psi=35.0, pressure_rear_psi=35.0)
    )

    incident = Incident(
        id=uuid.uuid4(),
        incident_type="ACCIDENT",
        severity="HIGH",
        status="ACTIVE",
        title="Test Corridor Accident",
        description="Orchestrator E2E test",
        location={"latitude": 14.645547, "longitude": 79.112405, "radius_meters": 1000},
        latitude=14.645547,
        longitude=79.112405,
        radius_meters=1000.0,
        affected_roads=[],
        source="MANUAL",
        created_at=now,
        updated_at=now,
    )
    await inc_repo.save(incident)

    orchestrator = IncidentResponseOrchestrator(
        fleet_repo=fleet_repo,
        route_repo=route_repo,
        action_repo=action_repo,
        verification_repo=ver_repo,
        route_provider=StubRoutingProvider(),
        autonomy_level=AutonomyLevel.LEVEL_2,
    )
    summary = await orchestrator.orchestrate_incident(incident)
    assert summary["vehicles_evaluated"] >= 1
    assert summary["affected_count"] >= 1
    assert summary["proposals_generated"] >= 1
    assert summary["actions_created"] >= 1

    # Verify consolidated analytics aggregates across all repos cleanly
    analytics = AnalyticsService(
        fleet_repo=fleet_repo,
        incident_repo=inc_repo,
        action_repo=action_repo,
        route_repo=route_repo,
        verification_repo=ver_repo,
        fuel_repo=fuel_repo,
        tyre_repo=tyre_repo,
    )
    consolidated = await analytics.get_consolidated_summary()
    assert consolidated.fleet.total_vehicles >= 1
    assert consolidated.incidents.total_active_incidents == 1
    actions_saved, total_actions = await action_repo.list_actions(limit=50)
    assert total_actions >= 1
    assert len(actions_saved) >= 1
    assert consolidated.fuel.total_vehicles_tracked == 1
    assert consolidated.tyres.total_vehicles_tracked == 1
