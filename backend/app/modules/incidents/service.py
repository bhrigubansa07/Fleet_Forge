import logging
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.modules.incidents.models import Incident, IncidentTimeline
from app.modules.incidents.repository import IncidentRepositoryInterface
from app.modules.incidents.schemas import (
    AffectedVehicleLiveDetail,
    IncidentAcknowledgeRequest,
    IncidentCreate,
    IncidentOverviewResponse,
    IncidentRead,
    IncidentResolveRequest,
    IncidentStatus,
    IncidentUpdate,
    RoadIncidentKafkaEvent,
    TimelineEventType,
)
from app.modules.telemetry.normalizer import DEFAULT_ASSET_MAPPING

logger = logging.getLogger("fleetforge.incidents.service")


class IncidentService:
    """
    Business service orchestrating incident lifecycle transitions,
    external provider synchronization, deduplication, and immutable audit logs.
    """

    def __init__(self, repository: IncidentRepositoryInterface):
        self.repository = repository

    async def create_incident(
        self, data: IncidentCreate, actor: str = "system"
    ) -> Incident:
        """
        Creates a new incident and logs the initial CREATED timeline event.
        """
        now_utc = datetime.now(timezone.utc)
        incident_id = uuid.uuid4()

        # Build GeoJSON geometry if not provided
        location_geom = data.location
        if not location_geom:
            location_geom = {
                "type": "Point",
                "coordinates": [data.longitude, data.latitude],
            }

        incident = Incident(
            id=incident_id,
            incident_type=data.incident_type.value,
            severity=data.severity.value,
            status=data.status.value,
            title=data.title,
            description=data.description,
            location=location_geom,
            latitude=data.latitude,
            longitude=data.longitude,
            radius_meters=data.radius_meters,
            affected_roads=data.affected_roads,
            source=data.source,
            provider_incident_id=data.provider_incident_id,
            delay_seconds=data.delay_seconds,
            source_data=data.source_data,
            created_at=now_utc,
            updated_at=now_utc,
        )

        saved = await self.repository.save(incident)

        # Record timeline event
        timeline_entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=incident_id,
            event_type=TimelineEventType.CREATED.value,
            actor=actor,
            message=f"Incident '{data.title}' created with severity {data.severity.value} from source '{data.source}'.",
            metadata_json={
                "incident_type": data.incident_type.value,
                "severity": data.severity.value,
                "source": data.source,
                "provider_incident_id": data.provider_incident_id,
                "coordinates": [data.longitude, data.latitude],
            },
            created_at=now_utc,
        )
        await self.repository.add_timeline_entry(timeline_entry)

        logger.info(
            "Created incident %s [%s] from %s",
            incident.id,
            incident.incident_type,
            incident.source,
        )
        return saved

    async def upsert_from_provider(
        self, data: IncidentCreate, actor: str = "tomtom-monitor"
    ) -> Tuple[Incident, bool]:
        """
        Idempotent external incident upsert.
        If an incident with (source, provider_incident_id) exists, updates it without creating duplicates.
        Returns tuple of (incident, is_new).
        """
        if not data.provider_incident_id:
            # Without provider ID, treats as new unique incident
            created = await self.create_incident(data, actor=actor)
            return created, True

        existing = await self.repository.get_by_source_and_provider_id(
            data.source, data.provider_incident_id
        )

        now_utc = datetime.now(timezone.utc)

        if existing is None:
            created = await self.create_incident(data, actor=actor)
            return created, True

        # Existing incident found: update properties and log EXTERNAL_UPDATE
        existing.severity = data.severity.value
        existing.title = data.title
        existing.description = data.description
        existing.delay_seconds = data.delay_seconds
        existing.affected_roads = data.affected_roads
        existing.source_data = data.source_data
        existing.latitude = data.latitude
        existing.longitude = data.longitude
        if data.location:
            existing.location = data.location
        existing.updated_at = now_utc

        # If it was resolved, re-activate
        reactivated = False
        if existing.status == IncidentStatus.RESOLVED.value:
            existing.status = IncidentStatus.ACTIVE.value
            existing.resolved_at = None
            existing.resolved_by = None
            reactivated = True

        updated = await self.repository.update(existing)

        msg = f"External update from {data.source} [{data.provider_incident_id}]. Severity: {data.severity.value}, Delay: {data.delay_seconds}s."
        if reactivated:
            msg += " Incident re-activated due to recurrence in external feed."

        timeline_entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=existing.id,
            event_type=TimelineEventType.EXTERNAL_UPDATE.value,
            actor=actor,
            message=msg,
            metadata_json={
                "delay_seconds": data.delay_seconds,
                "severity": data.severity.value,
                "reactivated": reactivated,
            },
            created_at=now_utc,
        )
        await self.repository.add_timeline_entry(timeline_entry)

        logger.debug(
            "Updated existing provider incident %s [%s]",
            existing.id,
            existing.provider_incident_id,
        )
        return updated, False

    async def update_incident(
        self,
        incident_id: uuid.UUID,
        updates: IncidentUpdate,
        actor: str = "operator",
    ) -> Optional[Incident]:
        """
        Applies partial updates to an incident and records an UPDATED timeline event.
        """
        incident = await self.repository.get_by_id(incident_id)
        if not incident:
            return None

        now_utc = datetime.now(timezone.utc)
        diff: Dict[str, Any] = {}

        if updates.severity is not None:
            diff["severity"] = {"from": incident.severity, "to": updates.severity.value}
            incident.severity = updates.severity.value
        if updates.status is not None:
            diff["status"] = {"from": incident.status, "to": updates.status.value}
            incident.status = updates.status.value
        if updates.title is not None:
            diff["title"] = updates.title
            incident.title = updates.title
        if updates.description is not None:
            diff["description"] = updates.description
            incident.description = updates.description
        if updates.delay_seconds is not None:
            diff["delay_seconds"] = updates.delay_seconds
            incident.delay_seconds = updates.delay_seconds
        if updates.radius_meters is not None:
            diff["radius_meters"] = updates.radius_meters
            incident.radius_meters = updates.radius_meters
        if updates.affected_roads is not None:
            diff["affected_roads"] = updates.affected_roads
            incident.affected_roads = updates.affected_roads

        incident.updated_at = now_utc
        saved = await self.repository.update(incident)

        timeline_entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=incident_id,
            event_type=TimelineEventType.UPDATED.value,
            actor=actor,
            message=f"Incident properties updated by {actor}.",
            metadata_json={"changes": diff},
            created_at=now_utc,
        )
        await self.repository.add_timeline_entry(timeline_entry)

        return saved

    async def acknowledge_incident(
        self, incident_id: uuid.UUID, req: IncidentAcknowledgeRequest
    ) -> Optional[Incident]:
        """
        Transitions incident status to INVESTIGATING / ACKNOWLEDGED.
        """
        incident = await self.repository.get_by_id(incident_id)
        if not incident:
            return None

        now_utc = datetime.now(timezone.utc)
        incident.status = IncidentStatus.INVESTIGATING.value
        incident.acknowledged_at = now_utc
        incident.acknowledged_by = req.acknowledged_by
        incident.updated_at = now_utc

        saved = await self.repository.update(incident)

        timeline_entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=incident_id,
            event_type=TimelineEventType.ACKNOWLEDGED.value,
            actor=req.acknowledged_by,
            message=f"Incident acknowledged by {req.acknowledged_by}. Status transitioned to INVESTIGATING. Notes: {req.notes or 'None'}",
            metadata_json={"notes": req.notes, "status": incident.status},
            created_at=now_utc,
        )
        await self.repository.add_timeline_entry(timeline_entry)

        logger.info("Incident %s acknowledged by %s", incident_id, req.acknowledged_by)
        return saved

    async def resolve_incident(
        self, incident_id: uuid.UUID, req: IncidentResolveRequest
    ) -> Optional[Incident]:
        """
        Transitions incident status to RESOLVED and records resolution notes.
        """
        incident = await self.repository.get_by_id(incident_id)
        if not incident:
            return None

        now_utc = datetime.now(timezone.utc)
        incident.status = IncidentStatus.RESOLVED.value
        incident.resolved_at = now_utc
        incident.resolved_by = req.resolved_by
        incident.resolution_notes = req.resolution_notes
        incident.updated_at = now_utc

        saved = await self.repository.update(incident)

        timeline_entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=incident_id,
            event_type=TimelineEventType.RESOLVED.value,
            actor=req.resolved_by,
            message=f"Incident resolved by {req.resolved_by}. Resolution: {req.resolution_notes or 'Marked resolved'}",
            metadata_json={
                "resolution_notes": req.resolution_notes,
                "resolved_at": now_utc.isoformat(),
            },
            created_at=now_utc,
        )
        await self.repository.add_timeline_entry(timeline_entry)

        logger.info("Incident %s resolved by %s", incident_id, req.resolved_by)
        return saved

    async def add_note(
        self, incident_id: uuid.UUID, actor: str, note: str
    ) -> Optional[IncidentTimeline]:
        """
        Appends an operator note to the incident timeline.
        """
        incident = await self.repository.get_by_id(incident_id)
        if not incident:
            return None

        now_utc = datetime.now(timezone.utc)
        entry = IncidentTimeline(
            id=uuid.uuid4(),
            incident_id=incident_id,
            event_type=TimelineEventType.NOTE_ADDED.value,
            actor=actor,
            message=note,
            metadata_json={"note": note},
            created_at=now_utc,
        )
        saved_entry = await self.repository.add_timeline_entry(entry)
        return saved_entry

    async def get_incident(self, incident_id: uuid.UUID) -> Optional[Incident]:
        return await self.repository.get_by_id(incident_id)

    async def list_incidents(
        self,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        incident_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Incident], int]:
        return await self.repository.list(
            status=status,
            severity=severity,
            incident_type=incident_type,
            limit=limit,
            offset=offset,
        )

    async def get_timeline(
        self, incident_id: uuid.UUID
    ) -> List[IncidentTimeline]:
        return await self.repository.get_timeline(incident_id)

    _cached_overview: Optional[tuple] = None
    _CACHE_TTL: float = 2.0

    async def get_overview(self) -> IncidentOverviewResponse:
        import time
        now = time.time()
        if IncidentService._cached_overview and (now - IncidentService._cached_overview[0]) < IncidentService._CACHE_TTL:
            return IncidentService._cached_overview[1]
        stats = await self.repository.get_overview_stats()
        resp = IncidentOverviewResponse(**stats)
        IncidentService._cached_overview = (now, resp)
        return resp

    async def process_road_incident_event(
        self, event: RoadIncidentKafkaEvent
    ) -> Tuple[Incident, bool, str]:
        """
        Idempotently processes ROAD_INCIDENT and ROAD_CLEARED events from Kafka.
        Returns (incident, is_new, action_taken).
        """
        existing_by_event = await self.repository.get_by_event_id(event.event_id)
        if existing_by_event is not None:
            return existing_by_event, False, "DUPLICATE"

        now_utc = datetime.now(timezone.utc)
        snapshots = [v.model_dump(mode="json") for v in event.affected_vehicles]
        location_dict = event.location.model_dump(mode="json")
        veh_count = event.affected_vehicle_count or len(snapshots)
        existing = await self.repository.get_by_id(event.incident_id)

        if event.event_type == "ROAD_CLEARED":
            cleared_at = event.cleared_at or event.published_at or now_utc
            if existing is not None:
                existing.status = IncidentStatus.CLEARED.value
                existing.cleared_event_id = event.event_id
                existing.cleared_at = cleared_at
                existing.cleared_reason = event.cleared_reason
                existing.cleared_by = event.cleared_by
                existing.resolved_at = cleared_at
                existing.resolved_by = event.cleared_by
                existing.resolution_notes = event.cleared_reason
                existing.published_at = event.published_at or existing.published_at
                existing.updated_at = now_utc
                if not existing.affected_vehicles and snapshots:
                    existing.affected_vehicles = snapshots
                    existing.affected_vehicle_count = veh_count
                saved = await self.repository.update(existing)
                is_new = False
            else:
                inc = Incident(
                    id=event.incident_id,
                    incident_type=event.incident_type,
                    severity=event.severity,
                    status=IncidentStatus.CLEARED.value,
                    title=f"{event.incident_type.replace('_', ' ').title()} ({event.severity})",
                    description=event.description or f"{event.incident_type} cleared",
                    location=location_dict,
                    latitude=event.location.latitude,
                    longitude=event.location.longitude,
                    radius_meters=event.location.radius_meters,
                    affected_roads=[],
                    source=event.source,
                    provider_incident_id=str(event.incident_id),
                    cleared_event_id=event.event_id,
                    affected_vehicles=snapshots,
                    affected_vehicle_count=veh_count,
                    occurred_at=event.occurred_at or now_utc,
                    published_at=event.published_at or now_utc,
                    cleared_at=cleared_at,
                    cleared_reason=event.cleared_reason,
                    cleared_by=event.cleared_by,
                    resolved_at=cleared_at,
                    resolved_by=event.cleared_by,
                    resolution_notes=event.cleared_reason,
                    created_at=event.occurred_at or now_utc,
                    updated_at=now_utc,
                )
                saved = await self.repository.save(inc)
                is_new = True

            await self.repository.add_timeline_entry(
                IncidentTimeline(
                    id=uuid.uuid4(),
                    incident_id=saved.id,
                    event_type=TimelineEventType.RESOLVED.value,
                    actor=event.cleared_by or "road-intelligence-kafka",
                    message=event.cleared_reason or "Road incident cleared via Road Intelligence.",
                    metadata_json={
                        "event_id": str(event.event_id),
                        "cleared_at": cleared_at.isoformat(),
                    },
                    created_at=now_utc,
                )
            )
            return saved, is_new, "CLEARED"

        # ROAD_INCIDENT
        if existing is not None:
            if existing.status == IncidentStatus.CLEARED.value:
                if existing.event_id is None:
                    existing.event_id = event.event_id
                    existing = await self.repository.update(existing)
                return existing, False, "IGNORED_ALREADY_CLEARED"

            existing.severity = event.severity
            existing.incident_type = event.incident_type
            existing.description = event.description or existing.description
            existing.location = location_dict
            existing.latitude = event.location.latitude
            existing.longitude = event.location.longitude
            existing.radius_meters = event.location.radius_meters
            if existing.event_id is None:
                existing.event_id = event.event_id
            existing.published_at = event.published_at or existing.published_at
            existing.updated_at = now_utc
            saved = await self.repository.update(existing)
            await self.repository.add_timeline_entry(
                IncidentTimeline(
                    id=uuid.uuid4(),
                    incident_id=saved.id,
                    event_type=TimelineEventType.EXTERNAL_UPDATE.value,
                    actor="road-intelligence-kafka",
                    message=f"Updated from ROAD_INCIDENT event {event.event_id}.",
                    metadata_json={"event_id": str(event.event_id)},
                    created_at=now_utc,
                )
            )
            return saved, False, "UPDATED"

        inc = Incident(
            id=event.incident_id,
            incident_type=event.incident_type,
            severity=event.severity,
            status=event.status or IncidentStatus.ACTIVE.value,
            title=f"{event.incident_type.replace('_', ' ').title()} ({event.severity})",
            description=event.description or f"{event.incident_type} detected by Road Intelligence",
            location=location_dict,
            latitude=event.location.latitude,
            longitude=event.location.longitude,
            radius_meters=event.location.radius_meters,
            affected_roads=[],
            source=event.source,
            provider_incident_id=str(event.incident_id),
            event_id=event.event_id,
            affected_vehicles=snapshots,
            affected_vehicle_count=veh_count,
            occurred_at=event.occurred_at or now_utc,
            published_at=event.published_at or now_utc,
            created_at=event.occurred_at or now_utc,
            updated_at=now_utc,
        )
        saved = await self.repository.save(inc)
        await self.repository.add_timeline_entry(
            IncidentTimeline(
                id=uuid.uuid4(),
                incident_id=saved.id,
                event_type=TimelineEventType.CREATED.value,
                actor="road-intelligence-kafka",
                message=f"Road incident created from Kafka event {event.event_id} ({veh_count} affected vehicles).",
                metadata_json={
                    "event_id": str(event.event_id),
                    "affected_vehicle_count": veh_count,
                },
                created_at=now_utc,
            )
        )
        return saved, True, "CREATED"

    async def enrich_incidents_with_vehicles(
        self, incidents: List[Incident]
    ) -> List[IncidentRead]:
        """
        Converts ORM incidents to IncidentRead and attaches live vehicle details
        matched via affected_vehicles[].asset_id -> Vehicle.vehicle_id, without
        modifying the preserved historical affected_vehicles snapshot.
        """
        if not incidents:
            return []

        candidate_vids: List[str] = []
        for inc in incidents:
            for snap in inc.affected_vehicles or []:
                asset_id = snap.get("asset_id") if isinstance(snap, dict) else getattr(snap, "asset_id", None)
                if asset_id:
                    candidate_vids.append(DEFAULT_ASSET_MAPPING.get(asset_id, asset_id))

        vehicles_by_id = await self.repository.get_vehicles_by_ids(candidate_vids)

        enriched: List[IncidentRead] = []
        for inc in incidents:
            read_model = IncidentRead.model_validate(inc)
            live_details: List[AffectedVehicleLiveDetail] = []
            for snap in read_model.affected_vehicles:
                mapped_vid = DEFAULT_ASSET_MAPPING.get(snap.asset_id, snap.asset_id)
                veh = vehicles_by_id.get(mapped_vid)
                if veh is not None:
                    curr_dist: Optional[float] = None
                    if (
                        veh.latitude is not None
                        and veh.longitude is not None
                        and inc.latitude is not None
                        and inc.longitude is not None
                    ):
                        curr_dist = round(
                            self._haversine_meters(
                                inc.latitude, inc.longitude, veh.latitude, veh.longitude
                            ),
                            2,
                        )
                    live_details.append(
                        AffectedVehicleLiveDetail(
                            asset_id=snap.asset_id,
                            vehicle_id=veh.vehicle_id,
                            registration_number=veh.registration_number,
                            current_status=veh.status.value if hasattr(veh.status, "value") else str(veh.status),
                            latest_latitude=veh.latitude,
                            latest_longitude=veh.longitude,
                            current_speed=veh.current_speed,
                            heading=veh.heading,
                            snapshot_distance_meters=snap.distance_meters,
                            current_distance_meters=curr_dist,
                            incident_severity=str(read_model.severity),
                            last_telemetry_timestamp=veh.last_telemetry_timestamp,
                        )
                    )
            read_model.affected_vehicles_live = live_details
            enriched.append(read_model)
        return enriched

    @staticmethod
    def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Calculates great-circle Haversine distance in meters between two WGS84 points."""
        earth_radius_m = 6371000.0
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlambda = math.radians(lon2 - lon1)
        a = (
            math.sin(dphi / 2.0) ** 2
            + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
        )
        return earth_radius_m * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
