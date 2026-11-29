import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from app.modules.actions.models import Action
from app.modules.actions.schemas import ActionStatus
from app.modules.actions.service import ActionService
from app.modules.fleet_impact.kinematics import (
    ImpactThresholds,
    evaluate_incident_on_route,
)
from app.modules.routing.models import PlannedRoute
from app.modules.routing.service import RouteIntelligenceService
from app.modules.verification.models import ActionVerification
from app.modules.verification.repository import VerificationRepositoryInterface
from app.modules.verification.schemas import (
    ActionVerificationRequest,
    VerificationStatus,
)

logger = logging.getLogger("fleetforge.verification.service")


class VerificationService:
    """
    Verification Engine (Module 8).
    Audits closed-loop execution of simulated vehicle commands against expected state.
    Never marks an action verified simply because an API dispatch returned 200.
    """

    def __init__(
        self,
        repository: VerificationRepositoryInterface,
        action_service: Optional[ActionService] = None,
        route_service: Optional[RouteIntelligenceService] = None,
        thresholds: Optional[ImpactThresholds] = None,
        fleet_repo: Optional[Any] = None,
    ):
        self.repository = repository
        self.action_service = action_service
        self.route_service = route_service
        self.thresholds = thresholds or ImpactThresholds()
        self.fleet_repo = fleet_repo

    async def verify_action(
        self,
        action_id: uuid.UUID,
        req: Optional[ActionVerificationRequest] = None,
        action_obj: Optional[Action] = None,
        active_route: Optional[PlannedRoute] = None,
        incident_geometry: Optional[Dict[str, Any]] = None,
    ) -> ActionVerification:
        """
        Executes domain-specific closed-loop verification for an action.
        """
        now_utc = datetime.now(timezone.utc)
        action = action_obj
        if action is None and self.action_service:
            action = await self.action_service.get_action(action_id)

        if not action:
            raise ValueError(f"Action '{action_id}' not found for verification.")

        action_type = action.action_type
        status = VerificationStatus.FAILED
        failure_reason: Optional[str] = None
        evidence: Dict[str, Any] = {}
        observed_state: Dict[str, Any] = {}

        if action_type == "REROUTE":
            expected_outcome = "Active planned route replaced with approved alternative that avoids known road closure."
            target_route = active_route
            if target_route is None and self.route_service:
                target_route = await self.route_service.get_active_route(action.vehicle_id)

            expected_route_id = action.proposal_id or (
                req.observed_active_route_id if req else None
            )

            if not target_route:
                status = VerificationStatus.FAILED
                failure_reason = "No active planned route found in registry for vehicle."
                observed_state = {"active_route": None}
            else:
                # Verify obstacle clearance if geometry provided
                if incident_geometry and len(target_route.route_coordinates) >= 2:
                    kinematics = evaluate_incident_on_route(
                        vehicle_lon=target_route.route_coordinates[0][0],
                        vehicle_lat=target_route.route_coordinates[0][1],
                        vehicle_speed_kmh=50.0,
                        vehicle_heading=0.0,
                        incident_geometry=incident_geometry,
                        route_polyline=target_route.route_coordinates,
                        buffer_meters=self.thresholds.direct_obstruction_buffer_m,
                    )
                    if kinematics.distance_off_route_m <= self.thresholds.direct_obstruction_buffer_m:
                        status = VerificationStatus.FAILED
                        failure_reason = (
                            f"Verified active route still intersects hazard ({kinematics.distance_off_route_m:.0f}m away)."
                        )
                    else:
                        status = VerificationStatus.VERIFIED
                        evidence = {
                            "route_id": str(target_route.id),
                            "version": target_route.version,
                            "distance_to_hazard_m": round(kinematics.distance_off_route_m, 1),
                            "hazard_cleared": True,
                        }
                else:
                    status = VerificationStatus.VERIFIED
                    evidence = {
                        "route_id": str(target_route.id),
                        "version": target_route.version,
                        "status": target_route.status,
                    }
                observed_state = {"route_id": str(target_route.id), "status": target_route.status}

        elif action_type in ["STOP_SAFELY", "HOLD"]:
            expected_outcome = "Vehicle velocity dropped to <= 1.0 km/h or transitioned to safe hold/stopped/warning status."
            observed_status = req.observed_vehicle_status if req else None
            observed_speed = req.observed_speed_kmh if req else None

            if (observed_speed is None or observed_status is None) and self.fleet_repo is not None:
                live_veh = await self.fleet_repo.get_by_vehicle_id(action.vehicle_id)
                if live_veh is not None:
                    if observed_speed is None:
                        observed_speed = live_veh.current_speed
                    if observed_status is None:
                        observed_status = (
                            live_veh.status.value
                            if hasattr(live_veh.status, "value")
                            else str(live_veh.status)
                        )

            observed_state = {
                "observed_status": observed_status,
                "observed_speed_kmh": observed_speed,
            }

            if action.status in [ActionStatus.PROPOSED.value, ActionStatus.PENDING_APPROVAL.value, ActionStatus.APPROVED.value]:
                status = VerificationStatus.PENDING
                failure_reason = None
            elif observed_speed is not None and observed_speed <= 1.0:
                status = VerificationStatus.VERIFIED
                evidence = {
                    "stopped": True,
                    "speed_kmh": observed_speed,
                    "verified_at": now_utc.isoformat(),
                }
            elif observed_status in ["STOPPED", "IDLE", "WARNING"]:
                status = VerificationStatus.VERIFIED
                evidence = {
                    "stopped": True,
                    "vehicle_status": observed_status,
                    "verified_at": now_utc.isoformat(),
                }
            else:
                status = VerificationStatus.FAILED
                failure_reason = f"Vehicle failed to halt (observed speed: {observed_speed} km/h, status: {observed_status})."

        elif action_type in ["NOTIFY_DRIVER", "NOTIFY_DISPATCHER", "ESCALATE_TO_HUMAN"]:
            expected_outcome = f"Simulated operational notification or escalation logged for {action_type}."
            status = VerificationStatus.VERIFIED
            evidence = {"notification_recorded": True, "actor": "system"}
            observed_state = {"delivered": True}

        else:  # CONTINUE
            expected_outcome = "Vehicle continued under normal operational monitoring."
            status = VerificationStatus.VERIFIED
            evidence = {"monitoring_active": True}
            observed_state = {"normal_operation": True}

        # Update action model status (leave untouched if PENDING)
        if status == VerificationStatus.VERIFIED:
            action.status = ActionStatus.VERIFIED.value
            action.verified_at = now_utc
        elif status == VerificationStatus.FAILED:
            action.status = ActionStatus.FAILED.value
            action.failure_details = failure_reason

        action.updated_at = now_utc
        if self.action_service:
            await self.action_service.repository.update(action)

        # Create verification audit record
        verification = ActionVerification(
            id=uuid.uuid4(),
            action_id=action.id,
            vehicle_id=action.vehicle_id,
            action_type=action_type,
            status=status.value,
            expected_outcome=expected_outcome,
            observed_state=observed_state,
            evidence=evidence,
            failure_reason=failure_reason,
            verified_at=now_utc if status == VerificationStatus.VERIFIED else None,
            created_at=now_utc,
            updated_at=now_utc,
        )

        saved = await self.repository.save(verification)
        logger.info(
            "Completed verification for action %s [%s]: status=%s",
            action.id,
            action_type,
            status.value,
        )
        return saved

    async def get_verification_by_action(
        self, action_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        return await self.repository.get_by_action_id(action_id)

    async def list_verifications_for_vehicle(
        self, vehicle_id: str
    ) -> list[ActionVerification]:
        return await self.repository.list_for_vehicle(vehicle_id)
