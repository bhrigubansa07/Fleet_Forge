import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.actions.models import Action
from app.modules.actions.repository import InMemoryActionRepository
from app.modules.actions.schemas import ActionStatus
from app.modules.actions.service import ActionService
from app.modules.routing.models import PlannedRoute
from app.modules.verification.models import ActionVerification
from app.modules.verification.repository import (
    InMemoryVerificationRepository,
    VerificationRepositoryInterface,
)
from app.modules.verification.router import (
    get_verification_repository,
    get_verification_service,
)
from app.modules.verification.schemas import (
    ActionVerificationRequest,
    VerificationStatus,
)
from app.modules.verification.service import VerificationService

client = TestClient(app)

CLEAR_BYPASS_COORDS = [
    [-122.4200, 37.7700],
    [-122.4250, 37.7850],  # Detour north
    [-122.4150, 37.7950],
    [-122.4000, 37.7900],
]

BLOCKED_ROUTE_COORDS = [
    [-122.4200, 37.7700],
    [-122.4100, 37.7800],  # Intersects hazard directly!
    [-122.4000, 37.7900],
]


@pytest.fixture
def isolated_verification_stack():
    ver_repo = InMemoryVerificationRepository()
    action_repo = InMemoryActionRepository()
    action_service = ActionService(repository=action_repo)
    service = VerificationService(
        repository=ver_repo, action_service=action_service
    )

    app.dependency_overrides[get_verification_repository] = lambda: ver_repo
    app.dependency_overrides[get_verification_service] = lambda: service

    yield {
        "ver_repo": ver_repo,
        "action_repo": action_repo,
        "action_service": action_service,
        "service": service,
    }

    app.dependency_overrides.pop(get_verification_repository, None)
    app.dependency_overrides.pop(get_verification_service, None)


@pytest.mark.asyncio
async def test_verify_reroute_success(isolated_verification_stack):
    """
    Reroute action verification succeeds when active route avoids hazard.
    """
    service = isolated_verification_stack["service"]
    action_repo = isolated_verification_stack["action_repo"]

    # 1. Create and acknowledge an action
    action = Action(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        action_type="REROUTE",
        status="ACKNOWLEDGED",
        reason="Reroute",
        policy_applied="POLICY_REROUTE",
    )
    await action_repo.save(action)

    # 2. Active route that successfully bypasses hazard
    active_route = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=CLEAR_BYPASS_COORDS,
        distance_meters=3400.0,
        estimated_duration_seconds=750.0,
        status="ACTIVE",
    )

    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    verification = await service.verify_action(
        action_id=action.id,
        action_obj=action,
        active_route=active_route,
        incident_geometry=incident_geom,
    )

    assert verification.status == VerificationStatus.VERIFIED.value
    assert verification.evidence.get("hazard_cleared") is True
    assert action.status == ActionStatus.VERIFIED.value


@pytest.mark.asyncio
async def test_verify_reroute_failure_if_route_still_intersects_hazard(
    isolated_verification_stack,
):
    """
    Reroute verification fails if observed active route still passes within 150m of hazard.
    """
    service = isolated_verification_stack["service"]
    action_repo = isolated_verification_stack["action_repo"]

    action = Action(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        action_type="REROUTE",
        status="ACKNOWLEDGED",
        reason="Reroute",
        policy_applied="POLICY_REROUTE",
    )
    await action_repo.save(action)

    # Active route still runs directly through the hazard!
    active_route = PlannedRoute(
        id=uuid.uuid4(),
        vehicle_id="FF-219",
        origin={"coordinates": [-122.4200, 37.7700]},
        destination={"coordinates": [-122.4000, 37.7900]},
        route_coordinates=BLOCKED_ROUTE_COORDS,
        distance_meters=2800.0,
        estimated_duration_seconds=600.0,
        status="ACTIVE",
    )

    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    verification = await service.verify_action(
        action_id=action.id,
        action_obj=action,
        active_route=active_route,
        incident_geometry=incident_geom,
    )

    assert verification.status == VerificationStatus.FAILED.value
    assert "still intersects hazard" in verification.failure_reason
    assert action.status == ActionStatus.FAILED.value


@pytest.mark.asyncio
async def test_verify_stop_safely_success_and_failure(isolated_verification_stack):
    """
    STOP_SAFELY action verification checks simulated speed <= 1 km/h or STOPPED state.
    """
    service = isolated_verification_stack["service"]
    action_repo = isolated_verification_stack["action_repo"]

    # Success case: speed 0.0
    action1 = Action(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        action_type="STOP_SAFELY",
        status="ACKNOWLEDGED",
        reason="Stop",
        policy_applied="POLICY_STOP",
    )
    await action_repo.save(action1)

    req_success = ActionVerificationRequest(
        observed_vehicle_status="STOPPED", observed_speed_kmh=0.0
    )
    ver1 = await service.verify_action(action_id=action1.id, req=req_success, action_obj=action1)
    assert ver1.status == VerificationStatus.VERIFIED.value
    assert action1.status == ActionStatus.VERIFIED.value

    # Failure case: vehicle observed moving at 45 km/h
    action2 = Action(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        action_type="STOP_SAFELY",
        status="ACKNOWLEDGED",
        reason="Stop",
        policy_applied="POLICY_STOP",
    )
    await action_repo.save(action2)

    req_fail = ActionVerificationRequest(
        observed_vehicle_status="MOVING", observed_speed_kmh=45.0
    )
    ver2 = await service.verify_action(action_id=action2.id, req=req_fail, action_obj=action2)
    assert ver2.status == VerificationStatus.FAILED.value
    assert "failed to halt" in ver2.failure_reason
    assert action2.status == ActionStatus.FAILED.value
