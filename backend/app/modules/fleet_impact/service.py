import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.modules.fleet_impact.kinematics import (
    ImpactThresholds,
    evaluate_incident_on_route,
)
from app.modules.fleet_impact.route_registry import (
    InMemoryVehicleRouteRegistry,
    VehicleRouteRegistryInterface,
)
from app.modules.fleet_impact.schemas import (
    FleetImpactAssessmentResult,
    KinematicProgress,
    ThreatTier,
    VehicleImpactAssessment,
    VehicleRoutePlan,
)
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventType,
    RoadIncidentEventPublisher,
    default_event_publisher,
)

logger = logging.getLogger("fleetforge.fleet_impact.service")


class VehicleSnapshot:
    """Standardized representation of a vehicle's kinematic state for impact analysis."""

    def __init__(
        self,
        vehicle_id: str,
        latitude: float,
        longitude: float,
        speed_kmh: float = 0.0,
        heading: float = 0.0,
        assigned_delivery: Optional[str] = None,
    ):
        self.vehicle_id = vehicle_id
        self.latitude = latitude
        self.longitude = longitude
        self.speed_kmh = speed_kmh
        self.heading = heading
        self.assigned_delivery = assigned_delivery


class FleetImpactService:
    """
    Fleet Impact Intelligence Service (Module 4).
    Evaluates topological intersection, kinematic progress (ahead vs. behind),
    and arrival delay without naive geographic proximity assumptions.
    """

    def __init__(
        self,
        route_registry: Optional[VehicleRouteRegistryInterface] = None,
        publisher: Optional[RoadIncidentEventPublisher] = None,
        fleet_vehicles_getter: Optional[Callable[[], Any]] = None,
        thresholds: Optional[ImpactThresholds] = None,
    ):
        self.route_registry = route_registry or InMemoryVehicleRouteRegistry()
        self.publisher = publisher or default_event_publisher
        self.fleet_vehicles_getter = fleet_vehicles_getter
        self.thresholds = thresholds or ImpactThresholds()

    async def assess_fleet_impact_for_incident(
        self,
        incident_id: uuid.UUID,
        geometry: Dict[str, Any],
        incident_type: str = "ROAD_OBSTRUCTION",
        severity: str = "HIGH",
        delay_seconds: Optional[int] = None,
        affected_roads: Optional[List[str]] = None,
        fleet_vehicles: Optional[List[VehicleSnapshot]] = None,
        thresholds: Optional[ImpactThresholds] = None,
    ) -> FleetImpactAssessmentResult:
        """
        Executes strict topological and kinematic evaluation for all active vehicles.
        """
        now_utc = datetime.now(timezone.utc)
        cfg = thresholds or self.thresholds
        vehicles = fleet_vehicles

        if vehicles is None:
            if self.fleet_vehicles_getter:
                vehicles = await self.fleet_vehicles_getter()
            else:
                vehicles = []

        affected_list: List[VehicleImpactAssessment] = []
        unaffected_list: List[VehicleImpactAssessment] = []
        unassessed_list: List[VehicleImpactAssessment] = []

        tier_1_count = 0
        tier_2_count = 0
        tier_3_count = 0
        tier_4_count = 0
        tier_5_unassessed_count = 0

        for veh in vehicles:
            route_plan = await self.route_registry.get_active_route(veh.vehicle_id)

            if not route_plan or len(route_plan.route_coordinates) < 2:
                # Vehicle has no usable registered planned route
                kinematics = KinematicProgress(
                    is_ahead=False,
                    distance_along_route_m=0.0,
                    estimated_time_to_impact_s=None,
                    route_intersection_point=None,
                    closest_point_on_route=(veh.longitude, veh.latitude),
                    distance_off_route_m=float("inf"),
                )
                assessment = VehicleImpactAssessment(
                    vehicle_id=veh.vehicle_id,
                    incident_id=incident_id,
                    threat_tier=ThreatTier.UNASSESSED_NO_ROUTE,
                    is_affected=False,
                    distance_to_incident_m=0.0,
                    estimated_time_to_impact_s=None,
                    estimated_delay_seconds=0,
                    delay_confidence="UNAVAILABLE",
                    delivery_id=veh.assigned_delivery,
                    sla_violation_risk="NONE",
                    new_estimated_arrival=None,
                    reason="No usable planned route available for vehicle; route impact cannot be determined.",
                    kinematics=kinematics,
                )
                unassessed_list.append(assessment)
                tier_5_unassessed_count += 1
                continue

            # Evaluate kinematic trajectory and route intersection
            kinematics = evaluate_incident_on_route(
                vehicle_lon=veh.longitude,
                vehicle_lat=veh.latitude,
                vehicle_speed_kmh=veh.speed_kmh,
                vehicle_heading=veh.heading,
                incident_geometry=geometry,
                route_polyline=route_plan.route_coordinates,
                buffer_meters=cfg.direct_obstruction_buffer_m,
                thresholds=cfg,
            )

            # Classify threat tier according to architecture specifications
            if not kinematics.is_ahead:
                # Downstream past hazard: vehicle has already passed the incident!
                tier = ThreatTier.UNAFFECTED
                is_affected = False
                reason = (
                    f"Incident is behind vehicle along route trajectory ({abs(kinematics.distance_along_route_m):.0f}m downstream). "
                    "Vehicle has already cleared the hazard zone."
                )
                tier_4_count += 1
            elif kinematics.distance_off_route_m <= cfg.direct_obstruction_buffer_m:
                # Planned route directly traverses the obstruction!
                is_affected = True
                if (
                    kinematics.distance_along_route_m <= cfg.approaching_distance_m
                    and (kinematics.estimated_time_to_impact_s or 999) <= cfg.approaching_time_seconds
                ):
                    tier = ThreatTier.APPROACHING_OBSTRUCTION
                    reason = (
                        f"Tier 1: Vehicle currently approaching hazard within {kinematics.distance_along_route_m:.0f}m "
                        f"(estimated time-to-impact {kinematics.estimated_time_to_impact_s:.0f}s). Immediate reroute/hold required."
                    )
                    tier_1_count += 1
                else:
                    tier = ThreatTier.ROUTE_DIRECTLY_OBSTRUCTED
                    reason = (
                        f"Tier 2: Planned route intersects hazard {kinematics.distance_along_route_m:.0f}m ahead. "
                        "Upstream with sufficient window for dynamic rerouting."
                    )
                    tier_2_count += 1
            elif kinematics.distance_off_route_m <= cfg.spillover_buffer_m:
                # Within adjacent corridor spillover buffer
                tier = ThreatTier.POTENTIALLY_AFFECTED
                is_affected = False
                reason = (
                    f"Tier 3: Route does not intersect hazard, but passes adjacent spillover buffer "
                    f"({kinematics.distance_off_route_m:.0f}m off route)."
                )
                tier_3_count += 1
            else:
                # Completely independent corridor
                tier = ThreatTier.UNAFFECTED
                is_affected = False
                reason = (
                    f"Tier 4: Route has zero topological overlap with incident "
                    f"({kinematics.distance_off_route_m:.0f}m lateral distance)."
                )
                tier_4_count += 1

            # Estimate delay and SLA impact
            if is_affected:
                if delay_seconds is not None:
                    est_delay = delay_seconds
                    delay_confidence = "CONFIRMED"
                else:
                    est_delay = 600  # Default 10-minute conservative estimate
                    delay_confidence = "ESTIMATED_DEFAULT"
            else:
                est_delay = 0
                delay_confidence = "NOT_APPLICABLE"

            sla_risk = "NONE"
            new_eta: Optional[datetime] = None

            if is_affected and route_plan.scheduled_eta:
                new_eta = route_plan.scheduled_eta + timedelta(seconds=est_delay)
                if route_plan.sla_deadline:
                    if new_eta > route_plan.sla_deadline:
                        sla_risk = "HIGH"
                    elif new_eta > route_plan.sla_deadline - timedelta(minutes=15):
                        sla_risk = "MODERATE"
                    else:
                        sla_risk = "LOW"

            assessment = VehicleImpactAssessment(
                vehicle_id=veh.vehicle_id,
                incident_id=incident_id,
                threat_tier=tier,
                is_affected=is_affected,
                distance_to_incident_m=max(0.0, kinematics.distance_along_route_m),
                estimated_time_to_impact_s=kinematics.estimated_time_to_impact_s,
                estimated_delay_seconds=est_delay,
                delay_confidence=delay_confidence,
                delivery_id=route_plan.delivery_id or veh.assigned_delivery,
                sla_violation_risk=sla_risk,
                new_estimated_arrival=new_eta,
                reason=reason,
                kinematics=kinematics,
            )

            if is_affected:
                affected_list.append(assessment)
            else:
                unaffected_list.append(assessment)

        result = FleetImpactAssessmentResult(
            incident_id=incident_id,
            timestamp=now_utc,
            total_fleet_evaluated=len(vehicles),
            affected_vehicles_count=len(affected_list),
            tier_1_approaching_count=tier_1_count,
            tier_2_obstructed_count=tier_2_count,
            tier_3_potentially_affected_count=tier_3_count,
            tier_4_unaffected_count=tier_4_count,
            unassessed_vehicles_count=tier_5_unassessed_count,
            affected_vehicles=affected_list,
            unaffected_vehicles=unaffected_list,
            unassessed_vehicles=unassessed_list,
        )

        # Broadcast FLEET_IMPACT_ANALYSIS_READY event conforming to Phase 4
        event = RoadIncidentEvent(
            event_type=RoadIncidentEventType.FLEET_IMPACT_ANALYSIS_READY,
            incident_id=incident_id,
            description=f"Fleet impact analysis ready: {len(affected_list)} vehicle(s) directly affected.",
            affected_vehicle_ids=[a.vehicle_id for a in affected_list],
            geometry=geometry,
            affected_road_numbers=affected_roads or [],
            delay_seconds=delay_seconds,
            timestamp=now_utc,
        )
        await self.publisher.publish(event)

        logger.info(
            "Completed fleet impact analysis for incident %s: %d/%d vehicles affected (Tier 1: %d, Tier 2: %d)",
            incident_id,
            len(affected_list),
            len(vehicles),
            tier_1_count,
            tier_2_count,
        )
        return result
