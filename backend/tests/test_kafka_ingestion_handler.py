import asyncio
import uuid
import pytest
from datetime import datetime, timezone
from typing import Any, List
from unittest.mock import AsyncMock, MagicMock

from app.core.kafka_consumer import ResilientKafkaConsumer
from app.modules.telemetry.kafka_handler import (
    KafkaIngestionHandler,
    create_kafka_ingestion_handler,
)
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.normalizer import DeadLetterQueue
from app.modules.telemetry.repository import InMemoryTelemetryRepository
from app.modules.telemetry.schemas import TelemetryEventInput
from app.modules.fuel.repository import InMemoryFuelRepository
from app.modules.tyres.repository import InMemoryTyreRepository


class MockAsyncSession:
    """Mock database session simulating SQLAlchemy AsyncSession transaction lifecycle."""

    def __init__(self, should_fail_commit: bool = False):
        self.should_fail_commit = should_fail_commit
        self.committed = False
        self.rolled_back = False
        self.closed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        self.closed = True

    async def commit(self):
        if self.should_fail_commit:
            raise RuntimeError("Simulated PostgreSQL connection failure during commit")
        self.committed = True

    async def rollback(self):
        self.rolled_back = True


@pytest.fixture
def mock_telemetry_stack():
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104", "FF-219"])
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue(max_size=100)

    session = MockAsyncSession()

    handler = KafkaIngestionHandler(
        session_maker=lambda: session,
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    return {
        "session": session,
        "telemetry_repo": telemetry_repo,
        "fuel_repo": fuel_repo,
        "tyre_repo": tyre_repo,
        "dlq": dlq,
        "handler": handler,
    }


def make_sample_event(vehicle_id: str = "FF-104", speed: float = 55.0) -> TelemetryEventInput:
    return TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id=vehicle_id,
        timestamp=datetime.now(timezone.utc),
        latitude=28.3536,
        longitude=79.4243,
        speed=speed,
        heading=180.0,
        fuel_level=75.0,
        fuel_consumption_lph=16.5,
        tyre_pressure_front_psi=35.0,
        tyre_pressure_rear_psi=35.0,
        odometer_km=12000.0,
    )


@pytest.mark.asyncio
async def test_precondition_unconfigured_database_raises_error(monkeypatch):
    """Verify handler raises RuntimeError when DATABASE_URL/async_session_maker is None."""
    import app.modules.telemetry.kafka_handler as kh
    monkeypatch.setattr(kh, "default_session_maker", None)
    handler = KafkaIngestionHandler(session_maker=None)
    handler._session_maker = None

    event = make_sample_event("FF-104")
    with pytest.raises(RuntimeError) as exc_info:
        await handler.handle_batch([event])

    assert "database is unconfigured" in str(exc_info.value).lower()
    assert "production kafka ingestion does not permit falling back" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_successful_scoped_batch_ingestion(mock_telemetry_stack):
    """Verify successful persistence, explicit commit, and downstream fan-out."""
    handler = mock_telemetry_stack["handler"]
    session = mock_telemetry_stack["session"]
    telemetry_repo = mock_telemetry_stack["telemetry_repo"]
    fuel_repo = mock_telemetry_stack["fuel_repo"]
    tyre_repo = mock_telemetry_stack["tyre_repo"]

    ev1 = make_sample_event("FF-104", speed=60.0)
    ev2 = make_sample_event("FF-219", speed=45.0)

    response = await handler.handle_batch([ev1, ev2])

    # 1. Ingestion response
    assert response.status == "accepted"
    assert response.ingested_count == 2
    assert response.duplicate_count == 0
    assert len(response.event_ids) == 2

    # 2. Database transaction committed
    assert session.committed is True
    assert session.rolled_back is False

    # 3. Telemetry persisted
    assert len(telemetry_repo.events) == 2

    # 4. Downstream fan-out to Fuel Intelligence
    assert len(fuel_repo.records) == 2
    fuel_v_ids = {r.vehicle_id for r in fuel_repo.records}
    assert fuel_v_ids == {"FF-104", "FF-219"}

    # 5. Downstream fan-out to Tyre Intelligence
    assert len(tyre_repo.records) == 2
    tyre_v_ids = {r.vehicle_id for r in tyre_repo.records}
    assert tyre_v_ids == {"FF-104", "FF-219"}


@pytest.mark.asyncio
async def test_partial_batch_unregistered_vehicle_to_dlq(mock_telemetry_stack):
    """Verify partial batch: unregistered asset routes to DLQ while valid event persists."""
    handler = mock_telemetry_stack["handler"]
    session = mock_telemetry_stack["session"]
    telemetry_repo = mock_telemetry_stack["telemetry_repo"]
    dlq = mock_telemetry_stack["dlq"]

    valid_ev = make_sample_event("FF-104", speed=50.0)
    invalid_ev = make_sample_event("UNKNOWN_TRUCK_999", speed=30.0)

    response = await handler.handle_batch([valid_ev, invalid_ev])

    # Batch should be accepted partially
    assert response.status == "accepted"
    assert response.ingested_count == 1
    assert session.committed is True

    # Valid event persisted
    assert len(telemetry_repo.events) == 1
    assert telemetry_repo.events[0].vehicle_id == "FF-104"

    # Unregistered event routed to DLQ
    dlq_items = dlq.get_recent()
    assert len(dlq_items) == 1
    assert "UNKNOWN_TRUCK_999" in dlq_items[0]["error_reason"]


@pytest.mark.asyncio
async def test_database_failure_triggers_rollback_and_reraises(mock_telemetry_stack):
    """Verify database failure rolls back the session and re-raises to prevent offset commit."""
    telemetry_repo = mock_telemetry_stack["telemetry_repo"]
    fuel_repo = mock_telemetry_stack["fuel_repo"]
    tyre_repo = mock_telemetry_stack["tyre_repo"]

    failing_session = MockAsyncSession(should_fail_commit=True)

    handler = KafkaIngestionHandler(
        session_maker=lambda: failing_session,
        dlq=mock_telemetry_stack["dlq"],
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    ev = make_sample_event("FF-104")

    with pytest.raises(RuntimeError) as exc_info:
        await handler.handle_batch([ev])

    assert "Simulated PostgreSQL connection failure" in str(exc_info.value)
    assert failing_session.rolled_back is True
    assert failing_session.committed is False


@pytest.mark.asyncio
async def test_consumer_process_batch_direct_end_to_end(mock_telemetry_stack):
    """Verify ResilientKafkaConsumer direct batch processing pipeline with DLQ."""
    handler = mock_telemetry_stack["handler"]
    dlq = mock_telemetry_stack["dlq"]

    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="test-topic",
        ingest_handler=handler,
        dlq=dlq,
    )

    # 1 valid Condense simulator payload
    valid_payload = {
        "asset_id": "TRUCK_001",  # Maps to FF-104 (registered)
        "timestamp": "2026-11-28T03:00:00Z",
        "gps": {"latitude": 28.35, "longitude": 79.42},
        "speed_kmh": 58.0,
        "heading_deg": 90.0,
        "fuel_level_pct": 80.0,
        "tyre_pressure_front_psi": 35.0,
        "tyre_pressure_rear_psi": 35.0,
    }

    # 1 malformed payload (missing GPS coordinates)
    malformed_payload = {
        "asset_id": "TRUCK_001",
        "timestamp": "2026-11-28T03:01:00Z",
    }

    summary = await consumer.process_batch_direct([valid_payload, malformed_payload])

    assert summary["consumed"] == 2
    assert summary["valid"] == 1
    assert summary["failed"] == 1

    # Check DLQ recorded the malformed payload
    assert len(dlq.get_recent()) == 1

    # Check consumer metrics updated
    status = consumer.get_status()
    assert status["messages_consumed"] == 2
    assert status["messages_ingested"] == 1
    assert status["messages_failed"] == 1


@pytest.mark.asyncio
async def test_idempotent_duplicate_deduplication(mock_telemetry_stack):
    """Verify duplicate events within batch or subsequent batches are deduplicated."""
    handler = mock_telemetry_stack["handler"]
    ev = make_sample_event("FF-104", speed=50.0)

    # First ingestion
    resp1 = await handler.handle_batch([ev])
    assert resp1.ingested_count == 1
    assert resp1.duplicate_count == 0

    # Second ingestion of identical event
    resp2 = await handler.handle_batch([ev])
    assert resp2.ingested_count == 0
    assert resp2.duplicate_count == 1


@pytest.mark.asyncio
async def test_consume_loop_commits_on_success(monkeypatch):
    """Verify _consume_loop commits offsets to Kafka on ingestion success."""
    import json
    import aiokafka

    mock_kafka_consumer = MagicMock()
    mock_kafka_consumer.start = AsyncMock()
    mock_kafka_consumer.stop = AsyncMock()
    mock_kafka_consumer.commit = AsyncMock()

    payload = {
        "asset_id": "TRUCK_001",
        "timestamp": "2026-11-28T03:00:00Z",
        "gps": {"latitude": 28.35, "longitude": 79.42},
        "speed_kmh": 60.0,
        "heading_deg": 180.0,
    }
    msg = MagicMock()
    msg.value = json.dumps(payload).encode("utf-8")

    # getmany returns batch once, then we halt consumer
    call_count = 0
    consumer_instance = None

    async def mock_getmany(*args, **kwargs):
        nonlocal call_count, consumer_instance
        call_count += 1
        if call_count == 1:
            return {"tp-0": [msg]}
        if consumer_instance:
            consumer_instance._running = False
        return {}

    mock_kafka_consumer.getmany = mock_getmany
    monkeypatch.setattr(aiokafka, "AIOKafkaConsumer", lambda *a, **k: mock_kafka_consumer)

    ingest_mock = AsyncMock()
    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="test-topic",
        ingest_handler=ingest_mock,
    )
    consumer_instance = consumer
    consumer._running = True

    await consumer._consume_loop()

    # Verify ingest handler called and commit called
    assert ingest_mock.called is True
    assert mock_kafka_consumer.commit.called is True


@pytest.mark.asyncio
async def test_consume_loop_skips_commit_on_persistence_failure(monkeypatch):
    """Verify _consume_loop DOES NOT commit offsets if ingestion handler raises an exception."""
    import json
    import aiokafka

    mock_kafka_consumer = MagicMock()
    mock_kafka_consumer.start = AsyncMock()
    mock_kafka_consumer.stop = AsyncMock()
    mock_kafka_consumer.commit = AsyncMock()

    payload = {
        "asset_id": "TRUCK_001",
        "timestamp": "2026-11-28T03:00:00Z",
        "gps": {"latitude": 28.35, "longitude": 79.42},
        "speed_kmh": 60.0,
        "heading_deg": 180.0,
    }
    msg = MagicMock()
    msg.value = json.dumps(payload).encode("utf-8")

    async def mock_getmany(*args, **kwargs):
        return {"tp-0": [msg]}

    mock_kafka_consumer.getmany = mock_getmany
    monkeypatch.setattr(aiokafka, "AIOKafkaConsumer", lambda *a, **k: mock_kafka_consumer)

    failing_ingest = AsyncMock(side_effect=RuntimeError("PostgreSQL connection terminated"))

    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="test-topic",
        ingest_handler=failing_ingest,
    )
    consumer._running = True

    # Monkeypatch asyncio.sleep to break the loop on retry backoff
    async def mock_sleep(seconds):
        consumer._running = False

    monkeypatch.setattr(asyncio, "sleep", mock_sleep)

    await consumer._consume_loop()

    # Verify ingest handler was invoked
    assert failing_ingest.called is True
    # CRITICAL: commit() MUST NOT be called when persistence fails!
    assert mock_kafka_consumer.commit.called is False
    assert consumer.get_status()["last_error"] == "PostgreSQL connection terminated"

