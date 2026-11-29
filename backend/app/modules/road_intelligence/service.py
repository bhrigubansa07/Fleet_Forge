import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from app.modules.road_intelligence.events import (
    RoadIncidentEventPublisher,
    default_event_publisher,
)
from app.modules.road_intelligence.models import RoadIncident
from app.modules.road_intelligence.providers.base import TrafficProvider
from app.modules.road_intelligence.repository import RoadIncidentRepositoryInterface
from app.modules.road_intelligence.schemas import (
    FleetForgeIncidentType,
    GeoJSONGeometry,
    IncidentSeverity,
    RawTrafficIncident,
    RoadIncidentImpactView,
    RoadIncidentRead,
    RoadIncidentStatus,
)

logger = logging.getLogger("fleetforge.road_intelligence.service")


class RoadIntelligenceService:
    """
    Core domain service managing the discovery, normalization, deduplication,
    lifecycle progression, and impact interface for external road incidents.
    """

    def __init__(
        self,
        repository: RoadIncidentRepositoryInterface,
        publisher: Optional[RoadIncidentEventPublisher] = None,
        grace_cycles: int = 2,
    ):
        self.repository = repository
        self.publisher = publisher or default_event_publisher
        self.grace_cycles = grace_cycles

    async def process_provider_incidents(
        self,
        provider: TrafficProvider,
        raw_incidents: List[RawTrafficIncident],
    ) -> Dict[str, Any]:
        """
        Processes, normalizes, and deduplicates a batch of raw traffic incidents
        from an external provider.
        """
        now_utc = datetime.now(timezone.utc)
        seen_provider_ids: Set[str] = set()

        detected_count = 0
        updated_count = 0
        unchanged_count = 0

        for raw in raw_incidents:
            seen_provider_ids.add(raw.provider_incident_id)

            incident_type, severity = provider.classify_incident(raw)

            existing = await self.repository.get_by_provider_id(
                raw.provider_name, raw.provider_incident_id
            )

            if existing is None:
                new_incident = RoadIncident(
                    id=uuid.uuid4(),
                    provider=raw.provider_name,
                    provider_incident_id=raw.provider_incident_id,
                    incident_type=incident_type.value,
                    severity=severity.value,
                    status=RoadIncidentStatus.ACTIVE.value,
                    original_category=str(raw.original_category),
                    description=raw.description,
                    geometry=raw.geometry.model_dump(),
                    affected_road_numbers=raw.affected_road_numbers,
                    delay_seconds=raw.delay_seconds,
                    length_meters=raw.length_meters,
                    magnitude_of_delay=raw.magnitude_of_delay,
                    start_time=raw.start_time,
                    end_time=raw.end_time,
                    last_report_time=raw.last_report_time or now_utc,
                    data_freshness=now_utc,
                    confidence=raw.confidence or 1.0,
                    missed_poll_cycles=0,
                    created_at=now_utc,
                    updated_at=now_utc,
                )
                saved = await self.repository.save(new_incident)
                await self.publisher.emit_detected(saved)
                detected_count += 1
                logger.info(
                    "Detected new %s [%s] on %s via %s",
                    incident_type.value,
                    raw.provider_incident_id,
                    raw.affected_road_numbers,
                    raw.provider_name,
                )

            else:
                is_changed = self._has_incident_changed(existing, raw, incident_type, severity)

                existing.data_freshness = now_utc
                existing.last_report_time = raw.last_report_time or now_utc
                existing.missed_poll_cycles = 0

                if is_changed or existing.status != RoadIncidentStatus.ACTIVE.value:
                    existing.incident_type = incident_type.value
                    existing.severity = severity.value
                    existing.status = RoadIncidentStatus.ACTIVE.value
                    existing.description = raw.description
                    existing.geometry = raw.geometry.model_dump()
                    existing.affected_road_numbers = raw.affected_road_numbers
                    existing.delay_seconds = raw.delay_seconds
                    existing.length_meters = raw.length_meters
                    existing.magnitude_of_delay = raw.magnitude_of_delay
                    existing.start_time = raw.start_time
                    existing.end_time = raw.end_time
                    existing.updated_at = now_utc

                    updated = await self.repository.update(existing)
                    await self.publisher.emit_updated(updated)
                    updated_count += 1
                    logger.debug("Updated incident [%s] with new provider data", existing.provider_incident_id)
                else:
                    await self.repository.update(existing)
                    unchanged_count += 1

        cleared_incidents = await self.repository.mark_missed_or_resolved(
            provider.provider_name, seen_provider_ids, grace_cycles=self.grace_cycles
        )
        for cleared in cleared_incidents:
            await self.publisher.emit_cleared(cleared)
            logger.info("Cleared incident [%s] after %d missed poll cycles", cleared.provider_incident_id, self.grace_cycles)

        total_active = await self.repository.count_active()

        return {
            "detected": detected_count,
            "updated": updated_count,
            "unchanged": unchanged_count,
            "cleared": len(cleared_incidents),
            "total_active": total_active,
        }

    @staticmethod
    def _has_incident_changed(
        existing: RoadIncident,
        raw: RawTrafficIncident,
        new_type: FleetForgeIncidentType,
        new_severity: IncidentSeverity,
    ) -> bool:
        """Determines if the provider payload represents a significant update."""
        if existing.incident_type != new_type.value:
            return True
        if existing.severity != new_severity.value:
            return True
        if existing.delay_seconds != raw.delay_seconds:
            return True
        if existing.description != raw.description:
            return True
        if existing.affected_road_numbers != raw.affected_road_numbers:
            return True
        if existing.geometry != raw.geometry.model_dump():
            return True
        return False

    async def get_active_incidents_for_impact(self) -> List[RoadIncidentImpactView]:
        """
        Exposes active incidents to Module 4 (Fleet Impact Intelligence).
        Does NOT perform simplistic proximity calculations. Provides the
        authoritative geometry, affected road segment, severity, and freshness
        for topological planned-route intersection analysis.
        """
        incidents, _ = await self.repository.list_active(limit=500)
        views = []
        for inc in incidents:
            geom_dict = inc.geometry if isinstance(inc.geometry, dict) else {}
            views.append(
                RoadIncidentImpactView(
                    incident_id=inc.id,
                    provider=inc.provider,
                    provider_incident_id=inc.provider_incident_id,
                    incident_type=FleetForgeIncidentType(inc.incident_type),
                    severity=IncidentSeverity(inc.severity),
                    status=RoadIncidentStatus(inc.status),
                    incident_geometry=GeoJSONGeometry(
                        type=geom_dict.get("type", "Point"),
                        coordinates=geom_dict.get("coordinates", [0.0, 0.0]),
                    ),
                    affected_road_segment=inc.affected_road_numbers or [],
                    delay_seconds=inc.delay_seconds,
                    length_meters=inc.length_meters,
                    incident_freshness=inc.data_freshness,
                    description=inc.description,
                )
            )
        return views

    async def list_incidents(
        self,
        incident_type: Optional[FleetForgeIncidentType] = None,
        severity: Optional[IncidentSeverity] = None,
        status: Optional[RoadIncidentStatus] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncidentRead], int]:
        """Query road incidents with pagination and filtering."""
        if status == RoadIncidentStatus.ACTIVE or (status is None and incident_type is None and severity is None):
            items, total = await self.repository.list_active(
                incident_type=incident_type, severity=severity, limit=limit, offset=offset
            )
        else:
            items, total = await self.repository.list_all(
                status=status, incident_type=incident_type, limit=limit, offset=offset
            )

        reads = []
        for item in items:
            geom_dict = item.geometry if isinstance(item.geometry, dict) else {}
            roads = item.affected_road_numbers if isinstance(item.affected_road_numbers, list) else []
            reads.append(
                RoadIncidentRead(
                    id=item.id,
                    provider=item.provider,
                    provider_incident_id=item.provider_incident_id,
                    incident_type=FleetForgeIncidentType(item.incident_type),
                    severity=IncidentSeverity(item.severity),
                    status=RoadIncidentStatus(item.status),
                    original_category=item.original_category,
                    description=item.description,
                    geometry=GeoJSONGeometry(
                        type=geom_dict.get("type", "Point"),
                        coordinates=geom_dict.get("coordinates", [0.0, 0.0]),
                    ),
                    affected_road_numbers=roads,
                    delay_seconds=item.delay_seconds,
                    length_meters=item.length_meters,
                    magnitude_of_delay=item.magnitude_of_delay,
                    start_time=item.start_time,
                    end_time=item.end_time,
                    last_report_time=item.last_report_time,
                    data_freshness=item.data_freshness,
                    confidence=item.confidence,
                    missed_poll_cycles=item.missed_poll_cycles,
                    created_at=item.created_at,
                    updated_at=item.updated_at,
                )
            )
        return reads, total

    async def get_incident(self, incident_id: uuid.UUID) -> Optional[RoadIncidentRead]:
        """Fetch a single incident by ID."""
        item = await self.repository.get_by_id(incident_id)
        if not item:
            return None

        geom_dict = item.geometry if isinstance(item.geometry, dict) else {}
        roads = item.affected_road_numbers if isinstance(item.affected_road_numbers, list) else []
        return RoadIncidentRead(
            id=item.id,
            provider=item.provider,
            provider_incident_id=item.provider_incident_id,
            incident_type=FleetForgeIncidentType(item.incident_type),
            severity=IncidentSeverity(item.severity),
            status=RoadIncidentStatus(item.status),
            original_category=item.original_category,
            description=item.description,
            geometry=GeoJSONGeometry(
                type=geom_dict.get("type", "Point"),
                coordinates=geom_dict.get("coordinates", [0.0, 0.0]),
            ),
            affected_road_numbers=roads,
            delay_seconds=item.delay_seconds,
            length_meters=item.length_meters,
            magnitude_of_delay=item.magnitude_of_delay,
            start_time=item.start_time,
            end_time=item.end_time,
            last_report_time=item.last_report_time,
            data_freshness=item.data_freshness,
            confidence=item.confidence,
            missed_poll_cycles=item.missed_poll_cycles,
            created_at=item.created_at,
            updated_at=item.updated_at,
        )

