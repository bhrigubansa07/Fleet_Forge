import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.actions.models import Action
from app.modules.actions.repository import InMemoryActionRepository
from app.modules.analytics.router import get_analytics_service
from app.modules.analytics.service import AnalyticsService
from app.modules.fleet.models import Vehicle
from app.modules.fleet.repository import InMemoryFleetRepository
from app.modules.fleet.schemas import VehicleStatus
from app.modules.incidents.models import Incident
from app.modules.incidents.repository import InMemoryIncidentRepository
from app.modules.routing.models import PlannedRoute
from app.modules.routing.repository import InMemoryRouteRepository

client = TestClient(app)


@pytest.fixture
def isolated_analytics_stack():
    fleet_repo = InMemoryFleetRepository()
    incident_repo = InMemoryIncidentRepository()
    action_repo = InMemoryActionRepository()
    route_repo = InMemoryRouteRepository()

    service = AnalyticsService(
        fleet_repo=fleet_repo,
        incident_repo=incident_repo,
        action_repo=action_repo,
        route_repo=route_repo,
    )

    app.dependency_overrides[get_analytics_service] = lambda: service

    yield {
        "fleet_repo": fleet_repo,
        "incident_repo": incident_repo,
        "action_repo": action_repo,
        "route_repo": route_repo,
        "service": service,
    }

    app.dependency_overrides.pop(get_analytics_service, None)


@pytest.mark.asyncio
async def test_analytics_metrics_empty_dataset(isolated_analytics_stack):
    """Guarantees zero-division safety and sensible defaults on fresh or empty databases."""
    service = isolated_analytics_stack["service"]

    fleet = await service.get_fleet_metrics()
    assert fleet.total_vehicles == 0
    assert fleet.moving_vehicles == 0

    incidents = await service.get_incident_metrics()
    assert incidents.total_active_incidents == 0
    assert incidents.average_resolution_time_minutes == 0.0

    actions = await service.get_action_metrics()
    assert actions.proposed_actions == 0
    assert actions.human_approval_rate_percent == 0.0

    summary = await service.get_consolidated_summary()
    assert summary.fleet.total_vehicles == 0


@pytest.mark.asyncio
async def test_analytics_metrics_populated(isolated_analytics_stack):
    """Tests dynamic calculations from populated domain repositories."""
    fleet_repo = isolated_analytics_stack["fleet_repo"]
    incident_repo = isolated_analytics_stack["incident_repo"]
    action_repo = isolated_analytics_stack["action_repo"]
    service = isolated_analytics_stack["service"]

    # 1. Seed vehicles
    await fleet_repo.create_vehicle(
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-101",
            vehicle_type="Truck",
            registration_number="REG-101",
            make="Volvo",
            model="VNL",
            status=VehicleStatus.MOVING,
            current_speed=65.0,
        )
    )
    await fleet_repo.create_vehicle(
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-102",
            vehicle_type="Van",
            registration_number="REG-102",
            make="Ford",
            model="Transit",
            status=VehicleStatus.WARNING,
            current_speed=0.0,
        )
    )

    # 2. Seed incidents
    now = datetime.now(timezone.utc)
    await incident_repo.save(
        Incident(
            id=uuid.uuid4(),
            incident_type="ACCIDENT",
            severity="CRITICAL",
            status="ACTIVE",
            title="Bay Bridge Accident",
            description="Crash",
            location={"type": "Point", "coordinates": [-122.4, 37.8]},
            latitude=37.8,
            longitude=-122.4,
            source="tomtom",
            created_at=now - timedelta(minutes=45),
            updated_at=now,
        )
    )

    # 3. Seed actions
    await action_repo.save(
        Action(
            id=uuid.uuid4(),
            vehicle_id="FF-101",
            action_type="REROUTE",
            status="APPROVED",
            reason="Reroute",
            policy_applied="POLICY_REROUTE",
        )
    )
    await action_repo.save(
        Action(
            id=uuid.uuid4(),
            vehicle_id="FF-102",
            action_type="STOP_SAFELY",
            status="REJECTED",
            reason="Stop",
            policy_applied="POLICY_STOP",
        )
    )

    summary = await service.get_consolidated_summary()
    assert summary.fleet.total_vehicles == 2
    assert summary.fleet.moving_vehicles == 1
    assert summary.fleet.warning_vehicles == 1

    assert summary.incidents.total_active_incidents == 1
    assert summary.incidents.incidents_by_severity.get("CRITICAL") == 1

    assert summary.actions.approved_actions == 1
    assert summary.actions.rejected_actions == 1
    assert summary.actions.human_approval_rate_percent == 50.0  # 1 approved / 2 decided = 50%


def test_analytics_api_overview_endpoint(isolated_analytics_stack):
    """GET /analytics/overview returns 200 with full metrics payload."""
    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    assert "fleet" in data
    assert "incidents" in data
    assert "actions" in data
    assert "route_performance" in data


def test_analytics_api_summary_alias_endpoint(isolated_analytics_stack):
    """GET /analytics/summary alias returns identical 200 response with full metrics payload."""
    res = client.get("/api/v1/analytics/summary")
    assert res.status_code == 200
    data = res.json()
    assert "fleet" in data
    assert "incidents" in data
    assert "actions" in data
    assert "route_performance" in data
