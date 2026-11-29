import asyncio
import logging
import uuid
from typing import Any, Dict, List, Optional

from app.modules.actions.policies import AutonomyLevel
from app.modules.actions.repository import SQLAlchemyActionRepository
from app.modules.actions.schemas import ActionStatus
from app.modules.actions.service import ActionService
from app.modules.fleet.repository import SQLAlchemyFleetRepository
from app.modules.fleet_impact.route_registry import PersistentVehicleRouteRegistry
from app.modules.fleet_impact.schemas import ThreatTier
from app.modules.fleet_impact.service import FleetImpactService, VehicleSnapshot
from app.modules.incidents.models import Incident
from app.modules.road_intelligence.events import default_event_publisher
from app.modules.routing.repository import SQLAlchemyRouteRepository
from app.modules.routing.service import RouteIntelligenceService
from app.modules.verification.repository import SQLAlchemyVerificationRepository
from app.modules.verification.service import VerificationService

logger = logging.getLogger("fleetforge.incidents.orchestrator")


class IncidentResponseOrchestrator:
    """
    Coordinates the end-to-end closed-loop response for an active road incident:
    Incident -> Fleet Impact (80 DB vehicles) -> Route Intelligence (TomTom alternatives)
    -> Autonomous Action Engine (respecting approval policies) -> Verification Engine.
    """

    def __init__(
        self,
        fleet_repo: Any,
        route_repo: Any,
        action_repo: Any,
        verification_repo: Any,
        route_provider: Optional[Any] = None,
        autonomy_level: AutonomyLevel = AutonomyLevel.LEVEL_2,
        tomtom_timeout_seconds: float = 15.0,
    ):
        self.fleet_repo = fleet_repo
        self.route_repo = route_repo
        self.action_repo = action_repo
        self.verification_repo = verification_repo
        self.autonomy_level = autonomy_level
        self.tomtom_timeout_seconds = tomtom_timeout_seconds

        self.route_registry = PersistentVehicleRouteRegistry(route_repo)
        self.route_service = RouteIntelligenceService(
            repository=route_repo,
            provider=route_provider,
            publisher=default_event_publisher,
        )
        self.action_service = ActionService(
            repository=action_repo,
            publisher=default_event_publisher,
            default_autonomy_level=autonomy_level,
            route_service=self.route_service,
            fleet_repo=fleet_repo,
        )
        self.verification_service = VerificationService(
            repository=verification_repo,
            action_service=self.action_service,
            route_service=self.route_service,
            fleet_repo=fleet_repo,
        )

    async def orchestrate_incident(self, incident: Incident) -> Dict[str, Any]:
        """Runs impact assessment, alternative routing, action generation, and verification."""
        vehicles, _ = await self.fleet_repo.list_vehicles(limit=500)
        snapshots = [
            VehicleSnapshot(
                vehicle_id=v.vehicle_id,
                latitude=float(v.latitude),
                longitude=float(v.longitude),
                speed_kmh=float(v.current_speed or 0.0),
                heading=float(v.heading or 0.0),
                assigned_delivery=v.assigned_delivery,
            )
            for v in vehicles
            if v.latitude is not None and v.longitude is not None
        ]
        veh_by_id = {v.vehicle_id: v for v in vehicles}

        impact_geometry = {
            "type": "Point",
            "coordinates": [float(incident.longitude), float(incident.latitude)],
        }

        impact_service = FleetImpactService(
            route_registry=self.route_registry,
            publisher=default_event_publisher,
        )
        impact_result = await impact_service.assess_fleet_impact_for_incident(
            incident_id=incident.id,
            geometry=impact_geometry,
            incident_type=incident.incident_type,
            severity=incident.severity,
            delay_seconds=incident.delay_seconds,
            affected_roads=incident.affected_roads or [],
            fleet_vehicles=snapshots,
        )

        # Generate TomTom incident-aware alternatives for threatened vehicles
        proposed_routes_map: Dict[str, uuid.UUID] = {}
        threatened_tiers = {
            ThreatTier.APPROACHING_OBSTRUCTION,
            ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED,
            ThreatTier.POTENTIALLY_AFFECTED,
        }
        for assessment in impact_result.affected_vehicles:
            if not assessment.is_affected or assessment.threat_tier not in threatened_tiers:
                continue
            veh = veh_by_id.get(assessment.vehicle_id)
            try:
                comp = await asyncio.wait_for(
                    self.route_service.find_incident_aware_alternatives(
                        vehicle_id=assessment.vehicle_id,
                        incident_geometry=impact_geometry,
                        incident_id=incident.id,
                        current_vehicle_lat=float(veh.latitude) if veh and veh.latitude is not None else None,
                        current_vehicle_lon=float(veh.longitude) if veh and veh.longitude is not None else None,
                        max_alternatives=2,
                    ),
                    timeout=self.tomtom_timeout_seconds,
                )
                if comp.best_candidate is not None:
                    proposed_routes_map[assessment.vehicle_id] = comp.best_candidate.route_id
            except Exception as exc:
                logger.warning(
                    "Alternative route calculation skipped/failed for %s (incident %s): %s",
                    assessment.vehicle_id,
                    incident.id,
                    exc,
                )

        # Generate governed actions (respecting approval policies)
        actions = await self.action_service.evaluate_impact_and_propose_actions(
            impact_result=impact_result,
            autonomy_level=self.autonomy_level,
            proposed_routes_map=proposed_routes_map,
        )

        dispatched_count = 0
        verified_count = 0
        for act in actions:
            # Never bypass required human approval
            if act.status == ActionStatus.APPROVED.value and not act.approval_required:
                dispatched = await self.action_service.dispatch_action(
                    act.id, dispatched_by="incident-orchestrator"
                )
                if dispatched is not None:
                    dispatched_count += 1
                    ver = await self.verification_service.verify_action(
                        action_id=dispatched.id,
                        action_obj=dispatched,
                        incident_geometry=impact_geometry,
                    )
                    if ver.status == "VERIFIED":
                        verified_count += 1

        return {
            "incident_id": str(incident.id),
            "vehicles_evaluated": len(snapshots),
            "affected_count": len(impact_result.affected_vehicles),
            "unassessed_count": len(impact_result.unassessed_vehicles),
            "proposals_generated": len(proposed_routes_map),
            "actions_created": len(actions),
            "actions_dispatched": dispatched_count,
            "actions_verified": verified_count,
        }


async def run_incident_orchestration_task(session_maker: Any, incident_id: uuid.UUID) -> None:
    """Background task running orchestration in its own scoped DB session."""
    if session_maker is None:
        return
    async with session_maker() as session:
        try:
            from app.modules.incidents.repository import SQLAlchemyIncidentRepository

            inc_repo = SQLAlchemyIncidentRepository(session)
            incident = await inc_repo.get_by_id(incident_id)
            if not incident or incident.status == "CLEARED":
                return

            orchestrator = IncidentResponseOrchestrator(
                fleet_repo=SQLAlchemyFleetRepository(session),
                route_repo=SQLAlchemyRouteRepository(session),
                action_repo=SQLAlchemyActionRepository(session),
                verification_repo=SQLAlchemyVerificationRepository(session),
            )
            summary = await orchestrator.orchestrate_incident(incident)
            await session.commit()
            logger.info("Incident orchestration completed: %s", summary)
        except Exception as exc:
            await session.rollback()
            logger.error("Background incident orchestration failed for %s: %s", incident_id, exc)
