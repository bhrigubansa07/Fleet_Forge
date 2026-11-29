import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional

from app.core.config import settings
from app.core.database import async_session_maker as default_session_maker
from app.modules.incidents.repository import (
    IncidentRepositoryInterface,
    SQLAlchemyIncidentRepository,
)
from app.modules.incidents.schemas import RoadIncidentKafkaEvent
from app.modules.incidents.service import IncidentService
from app.modules.incidents.websocket import IncidentWebSocketManager, incident_ws_manager

logger = logging.getLogger("fleetforge.incidents.kafka_consumer")


class RoadIncidentKafkaConsumer:
    """
    Dedicated asynchronous Kafka consumer for Road Intelligence events on topic
    `fleetforge_road_events_raw` using consumer group `fleetforge_backend_road_incidents`.

    Guarantees:
    - Independent from the 80-vehicle telemetry consumer (`fleetforge_backend`).
    - Manual offset commits strictly after PostgreSQL transaction commit.
    - Idempotent event deduplication via event_id / cleared_event_id.
    - Graceful handling of malformed JSON/schema payloads without crashing.
    - Automatic reconnection with exponential backoff on Kafka errors.
    - Real-time WebSocket broadcast after successful persistence.
    """

    def __init__(
        self,
        bootstrap_servers: Optional[str] = None,
        topic: Optional[str] = None,
        group_id: Optional[str] = None,
        session_maker: Optional[Any] = None,
        repo_factory: Optional[Callable[[Any], IncidentRepositoryInterface]] = None,
        ws_manager: Optional[IncidentWebSocketManager] = None,
        consumer_factory: Optional[Callable[[], Any]] = None,
    ):
        self.bootstrap_servers = bootstrap_servers or settings.KAFKA_BOOTSTRAP_SERVERS
        self.topic = topic or settings.KAFKA_ROAD_INCIDENTS_TOPIC
        self.group_id = group_id or settings.KAFKA_ROAD_INCIDENTS_CONSUMER_GROUP
        self._session_maker = session_maker
        self._repo_factory = repo_factory or SQLAlchemyIncidentRepository
        self.ws_manager = ws_manager or incident_ws_manager
        self._consumer_factory = consumer_factory

        self._running = False
        self._task: Optional[asyncio.Task] = None
        self._consumer: Any = None
        self._messages_consumed = 0
        self._messages_processed = 0
        self._messages_duplicated = 0
        self._messages_failed = 0
        self._last_error: Optional[str] = None
        self._last_heartbeat: Optional[datetime] = None

    @property
    def session_maker(self):
        return self._session_maker or default_session_maker

    @property
    def is_configured(self) -> bool:
        return bool(self.bootstrap_servers and self.topic and self.group_id)

    @property
    def is_running(self) -> bool:
        return self._running

    def get_status(self) -> Dict[str, Any]:
        return {
            "configured": self.is_configured,
            "running": self._running,
            "topic": self.topic,
            "group_id": self.group_id,
            "messages_consumed": self._messages_consumed,
            "messages_processed": self._messages_processed,
            "messages_duplicated": self._messages_duplicated,
            "messages_failed": self._messages_failed,
            "last_heartbeat": self._last_heartbeat.isoformat() if self._last_heartbeat else None,
            "last_error": self._last_error,
            "websocket_clients": self.ws_manager.active_connection_count,
        }

    async def start(self) -> bool:
        if not self.is_configured:
            logger.info("RoadIncidentKafkaConsumer not started: Kafka configuration incomplete.")
            return False
        if self._running:
            return True

        self._running = True
        self._task = asyncio.create_task(
            self._consume_loop(), name="fleetforge-kafka-road-incidents"
        )
        logger.info(
            "Started RoadIncidentKafkaConsumer (topic=%s, group_id=%s).",
            self.topic,
            self.group_id,
        )
        return True

    async def stop(self) -> bool:
        if not self._running:
            return False

        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        if self._consumer is not None:
            try:
                await self._consumer.stop()
            except Exception as exc:
                logger.warning("Error stopping RoadIncidentKafkaConsumer: %s", exc)
            self._consumer = None

        logger.info("Stopped RoadIncidentKafkaConsumer.")
        return True

    async def process_raw_message(self, raw_value: Any) -> bool:
        """
        Parses, validates, and persists a single road incident Kafka message.
        Returns True if message was handled (persisted, duplicate, or safely rejected malformed),
        False if transient DB infrastructure error occurred (so offset is NOT committed).
        """
        self._messages_consumed += 1
        try:
            if isinstance(raw_value, (bytes, bytearray)):
                payload_dict = json.loads(raw_value.decode("utf-8"))
            elif isinstance(raw_value, str):
                payload_dict = json.loads(raw_value)
            elif isinstance(raw_value, dict):
                payload_dict = raw_value
            else:
                raise ValueError(f"Unsupported payload type: {type(raw_value)}")

            event = RoadIncidentKafkaEvent.model_validate(payload_dict)
            if event.event_type not in ("ROAD_INCIDENT", "ROAD_CLEARED"):
                raise ValueError(f"Unsupported event_type: {event.event_type}")
        except Exception as parse_err:
            self._messages_failed += 1
            logger.warning("Malformed road incident Kafka message skipped: %s", parse_err)
            return True

        sm = self.session_maker
        if sm is None:
            raise RuntimeError(
                "Cannot persist road incident: DATABASE_URL is not configured."
            )

        async with sm() as session:
            try:
                repo = self._repo_factory(session)
                service = IncidentService(repository=repo)
                saved, _is_new, action = await service.process_road_incident_event(event)
                await session.commit()
            except Exception as db_err:
                await session.rollback()
                self._last_error = str(db_err)
                logger.error("Failed to persist road incident %s: %s", event.incident_id, db_err)
                return False

        if action == "DUPLICATE":
            self._messages_duplicated += 1
            logger.debug("Skipped duplicate road incident event_id=%s", event.event_id)
            return True

        self._messages_processed += 1
        logger.info(
            "Processed road incident %s: event_type=%s status=%s severity=%s affected=%d",
            saved.id,
            event.event_type,
            saved.status,
            saved.severity,
            saved.affected_vehicle_count,
        )

        # Broadcast real-time update to connected frontend WebSocket clients
        ws_payload = {
            "event_type": event.event_type,
            "incident_id": str(saved.id),
            "status": saved.status,
            "severity": saved.severity,
            "incident_type": saved.incident_type,
            "location": saved.location,
            "affected_vehicle_count": saved.affected_vehicle_count,
            "affected_vehicles": saved.affected_vehicles,
            "description": saved.description,
            "occurred_at": saved.occurred_at.isoformat() if saved.occurred_at else None,
            "cleared_at": saved.cleared_at.isoformat() if saved.cleared_at else None,
            "cleared_reason": saved.cleared_reason,
            "cleared_by": saved.cleared_by,
            "published_at": saved.published_at.isoformat() if saved.published_at else None,
        }
        try:
            await self.ws_manager.broadcast(ws_payload)
        except Exception as ws_err:
            logger.warning("WebSocket broadcast error for incident %s: %s", saved.id, ws_err)

        # Trigger asynchronous Impact -> Routing -> Action -> Verification orchestration
        # without blocking Kafka consumption or risking offset commits.
        if event.event_type == "ROAD_INCIDENT" and action in ("CREATED", "UPDATED"):
            try:
                from app.modules.incidents.orchestrator import run_incident_orchestration_task
                if self._repo_factory is SQLAlchemyIncidentRepository:
                    asyncio.create_task(
                        run_incident_orchestration_task(self.session_maker, saved.id),
                        name=f"orchestrate-{saved.id}",
                    )
            except Exception as orch_err:
                logger.warning("Failed to schedule incident orchestration for %s: %s", saved.id, orch_err)

        return True

    async def _consume_loop(self) -> None:
        backoff = 2
        max_backoff = 60

        while self._running:
            try:
                if self._consumer_factory is not None:
                    self._consumer = self._consumer_factory()
                else:
                    from aiokafka import AIOKafkaConsumer

                    consumer_kwargs: Dict[str, Any] = {
                        "bootstrap_servers": self.bootstrap_servers,
                        "group_id": self.group_id,
                        "auto_offset_reset": settings.KAFKA_ROAD_INCIDENTS_AUTO_OFFSET_RESET,
                        "enable_auto_commit": False,
                        "security_protocol": settings.KAFKA_SECURITY_PROTOCOL,
                    }
                    if settings.KAFKA_SECURITY_PROTOCOL.startswith("SASL"):
                        consumer_kwargs["sasl_mechanism"] = settings.KAFKA_SASL_MECHANISM
                        consumer_kwargs["sasl_plain_username"] = settings.KAFKA_SASL_USERNAME
                        consumer_kwargs["sasl_plain_password"] = settings.KAFKA_SASL_PASSWORD

                    self._consumer = AIOKafkaConsumer(self.topic, **consumer_kwargs)

                await self._consumer.start()
                logger.info(
                    "RoadIncidentKafkaConsumer connected (topic=%s, group_id=%s).",
                    self.topic,
                    self.group_id,
                )
                backoff = 2
                self._last_error = None

                while self._running:
                    self._last_heartbeat = datetime.now(timezone.utc)
                    records = await self._consumer.getmany(timeout_ms=1000, max_records=100)
                    if not records:
                        await asyncio.sleep(0.05)
                        continue

                    for tp, msgs in records.items():
                        for msg in msgs:
                            ok = await self.process_raw_message(getattr(msg, "value", msg))
                            if ok:
                                await self._consumer.commit({tp: msg.offset + 1})
                            else:
                                # Break out to retry with backoff without advancing offset
                                raise RuntimeError("Persistence failed; withholding offset commit.")

            except asyncio.CancelledError:
                break
            except Exception as exc:
                self._last_error = str(exc)
                logger.error(
                    "RoadIncidentKafkaConsumer error: %s. Reconnecting in %ds...",
                    exc,
                    backoff,
                )
                if self._consumer is not None:
                    try:
                        await self._consumer.stop()
                    except Exception:
                        pass
                    self._consumer = None
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, max_backoff)
