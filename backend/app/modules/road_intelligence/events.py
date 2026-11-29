import asyncio
import logging
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, Field

from app.modules.road_intelligence.schemas import (
    FleetForgeIncidentType,
    IncidentSeverity,
    RoadIncidentStatus,
)
from app.modules.road_intelligence.models import RoadIncident

logger = logging.getLogger("fleetforge.road_intelligence.events")


class RoadIncidentEventType(str, Enum):
    """
    FleetForge real-time frontend application event contracts.
    """
    ROAD_INCIDENT_DETECTED = "ROAD_INCIDENT_DETECTED"
    ROAD_INCIDENT_UPDATED = "ROAD_INCIDENT_UPDATED"
    ROAD_INCIDENT_CLEARED = "ROAD_INCIDENT_CLEARED"
    FLEET_IMPACT_ANALYSIS_READY = "FLEET_IMPACT_ANALYSIS_READY"
    ROUTE_ALTERNATIVE_READY = "ROUTE_ALTERNATIVE_READY"
    ACTION_RECOMMENDATION_CREATED = "ACTION_RECOMMENDATION_CREATED"


class RoadIncidentEvent(BaseModel):
    """
    Full payload broadcasted to dashboard subscribers, WebSockets,
    and downstream domain services.
    """
    event_type: RoadIncidentEventType
    incident_id: Optional[UUID] = None
    provider: str = "tomtom"
    provider_incident_id: Optional[str] = None
    incident_type: Optional[FleetForgeIncidentType] = None
    severity: Optional[IncidentSeverity] = None
    status: Optional[RoadIncidentStatus] = None
    description: str = ""
    geometry: Dict[str, Any] = Field(default_factory=dict)
    affected_road_numbers: List[str] = Field(default_factory=list)
    delay_seconds: Optional[int] = None
    length_meters: Optional[float] = None
    magnitude_of_delay: Optional[str] = None

    # Fleet Impact, Routing & Action Fields for Frontend Contract
    affected_vehicle_ids: List[str] = Field(default_factory=list)
    route_changes: Optional[Dict[str, Any]] = None
    recommended_actions: List[str] = Field(default_factory=list)
    data_source: str = "tomtom-orbis"
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    def to_frontend_dict(self) -> Dict[str, Any]:
        """Serializes the event into the frontend-expected presentation structure."""
        return {
            "event_type": self.event_type.value,
            "incident_id": str(self.incident_id) if self.incident_id else None,
            "category": self.incident_type.value if self.incident_type else "UNKNOWN",
            "incident_location": self.geometry,
            "severity": self.severity.value if self.severity else "LOW",
            "affected_vehicle_ids": self.affected_vehicle_ids,
            "route_changes": self.route_changes,
            "recommended_actions": self.recommended_actions,
            "last_updated_timestamp": self.timestamp.isoformat(),
            "data_source": self.data_source,
            "description": self.description,
            "affected_roads": self.affected_road_numbers,
            "delay_seconds": self.delay_seconds,
        }


# Async event subscriber callable type
SubscriberFunc = Callable[[RoadIncidentEvent], Awaitable[None]]


class RoadIncidentEventPublisher:
    """
    Decoupled event broadcaster for real-time frontend and internal domain listeners.
    Ensures provider logic is decoupled from WebSocket hubs and dashboard UI protocols.
    """

    def __init__(self):
        self._subscribers: List[SubscriberFunc] = []
        self._history: List[RoadIncidentEvent] = []

    def subscribe(self, callback: SubscriberFunc) -> None:
        """Register an asynchronous event listener (e.g. WebSocket connection manager)."""
        if callback not in self._subscribers:
            self._subscribers.append(callback)
            logger.debug("Subscribed new listener %s", callback)

    def unsubscribe(self, callback: SubscriberFunc) -> None:
        """Unregister an existing listener."""
        if callback in self._subscribers:
            self._subscribers.remove(callback)
            logger.debug("Unsubscribed listener %s", callback)

    async def publish(self, event: RoadIncidentEvent) -> None:
        """Fan out event to all registered listeners."""
        self._history.append(event)
        if len(self._history) > 100:
            self._history.pop(0)

        logger.info(
            "Publishing %s for incident %s (source: %s)",
            event.event_type.value,
            event.incident_id,
            event.data_source,
        )

        if not self._subscribers:
            return

        tasks = []
        for sub in self._subscribers:
            try:
                res = sub(event)
                if asyncio.iscoroutine(res) or hasattr(res, "__await__"):
                    tasks.append(res)
            except Exception as exc:
                logger.error("Error creating subscriber task: %s", exc)

        if tasks:
            results = await asyncio.gather(*tasks, return_exceptions=True)
            for res in results:
                if isinstance(res, Exception):
                    logger.error("Error in incident event subscriber execution: %s", res)

    async def emit_detected(self, incident: RoadIncident) -> None:
        """Convenience method to publish ROAD_INCIDENT_DETECTED."""
        event = self._build_event(RoadIncidentEventType.ROAD_INCIDENT_DETECTED, incident)
        await self.publish(event)

    async def emit_updated(self, incident: RoadIncident) -> None:
        """Convenience method to publish ROAD_INCIDENT_UPDATED."""
        event = self._build_event(RoadIncidentEventType.ROAD_INCIDENT_UPDATED, incident)
        await self.publish(event)

    async def emit_cleared(self, incident: RoadIncident) -> None:
        """Convenience method to publish ROAD_INCIDENT_CLEARED."""
        event = self._build_event(RoadIncidentEventType.ROAD_INCIDENT_CLEARED, incident)
        await self.publish(event)

    async def emit_impact_ready(
        self,
        incident_id: UUID,
        affected_vehicle_ids: List[str],
        severity: IncidentSeverity,
        description: str,
        geometry: Dict[str, Any],
        affected_roads: List[str],
    ) -> None:
        """Convenience method to publish FLEET_IMPACT_ANALYSIS_READY."""
        event = RoadIncidentEvent(
            event_type=RoadIncidentEventType.FLEET_IMPACT_ANALYSIS_READY,
            incident_id=incident_id,
            severity=severity,
            description=description,
            geometry=geometry,
            affected_road_numbers=affected_roads,
            affected_vehicle_ids=affected_vehicle_ids,
            timestamp=datetime.now(timezone.utc),
        )
        await self.publish(event)

    async def emit_route_alternative_ready(
        self,
        incident_id: UUID,
        vehicle_id: str,
        route_changes: Dict[str, Any],
    ) -> None:
        """Convenience method to publish ROUTE_ALTERNATIVE_READY."""
        event = RoadIncidentEvent(
            event_type=RoadIncidentEventType.ROUTE_ALTERNATIVE_READY,
            incident_id=incident_id,
            affected_vehicle_ids=[vehicle_id],
            route_changes=route_changes,
            timestamp=datetime.now(timezone.utc),
        )
        await self.publish(event)

    async def emit_action_recommendation(
        self,
        incident_id: UUID,
        vehicle_id: str,
        recommended_actions: List[str],
        reason: str,
    ) -> None:
        """Convenience method to publish ACTION_RECOMMENDATION_CREATED."""
        event = RoadIncidentEvent(
            event_type=RoadIncidentEventType.ACTION_RECOMMENDATION_CREATED,
            incident_id=incident_id,
            affected_vehicle_ids=[vehicle_id],
            recommended_actions=recommended_actions,
            description=reason,
            timestamp=datetime.now(timezone.utc),
        )
        await self.publish(event)

    @staticmethod
    def _build_event(event_type: RoadIncidentEventType, incident: RoadIncident) -> RoadIncidentEvent:
        geom = incident.geometry if isinstance(incident.geometry, dict) else {}
        roads = incident.affected_road_numbers if isinstance(incident.affected_road_numbers, list) else []

        return RoadIncidentEvent(
            event_type=event_type,
            incident_id=incident.id,
            provider=incident.provider,
            provider_incident_id=incident.provider_incident_id,
            incident_type=FleetForgeIncidentType(incident.incident_type),
            severity=IncidentSeverity(incident.severity),
            status=RoadIncidentStatus(incident.status),
            description=incident.description,
            geometry=geom,
            affected_road_numbers=roads,
            delay_seconds=incident.delay_seconds,
            length_meters=incident.length_meters,
            magnitude_of_delay=incident.magnitude_of_delay,
            data_source=f"{incident.provider}-orbis",
            timestamp=datetime.now(timezone.utc),
        )

    def get_recent_events(self, limit: int = 20) -> List[RoadIncidentEvent]:
        """Returns recent broadcasted events."""
        return list(reversed(self._history[-limit:]))


# Global event publisher instance for modular integration
default_event_publisher = RoadIncidentEventPublisher()
