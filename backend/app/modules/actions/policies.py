from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.modules.fleet_impact.schemas import ThreatTier, VehicleImpactAssessment


class AutonomyLevel(str, Enum):
    LEVEL_0 = "LEVEL_0"  # Recommendation only; no execution.
    LEVEL_1 = "LEVEL_1"  # Human operator approval mandatory for all actions (default).
    LEVEL_2 = "LEVEL_2"  # Automatic execution of explicitly permitted low-risk simulated actions.
    LEVEL_3 = "LEVEL_3"  # Fully autonomous simulated closed-loop action execution.


class ActionType(str, Enum):
    STOP_SAFELY = "STOP_SAFELY"
    REROUTE = "REROUTE"
    CONTINUE = "CONTINUE"
    NOTIFY_DRIVER = "NOTIFY_DRIVER"
    NOTIFY_DISPATCHER = "NOTIFY_DISPATCHER"
    ESCALATE_TO_HUMAN = "ESCALATE_TO_HUMAN"
    REASSIGN_SHIPMENT = "REASSIGN_SHIPMENT"


class ActionPolicyDecision(BaseModel):
    action_type: ActionType
    reason: str
    policy_name: str
    approval_required: bool
    execution_mode: str = "SIMULATED"
    parameters: Dict[str, Any] = Field(default_factory=dict)


class ActionPolicyEngine:
    """
    Deterministic rule engine translating threat tier classifications and
    delivery impacts into governed simulated operational actions.
    """

    @classmethod
    def evaluate(
        cls,
        assessment: VehicleImpactAssessment,
        autonomy_level: AutonomyLevel = AutonomyLevel.LEVEL_1,
        proposed_route_id: Optional[str] = None,
    ) -> ActionPolicyDecision:
        tier = assessment.threat_tier

        if tier == ThreatTier.APPROACHING_OBSTRUCTION:
            # High-priority safety alert: vehicle within 1000m / 60s
            approval_req = autonomy_level != AutonomyLevel.LEVEL_3
            return ActionPolicyDecision(
                action_type=ActionType.STOP_SAFELY,
                reason=(
                    f"Immediate obstruction {assessment.distance_to_incident_m:.0f}m ahead. "
                    "Recommend safe stopping procedure and hold at last safe exit."
                ),
                policy_name="POLICY_APPROACHING_OBSTRUCTION_HOLD",
                approval_required=approval_req,
                parameters={
                    "distance_m": assessment.distance_to_incident_m,
                    "time_to_impact_s": assessment.estimated_time_to_impact_s,
                },
            )

        elif tier == ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED:
            # Upstream obstruction: request reroute
            # Under LEVEL_2 or LEVEL_3, low-risk reroutes with positive score can be automated
            approval_req = autonomy_level in [AutonomyLevel.LEVEL_0, AutonomyLevel.LEVEL_1]
            return ActionPolicyDecision(
                action_type=ActionType.REROUTE,
                reason=(
                    f"Planned route obstructed {assessment.distance_to_incident_m:.0f}m upstream. "
                    "Recommend dynamic alternative bypass route."
                ),
                policy_name="POLICY_ROUTE_DIRECTLY_OBSTRUCTED_REROUTE",
                approval_required=approval_req,
                parameters={
                    "proposed_route_id": proposed_route_id,
                    "estimated_delay_seconds": assessment.estimated_delay_seconds,
                    "sla_violation_risk": assessment.sla_violation_risk,
                },
            )

        elif tier == ThreatTier.POTENTIALLY_AFFECTED:
            return ActionPolicyDecision(
                action_type=ActionType.NOTIFY_DISPATCHER,
                reason="Vehicle traverses adjacent corridor. Notify dispatcher and monitor spillover.",
                policy_name="POLICY_POTENTIALLY_AFFECTED_MONITOR",
                approval_required=False,
                parameters={"status": "MONITORING"},
            )

        elif tier == ThreatTier.UNASSESSED_NO_ROUTE:
            # Strictly escalate to human: do NOT treat as safe or issue reroute blindly
            return ActionPolicyDecision(
                action_type=ActionType.ESCALATE_TO_HUMAN,
                reason="Vehicle has no usable active route registered. Human dispatcher review required.",
                policy_name="POLICY_UNASSESSED_ESCALATE",
                approval_required=True,
                parameters={"review_needed": True},
            )

        else:  # ThreatTier.UNAFFECTED
            return ActionPolicyDecision(
                action_type=ActionType.CONTINUE,
                reason="Evaluated route has zero topological overlap with incident. Continue normal operation.",
                policy_name="POLICY_UNAFFECTED_CONTINUE",
                approval_required=False,
                parameters={"clear": True},
            )
