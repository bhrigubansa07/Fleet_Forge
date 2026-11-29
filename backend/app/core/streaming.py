import asyncio
import logging
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Callable, Dict, Generic, List, Optional, Set, TypeVar
from pydantic import BaseModel, Field

from app.core.config import settings

logger = logging.getLogger("fleetforge.streaming")


class StreamEventType(str, Enum):
    # Telemetry stream
    TELEMETRY_INGESTED = "TELEMETRY_INGESTED"
    TELEMETRY_ANOMALY_DETECTED = "TELEMETRY_ANOMALY_DETECTED"

    # Road Intelligence & Incidents
    ROAD_INCIDENT_DETECTED = "ROAD_INCIDENT_DETECTED"
    ROAD_INCIDENT_UPDATED = "ROAD_INCIDENT_UPDATED"
    ROAD_INCIDENT_CLEARED = "ROAD_INCIDENT_CLEARED"

    # Fleet Impact
    FLEET_IMPACT_ANALYSIS_READY = "FLEET_IMPACT_ANALYSIS_READY"

    # Route Intelligence
    ROUTE_PROPOSAL_GENERATED = "ROUTE_PROPOSAL_GENERATED"
    ROUTE_PROPOSAL_APPROVED = "ROUTE_PROPOSAL_APPROVED"

    # Autonomous Action Engine
    ACTION_PROPOSED = "ACTION_PROPOSED"
    ACTION_APPROVED = "ACTION_APPROVED"
    ACTION_DISPATCHED = "ACTION_DISPATCHED"
    ACTION_ACKNOWLEDGED = "ACTION_ACKNOWLEDGED"

    # Verification Engine
    ACTION_VERIFIED = "ACTION_VERIFIED"
    ACTION_FAILED = "ACTION_FAILED"


T = TypeVar("T")


class EventEnvelope(BaseModel, Generic[T]):
    """
    Standardized typed message envelope for Apache Kafka and Condense stream processing.
    Includes distributed correlation ID, natural partition key for per-vehicle ordering,
    idempotent event UUID, and strict schema versioning.
    """

    event_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    correlation_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    event_type: StreamEventType
    partition_key: str = Field(
        ...,
        description="Key used for Kafka topic partitioning (e.g., vehicle_id to ensure strict per-vehicle ordering)",
    )
    source: str = Field(
        default="fleetforge-backend",
        description="Component or sensor originating the event",
    )
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    schema_version: str = "1.0"
    payload: Dict[str, Any] = Field(default_factory=dict)


class TopicNamingStrategy:
    """
    Kafka and Condense topic name resolver.
    Strict rule: Never hardcode team topic prefix. Resolves prefix from environment
    credentials when assigned by hackathon organizers.
    """

    @classmethod
    def get_topic_name(cls, subtopic: str) -> str:
        prefix = settings.KAFKA_TOPIC_PREFIX or "<pending-team-prefix>"
        return f"{prefix}.{subtopic.lstrip('.')}"


class StreamingProducerInterface(ABC):
    """Abstract interface for producing events to Condense / Kafka message brokers."""

    @abstractmethod
    async def publish(self, topic: str, event: EventEnvelope) -> None:
        pass


class StreamingConsumerInterface(ABC):
    """Abstract interface for consuming events from Condense / Kafka message streams."""

    @abstractmethod
    async def subscribe(
        self, topic: str, handler: Callable[[EventEnvelope], Any]
    ) -> None:
        pass


class InMemoryStreamingBroker(
    StreamingProducerInterface, StreamingConsumerInterface
):
    """
    Local decoupled asynchronous message bus with idempotency guarantees.
    Used for local testing, background simulators, and decoupled execution
    prior to live Kafka credential provisioning.
    """

    def __init__(self):
        self._handlers: Dict[str, List[Callable[[EventEnvelope], Any]]] = {}
        self._processed_event_ids: Set[uuid.UUID] = set()
        self._lock = asyncio.Lock()

    async def publish(self, topic: str, event: EventEnvelope) -> None:
        async with self._lock:
            # Idempotent deduplication check
            if event.event_id in self._processed_event_ids:
                logger.warning(
                    "Duplicate event %s on topic %s ignored.", event.event_id, topic
                )
                return
            self._processed_event_ids.add(event.event_id)

        handlers = self._handlers.get(topic, [])
        for handler in handlers:
            try:
                res = handler(event)
                if asyncio.iscoroutine(res) or hasattr(res, "__await__"):
                    await res
            except Exception as exc:
                logger.error("Error in stream event handler for %s: %s", topic, exc)

    async def subscribe(
        self, topic: str, handler: Callable[[EventEnvelope], Any]
    ) -> None:
        async with self._lock:
            if topic not in self._handlers:
                self._handlers[topic] = []
            self._handlers[topic].append(handler)
            logger.debug("Subscribed handler to stream topic %s", topic)


# Global singleton streaming broker instance
default_streaming_broker = InMemoryStreamingBroker()
