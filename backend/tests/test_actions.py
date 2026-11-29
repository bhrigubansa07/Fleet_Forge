import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.actions.models import Action
from app.modules.actions.policies import (
    ActionPolicyEngine,
    ActionType,
    AutonomyLevel,
)
from app.modules.actions.repository import (
    ActionRepositoryInterface,
    InMemoryActionRepository,
)
from app.modules.actions.router import (
    get_action_repository,
    get_action_service,
)
from app.modules.actions.schemas import (
    ActionCreate,
    ActionStatus,
)
from app.modules.actions.service import ActionService
from app.modules.fleet_impact.schemas import (
    KinematicProgress,
    ThreatTier,
    VehicleImpactAssessment,
)

client = TestClient(app)


@pytest.fixture
def isolated_action_stack():
    repo = InMemoryActionRepository()
    service = ActionService(repository=repo)

    app.dependency_overrides[get_action_repository] = lambda: repo
    app.dependency_overrides[get_action_service] = lambda: service

    yield {"repo": repo, "service": service}

    app.dependency_overrides.pop(get_action_repository, None)
    app.dependency_overrides.pop(get_action_service, None)


def test_policy_engine_tier_decisions():
    """Validates deterministic operational actions generated per threat tier."""
    dummy_kinematics = KinematicProgress(
        is_ahead=True,
        distance_along_route_m=500.0,
        estimated_time_to_impact_s=30.0,
        closest_point_on_route=(-122.41, 37.78),
        distance_off_route_m=10.0,
    )

    # 1. APPROACHING_OBSTRUCTION -> STOP_SAFELY
    tier1 = VehicleImpactAssessment(
        vehicle_id="FF-104",
        incident_id=uuid.uuid4(),
        threat_tier=ThreatTier.APPROACHING_OBSTRUCTION,
        is_affected=True,
        distance_to_incident_m=500.0,
        estimated_time_to_impact_s=30.0,
        reason="Approaching",
        kinematics=dummy_kinematics,
    )
    dec1 = ActionPolicyEngine.evaluate(tier1)
    assert dec1.action_type == ActionType.STOP_SAFELY
    assert dec1.approval_required is True

    # 2. ROUTE_DIRECTLY_OBSTRUCTED -> REROUTE
    tier2 = VehicleImpactAssessment(
        vehicle_id="FF-219",
        incident_id=uuid.uuid4(),
        threat_tier=ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED,
        is_affected=True,
        distance_to_incident_m=2500.0,
        estimated_time_to_impact_s=180.0,
        reason="Obstructed ahead",
        kinematics=dummy_kinematics,
    )
    dec2 = ActionPolicyEngine.evaluate(tier2)
    assert dec2.action_type == ActionType.REROUTE
    assert dec2.approval_required is True

    # 3. POTENTIALLY_AFFECTED -> NOTIFY_DISPATCHER
    tier3 = VehicleImpactAssessment(
        vehicle_id="FF-300",
        incident_id=uuid.uuid4(),
        threat_tier=ThreatTier.POTENTIALLY_AFFECTED,
        is_affected=False,
        distance_to_incident_m=400.0,
        reason="Spillover",
        kinematics=dummy_kinematics,
    )
    dec3 = ActionPolicyEngine.evaluate(tier3)
    assert dec3.action_type == ActionType.NOTIFY_DISPATCHER

    # 4. UNASSESSED_NO_ROUTE -> ESCALATE_TO_HUMAN
    tier5 = VehicleImpactAssessment(
        vehicle_id="FF-UNASSESSED",
        incident_id=uuid.uuid4(),
        threat_tier=ThreatTier.UNASSESSED_NO_ROUTE,
        is_affected=False,
        distance_to_incident_m=0.0,
        reason="No route",
        kinematics=dummy_kinematics,
    )
    dec5 = ActionPolicyEngine.evaluate(tier5)
    assert dec5.action_type == ActionType.ESCALATE_TO_HUMAN
    assert dec5.approval_required is True


def test_action_approval_dispatch_acknowledge_lifecycle(isolated_action_stack):
    """
    Tests complete lifecycle:
    PROPOSED -> APPROVED -> DISPATCHED -> ACKNOWLEDGED
    Ensures invalid state transitions fail strictly.
    """
    # 1. Create action
    create_payload = {
        "vehicle_id": "FF-219",
        "action_type": "REROUTE",
        "approval_required": True,
        "reason": "Dynamic detour avoiding hazard",
        "policy_applied": "POLICY_ROUTE_DIRECTLY_OBSTRUCTED_REROUTE",
    }
    res = client.post("/api/v1/actions", json=create_payload)
    assert res.status_code == 201
    action_id = res.json()["id"]
    assert res.json()["status"] == "PENDING_APPROVAL"

    # Cannot dispatch before approval!
    disp_fail = client.post(f"/api/v1/actions/{action_id}/dispatch")
    assert disp_fail.status_code == 400
    assert "Must be APPROVED" in disp_fail.json()["detail"]

    # 2. Approve
    app_res = client.post(
        f"/api/v1/actions/{action_id}/approve",
        json={"approved_by": "dispatcher_jane", "notes": "Route verified safe"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "APPROVED"
    assert app_res.json()["approved_by"] == "dispatcher_jane"

    # Cannot acknowledge before dispatch!
    ack_fail = client.post(f"/api/v1/actions/{action_id}/acknowledge")
    assert ack_fail.status_code == 400
    assert "Must be DISPATCHED" in ack_fail.json()["detail"]

    # 3. Dispatch
    disp_res = client.post(f"/api/v1/actions/{action_id}/dispatch")
    assert disp_res.status_code == 200
    assert disp_res.json()["status"] == "DISPATCHED"
    assert disp_res.json()["dispatched_at"] is not None

    # 4. Acknowledge
    ack_res = client.post(
        f"/api/v1/actions/{action_id}/acknowledge",
        json={"acknowledged_by": "simulated_edge_agent"},
    )
    assert ack_res.status_code == 200
    assert ack_res.json()["status"] == "ACKNOWLEDGED"
    assert ack_res.json()["acknowledged_at"] is not None
