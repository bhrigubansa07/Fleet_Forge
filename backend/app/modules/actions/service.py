import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.modules.actions.models import Action
from app.modules.actions.policies import (
    ActionPolicyDecision,
    ActionPolicyEngine,
    ActionType,
    AutonomyLevel,
)
from app.modules.actions.repository import ActionRepositoryInterface
from app.modules.fleet.schemas import VehicleStatus
from app.modules.actions.schemas import (
    ActionApproveRequest,
    ActionCancelRequest,
    ActionCreate,
    ActionDispatchRequest,
    ActionRejectRequest,
    ActionStatus,
)
from app.modules.fleet_impact.schemas import (
    FleetImpactAssessmentResult,
    VehicleImpactAssessment,
)
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventType,
    RoadIncidentEventPublisher,
    default_event_publisher,
)

logger = logging.getLogger("fleetforge.actions.service")


class ActionService:
    """
    Autonomous Action Engine Service (Module 7).
    Converts impact assessments into governed simulated operational actions,
    enforcing configurable autonomy levels and strict lifecycle validation.
    """

    def __init__(
        self,
        repository: ActionRepositoryInterface,
        publisher: Optional[RoadIncidentEventPublisher] = None,
        default_autonomy_level: AutonomyLevel = AutonomyLevel.LEVEL_1,
        route_service: Optional[Any] = None,
        fleet_repo: Optional[Any] = None,
    ):
        self.repository = repository
        self.publisher = publisher or default_event_publisher
        self.default_autonomy_level = default_autonomy_level
        self.route_service = route_service
        self.fleet_repo = fleet_repo

    async def create_action(self, data: ActionCreate) -> Action:
        """Creates a new simulated action proposal."""
        now_utc = datetime.now(timezone.utc)
        action_id = uuid.uuid4()

        initial_status = (
            ActionStatus.PENDING_APPROVAL.value
            if data.approval_required
            else ActionStatus.APPROVED.value
        )

        action = Action(
            id=action_id,
            vehicle_id=data.vehicle_id,
            incident_id=data.incident_id,
            shipment_id=data.shipment_id,
            proposal_id=data.proposal_id,
            action_type=data.action_type.value,
            status=initial_status,
            autonomy_level=data.autonomy_level.value,
            approval_required=data.approval_required,
            execution_mode="SIMULATED",
            reason=data.reason,
            policy_applied=data.policy_applied,
            payload=data.payload,
            created_at=now_utc,
            updated_at=now_utc,
        )

        saved = await self.repository.save(action)

        # Broadcast ACTION_RECOMMENDATION_CREATED
        await self.publisher.emit_action_recommendation(
            incident_id=data.incident_id or uuid.uuid4(),
            vehicle_id=data.vehicle_id,
            recommended_actions=[data.action_type.value],
            reason=data.reason,
        )

        logger.info(
            "Created %s action %s for vehicle %s (status: %s, approval_required: %s)",
            data.action_type.value,
            action.id,
            data.vehicle_id,
            action.status,
            data.approval_required,
        )
        return saved

    async def evaluate_impact_and_propose_actions(
        self,
        impact_result: FleetImpactAssessmentResult,
        autonomy_level: Optional[AutonomyLevel] = None,
        proposed_routes_map: Optional[Dict[str, uuid.UUID]] = None,
    ) -> List[Action]:
        """
        Evaluates a consolidated fleet impact result and generates governed actions
        for each vehicle according to deterministic policy rules.
        """
        level = autonomy_level or self.default_autonomy_level
        generated_actions: List[Action] = []
        routes_map = proposed_routes_map or {}

        # Combine all vehicles evaluated
        all_evaluations = (
            impact_result.affected_vehicles
            + impact_result.unaffected_vehicles
            + impact_result.unassessed_vehicles
        )

        for assessment in all_evaluations:
            proposed_route_id = str(routes_map.get(assessment.vehicle_id)) if assessment.vehicle_id in routes_map else None
            decision: ActionPolicyDecision = ActionPolicyEngine.evaluate(
                assessment=assessment,
                autonomy_level=level,
                proposed_route_id=proposed_route_id,
            )

            # Skip creating actions for unaffected vehicles if continue is standard
            if decision.action_type == ActionType.CONTINUE and not assessment.is_affected:
                continue

            create_data = ActionCreate(
                vehicle_id=assessment.vehicle_id,
                incident_id=impact_result.incident_id,
                shipment_id=assessment.delivery_id,
                proposal_id=routes_map.get(assessment.vehicle_id),
                action_type=decision.action_type,
                autonomy_level=level,
                approval_required=decision.approval_required,
                reason=decision.reason,
                policy_applied=decision.policy_name,
                payload=decision.parameters,
                execution_mode=decision.execution_mode,
            )
            action = await self.create_action(create_data)
            generated_actions.append(action)

        return generated_actions

    async def approve_action(
        self, action_id: uuid.UUID, approved_by: str = "operator"
    ) -> Optional[Action]:
        """
        Validates state transition and approves a proposed/pending simulated action.
        """
        action = await self.repository.get_by_id(action_id)
        if not action:
            return None

        if action.status not in [
            ActionStatus.PROPOSED.value,
            ActionStatus.PENDING_APPROVAL.value,
        ]:
            raise ValueError(
                f"Cannot approve action '{action_id}' in state '{action.status}'. Must be PROPOSED or PENDING_APPROVAL."
            )

        now_utc = datetime.now(timezone.utc)
        action.status = ActionStatus.APPROVED.value
        action.approved_by = approved_by
        action.approved_at = now_utc
        action.updated_at = now_utc

        saved = await self.repository.update(action)
        logger.info("Action %s approved by %s", action_id, approved_by)
        return saved

    async def reject_action(
        self, action_id: uuid.UUID, reason: str, rejected_by: str = "operator"
    ) -> Optional[Action]:
        """Rejects a simulated action proposal."""
        action = await self.repository.get_by_id(action_id)
        if not action:
            return None

        now_utc = datetime.now(timezone.utc)
        action.status = ActionStatus.REJECTED.value
        action.failure_details = f"Rejected by {rejected_by}: {reason}"
        action.updated_at = now_utc

        saved = await self.repository.update(action)
        logger.info("Action %s rejected by %s: %s", action_id, rejected_by, reason)
        return saved

    async def cancel_action(
        self, action_id: uuid.UUID, reason: str, cancelled_by: str = "operator"
    ) -> Optional[Action]:
        """Cancels an approved or pending simulated action."""
        action = await self.repository.get_by_id(action_id)
        if not action:
            return None

        now_utc = datetime.now(timezone.utc)
        action.status = ActionStatus.CANCELLED.value
        action.failure_details = f"Cancelled by {cancelled_by}: {reason}"
        action.updated_at = now_utc

        saved = await self.repository.update(action)
        logger.info("Action %s cancelled by %s: %s", action_id, cancelled_by, reason)
        return saved

    async def dispatch_action(
        self, action_id: uuid.UUID, dispatched_by: str = "system"
    ) -> Optional[Action]:
        """
        Dispatches an approved simulated action to the simulated edge execution broker.
        Strict check: Action must be in APPROVED state.
        """
        action = await self.repository.get_by_id(action_id)
        if not action:
            return None

        if action.status != ActionStatus.APPROVED.value:
            raise ValueError(
                f"Cannot dispatch action '{action_id}' in state '{action.status}'. Must be APPROVED."
            )

        now_utc = datetime.now(timezone.utc)
        action.status = ActionStatus.DISPATCHED.value
        action.dispatched_at = now_utc
        action.updated_at = now_utc

        # Execute domain side-effects for approved dispatched actions
        if action.action_type == ActionType.REROUTE.value and self.route_service and action.proposal_id:
            await self.route_service.approve_route(action.proposal_id, actor=dispatched_by)
        elif action.action_type in (ActionType.STOP_SAFELY.value, "HOLD") and self.fleet_repo:
            veh = await self.fleet_repo.get_by_vehicle_id(action.vehicle_id)
            if veh is not None:
                veh.status = VehicleStatus.WARNING
                if action.action_type == ActionType.STOP_SAFELY.value:
                    veh.current_speed = 0.0
                veh.updated_at = now_utc
                if hasattr(self.fleet_repo, "session"):
                    await self.fleet_repo.session.flush()

        saved = await self.repository.update(action)
        logger.info("Action %s dispatched by %s (type=%s)", action_id, dispatched_by, action.action_type)
        return saved

    async def acknowledge_action(
        self, action_id: uuid.UUID, acknowledged_by: str = "simulated-vehicle-edge"
    ) -> Optional[Action]:
        """
        Records receipt and acknowledgement of the dispatched simulated command packet.
        Strict check: Action must be in DISPATCHED state.
        """
        action = await self.repository.get_by_id(action_id)
        if not action:
            return None

        if action.status != ActionStatus.DISPATCHED.value:
            raise ValueError(
                f"Cannot acknowledge action '{action_id}' in state '{action.status}'. Must be DISPATCHED."
            )

        now_utc = datetime.now(timezone.utc)
        action.status = ActionStatus.ACKNOWLEDGED.value
        action.acknowledged_at = now_utc
        action.updated_at = now_utc

        saved = await self.repository.update(action)
        logger.info("Action %s acknowledged by %s", action_id, acknowledged_by)
        return saved

    async def get_action(self, action_id: uuid.UUID) -> Optional[Action]:
        return await self.repository.get_by_id(action_id)

    async def list_actions(
        self,
        vehicle_id: Optional[str] = None,
        incident_id: Optional[uuid.UUID] = None,
        status: Optional[str] = None,
        action_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Action], int]:
        return await self.repository.list_actions(
            vehicle_id=vehicle_id,
            incident_id=incident_id,
            status=status,
            action_type=action_type,
            limit=limit,
            offset=offset,
        )
