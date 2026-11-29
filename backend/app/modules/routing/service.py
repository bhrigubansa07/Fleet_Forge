import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.modules.fleet_impact.kinematics import (
    ImpactThresholds,
    evaluate_incident_on_route,
)
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventType,
    RoadIncidentEventPublisher,
    default_event_publisher,
)
from app.modules.routing.models import PlannedRoute, RouteProposal
from app.modules.routing.providers.base import RoutingProvider
from app.modules.routing.providers.tomtom import TomTomRoutingProvider
from app.modules.routing.repository import (
    InMemoryRouteRepository,
    RouteRepositoryInterface,
)
from app.modules.routing.schemas import (
    RouteActivateRequest,
    RouteComparisonCandidate,
    RouteComparisonResult,
    RouteStatus,
)
from app.modules.routing.tomtom_router import (
    RouteCalculationResult,
    RoutePoint,
    TomTomRoutingClient,
)

logger = logging.getLogger("fleetforge.routing.service")


class RouteIntelligenceService:
    """
    Route Intelligence Service (Module 6).
    Performs incident-aware bypass generation, deterministic scoring,
    and lifecycle management of planned routes and proposals.
    """

    def __init__(
        self,
        repository: RouteRepositoryInterface,
        provider: Optional[RoutingProvider] = None,
        publisher: Optional[RoadIncidentEventPublisher] = None,
        thresholds: Optional[ImpactThresholds] = None,
    ):
        self.repository = repository
        self.provider = provider or TomTomRoutingProvider()
        self.publisher = publisher or default_event_publisher
        self.thresholds = thresholds or ImpactThresholds()

    async def reverse_geocode(self, latitude: float, longitude: float) -> Dict[str, Any]:
        """Resolves latitude and longitude coordinates into a human-readable location address."""
        return await self.provider.reverse_geocode(latitude=latitude, longitude=longitude)

    async def calculate_route(
        self,
        origin_lat: float,
        origin_lon: float,
        dest_lat: float,
        dest_lon: float,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg: Optional[float] = None,
        vehicle_height_m: Optional[float] = None,
    ) -> RouteCalculationResult:
        """Invokes the underlying routing provider to calculate primary and alternative paths."""
        origin = RoutePoint(latitude=origin_lat, longitude=origin_lon)
        dest = RoutePoint(latitude=dest_lat, longitude=dest_lon)
        return await self.provider.calculate_route(
            origin=origin,
            destination=dest,
            max_alternatives=max_alternatives,
            vehicle_type=vehicle_type,
            vehicle_weight_kg=vehicle_weight_kg,
            vehicle_height_m=vehicle_height_m,
        )

    async def find_incident_aware_alternatives(
        self,
        vehicle_id: str,
        incident_geometry: Dict[str, Any],
        incident_id: Optional[uuid.UUID] = None,
        current_vehicle_lat: Optional[float] = None,
        current_vehicle_lon: Optional[float] = None,
        max_alternatives: int = 2,
    ) -> RouteComparisonResult:
        """
        Retrieves active planned route, generates alternatives via TomTom,
        verifies that candidates do NOT intersect the confirmed road closure,
        scores candidates deterministically, and saves proposals.
        """
        active_route = await self.repository.get_active_route(vehicle_id)
        if not active_route:
            return RouteComparisonResult(
                vehicle_id=vehicle_id,
                incident_id=incident_id,
                active_route_id=None,
                candidates=[],
                best_candidate=None,
                recommendation_strategy="NO_ACTIVE_ROUTE",
            )

        # Origin is current vehicle location if provided, else check latest vehicle GPS from DB, else route origin
        if current_vehicle_lat is not None and current_vehicle_lon is not None:
            origin_lat, origin_lon = current_vehicle_lat, current_vehicle_lon
        else:
            live_coords = await self.repository.get_vehicle_coordinates(vehicle_id)
            if live_coords:
                origin_lat, origin_lon = live_coords
            else:
                origin_lat = active_route.origin["coordinates"][1]
                origin_lon = active_route.origin["coordinates"][0]

        dest_lat = active_route.destination["coordinates"][1]
        dest_lon = active_route.destination["coordinates"][0]

        # Request alternative route calculation from TomTom
        calc_result = await self.calculate_route(
            origin_lat=origin_lat,
            origin_lon=origin_lon,
            dest_lat=dest_lat,
            dest_lon=dest_lon,
            max_alternatives=max_alternatives,
        )

        all_paths = [calc_result.primary_route] + calc_result.alternative_routes
        candidates: List[RouteComparisonCandidate] = []
        now_utc = datetime.now(timezone.utc)

        for path in all_paths:
            proposal_id = uuid.uuid4()
            coords = path.coordinates

            # 1. Topological verification: check if candidate path intersects the hazard!
            kinematics = evaluate_incident_on_route(
                vehicle_lon=origin_lon,
                vehicle_lat=origin_lat,
                vehicle_speed_kmh=50.0,
                vehicle_heading=0.0,
                incident_geometry=incident_geometry,
                route_polyline=coords,
                buffer_meters=self.thresholds.direct_obstruction_buffer_m,
                thresholds=self.thresholds,
            )

            # Lateral distance check
            if kinematics.distance_off_route_m <= self.thresholds.direct_obstruction_buffer_m:
                intersection_status = "INTERSECTS_HAZARD"
                score = 0.0
                explanation = (
                    f"Rejected: Alternative route passes within {kinematics.distance_off_route_m:.0f}m "
                    "of the confirmed road closure."
                )
            else:
                intersection_status = "CLEAR"
                # Delta calculations
                delta_d = path.distance_meters - active_route.distance_meters
                delta_t = path.travel_time_seconds - active_route.estimated_duration_seconds

                # SLA impact
                sla_impact = "NONE"
                est_arrival = None
                if active_route.scheduled_eta:
                    est_arrival = active_route.scheduled_eta + timedelta(seconds=max(0.0, delta_t))
                    if active_route.sla_deadline:
                        if est_arrival > active_route.sla_deadline:
                            sla_impact = "HIGH"
                        elif est_arrival > active_route.sla_deadline - timedelta(minutes=15):
                            sla_impact = "MODERATE"
                        else:
                            sla_impact = "LOW"

                # Multi-attribute scoring
                d_penalty = max(0.0, delta_d / 1000.0) * 1.5
                t_penalty = max(0.0, delta_t / 60.0) * 2.0
                sla_penalty = 30.0 if sla_impact == "HIGH" else (10.0 if sla_impact == "MODERATE" else 0.0)

                score = max(5.0, round(100.0 - d_penalty - t_penalty - sla_penalty, 1))
                explanation = (
                    f"Feasible bypass avoiding hazard. "
                    f"Delta distance: {delta_d/1000:+.2f} km, Delta duration: {delta_t/60:+.1f} min. "
                    f"SLA risk: {sla_impact}."
                )

            # Persist proposal
            proposal = RouteProposal(
                id=proposal_id,
                vehicle_id=vehicle_id,
                incident_id=incident_id,
                original_route_id=active_route.id,
                route_coordinates=coords,
                distance_meters=path.distance_meters,
                estimated_duration_seconds=path.travel_time_seconds,
                traffic_delay_seconds=path.traffic_delay_seconds,
                delta_distance_meters=round(path.distance_meters - active_route.distance_meters, 1),
                delta_duration_seconds=round(path.travel_time_seconds - active_route.estimated_duration_seconds, 1),
                estimated_arrival=est_arrival if intersection_status == "CLEAR" else None,
                sla_impact=sla_impact if intersection_status == "CLEAR" else "NONE",
                incident_intersection_status=intersection_status,
                vehicle_restriction_status="VALID",
                recommendation_score=score,
                explanation=explanation,
                status=RouteStatus.PROPOSED.value,
                created_at=now_utc,
                updated_at=now_utc,
            )
            await self.repository.save_proposal(proposal)

            cand = RouteComparisonCandidate(
                route_id=proposal_id,
                vehicle_id=vehicle_id,
                incident_id=incident_id,
                route_geometry=path.geometry_geojson,
                distance_meters=path.distance_meters,
                estimated_duration_seconds=path.travel_time_seconds,
                traffic_delay_seconds=path.traffic_delay_seconds,
                delta_distance_meters=proposal.delta_distance_meters,
                delta_duration_seconds=proposal.delta_duration_seconds,
                estimated_arrival=proposal.estimated_arrival,
                sla_impact=proposal.sla_impact,
                incident_intersection_status=intersection_status,
                vehicle_restriction_status="VALID",
                recommendation_score=score,
                explanation=explanation,
                is_recommended=False,
            )
            candidates.append(cand)

        # Select best clear candidate
        clear_candidates = [c for c in candidates if c.incident_intersection_status == "CLEAR"]
        clear_candidates.sort(key=lambda c: c.recommendation_score, reverse=True)

        best_cand: Optional[RouteComparisonCandidate] = None
        strategy = "deterministic_multi_attribute_penalty"

        if clear_candidates:
            best_cand = clear_candidates[0]
            best_cand.is_recommended = True

            # Emit ROUTE_ALTERNATIVE_READY event
            await self.publisher.emit_route_alternative_ready(
                incident_id=incident_id or uuid.uuid4(),
                vehicle_id=vehicle_id,
                route_changes={
                    "proposal_id": str(best_cand.route_id),
                    "delta_distance_km": round(best_cand.delta_distance_meters / 1000.0, 2),
                    "delta_duration_min": round(best_cand.delta_duration_seconds / 60.0, 1),
                    "recommendation_score": best_cand.recommendation_score,
                },
            )
        else:
            strategy = "NO_FEASIBLE_ROUTE_ESCALATE"

        return RouteComparisonResult(
            vehicle_id=vehicle_id,
            incident_id=incident_id,
            active_route_id=active_route.id,
            candidates=candidates,
            best_candidate=best_cand,
            recommendation_strategy=strategy,
        )

    async def approve_route(
        self, proposal_id: uuid.UUID, actor: str = "operator"
    ) -> Optional[PlannedRoute]:
        """
        Approves a route proposal, elevates it to the active PlannedRoute,
        and marks the previous active route as SUPERSEDED transactionally.
        """
        proposal = await self.repository.get_proposal(proposal_id)
        if not proposal:
            return None

        existing = await self.repository.get_active_route(proposal.vehicle_id)
        # Prevent duplicate approvals if this proposal was already approved
        if proposal.status == RouteStatus.APPROVED.value and existing:
            return existing

        dest = dict(existing.destination or {}) if existing else {"coordinates": proposal.route_coordinates[-1]}
        dest["route_label"] = dest.get("route_label") or "Approved Bypass Route"

        saved = await self.repository.activate_new_route_transactional(
            vehicle_id=proposal.vehicle_id,
            shipment_id=existing.shipment_id if existing else None,
            origin=existing.origin if existing else {"coordinates": proposal.route_coordinates[0]},
            destination=dest,
            route_coordinates=proposal.route_coordinates,
            distance_meters=proposal.distance_meters,
            estimated_duration_seconds=proposal.estimated_duration_seconds,
            scheduled_departure=datetime.now(timezone.utc),
            scheduled_eta=proposal.estimated_arrival,
            sla_deadline=existing.sla_deadline if existing else None,
            source="tomtom_bypass",
            approval_status=RouteStatus.APPROVED.value,
            approved_by=actor,
            proposal_id=proposal_id,
        )

        logger.info(
            "Approved proposal %s for vehicle %s. Activated new PlannedRoute %s (version %d).",
            proposal_id,
            proposal.vehicle_id,
            saved.id,
            saved.version,
        )
        return saved

    async def activate_route_selection(self, req: RouteActivateRequest) -> PlannedRoute:
        """
        Persists a selected or approved route (including geometry, ordered stops,
        source, destination, distance, ETA, and approval status) as the single ACTIVE
        PlannedRoute for the vehicle/shipment while preserving prior routes as SUPERSEDED.
        """
        dest = dict(req.destination or {})
        if req.ordered_stops:
            dest["stops"] = req.ordered_stops
        if req.route_label:
            dest["route_label"] = req.route_label
        if req.alternative_id:
            dest["alternative_id"] = req.alternative_id

        saved = await self.repository.activate_new_route_transactional(
            vehicle_id=req.vehicle_id,
            shipment_id=req.shipment_id,
            origin=req.origin,
            destination=dest,
            route_coordinates=req.route_coordinates,
            distance_meters=req.distance_meters,
            estimated_duration_seconds=req.estimated_duration_seconds,
            scheduled_departure=req.scheduled_departure,
            scheduled_eta=req.scheduled_eta,
            sla_deadline=req.sla_deadline,
            source=req.source,
            approval_status=req.approval_status,
            approved_by=req.approved_by,
            proposal_id=req.proposal_id,
        )
        logger.info(
            "Activated route %s (%s) for vehicle %s / shipment %s (version %d).",
            saved.id,
            req.approval_status,
            req.vehicle_id,
            req.shipment_id,
            saved.version,
        )
        return saved

    async def list_vehicle_history(self, vehicle_id: str) -> List[PlannedRoute]:
        return await self.repository.list_vehicle_history(vehicle_id)

    async def reject_route(
        self, proposal_id: uuid.UUID, reason: str, actor: str = "operator"
    ) -> Optional[RouteProposal]:
        """Rejects a proposed bypass route."""
        proposal = await self.repository.get_proposal(proposal_id)
        if not proposal:
            return None

        now_utc = datetime.now(timezone.utc)
        proposal.status = RouteStatus.REJECTED.value
        proposal.explanation = f"Rejected by {actor}: {reason}"
        proposal.updated_at = now_utc
        return await self.repository.update_proposal(proposal)

    async def get_active_route(self, vehicle_id: str) -> Optional[PlannedRoute]:
        return await self.repository.get_active_route(vehicle_id)

    async def get_route(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        return await self.repository.get_route_by_id(route_id)

    async def get_proposal(self, proposal_id: uuid.UUID) -> Optional[RouteProposal]:
        return await self.repository.get_proposal(proposal_id)

    async def list_proposals(self, vehicle_id: str) -> List[RouteProposal]:
        return await self.repository.list_proposals_for_vehicle(vehicle_id)

    async def list_active_routes(self) -> List[PlannedRoute]:
        return await self.repository.list_active_routes()

    async def list_all_proposals(self, limit: int = 100) -> List[RouteProposal]:
        return await self.repository.list_all_proposals(limit=limit)
