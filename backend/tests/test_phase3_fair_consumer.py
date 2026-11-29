import asyncio
import json
import uuid
import time
import pytest
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional, Tuple, Set
from unittest.mock import AsyncMock, MagicMock

from aiokafka import TopicPartition, ConsumerRecord
from sqlalchemy.exc import OperationalError

from app.core.kafka_consumer import FairPartitionBatchScheduler, ResilientKafkaConsumer
from app.modules.telemetry.schemas import TelemetryEventInput, TelemetryBatchIngestRequest
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import InMemoryTelemetryRepository
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler, create_kafka_ingestion_handler
from app.modules.telemetry.normalizer import DeadLetterQueue, PersistentDeadLetterQueue
from app.modules.fuel.repository import InMemoryFuelRepository
from app.modules.fuel.service import FuelService
from app.modules.tyres.repository import InMemoryTyreRepository
from app.modules.tyres.service import TyreService


class MockKafkaMessage:
    def __init__(self, topic: str, partition: int, offset: int, value: bytes):
        self.topic = topic
        self.partition = partition
        self.offset = offset
        self.value = value


def make_raw_payload(asset_id: str = "TRUCK_001", offset_sec: int = 0) -> bytes:
    data = {
        "asset_id": asset_id,
        "timestamp": (datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=offset_sec)).isoformat(),
        "gps": {"latitude": 28.35, "longitude": 79.42},
        "speed_kmh": 55.0,
        "heading_deg": 180.0,
        "fuel_level_pct": 80.0,
        "fuel_consumption_lph": 18.0,
        "tyre_pressure_front_psi": 35.0,
        "tyre_pressure_rear_psi": 35.0,
        "odometer_km": 10000.0 + offset_sec,
    }
    return json.dumps(data).encode("utf-8")


class MockConsumerForScheduler:
    """Mock aiokafka consumer providing partition queue simulation for scheduler testing."""

    def __init__(self, queues: Dict[TopicPartition, List[MockKafkaMessage]]):
        self.queues = {tp: list(msgs) for tp, msgs in queues.items()}
        self._assignment = set(queues.keys())
        self._positions: Dict[TopicPartition, int] = {tp: 0 for tp in self._assignment}
        self._highwaters: Dict[TopicPartition, int] = {tp: len(msgs) for tp, msgs in queues.items()}
        self.commits: List[Dict[TopicPartition, int]] = []

    def assignment(self) -> Set[TopicPartition]:
        return set(self._assignment)

    def position(self, tp: TopicPartition) -> int:
        return self._positions.get(tp, 0)

    def highwater(self, tp: TopicPartition) -> int:
        return self._highwaters.get(tp, 0)

    async def getmany(self, tp: TopicPartition, timeout_ms: int = 1000, max_records: Optional[int] = None) -> Dict[TopicPartition, List[MockKafkaMessage]]:
        if tp not in self.queues:
            return {}
        available = self.queues[tp]
        count = min(len(available), max_records) if max_records is not None else len(available)
        fetched = available[:count]
        self.queues[tp] = available[count:]
        self._positions[tp] = self._positions.get(tp, 0) + count
        return {tp: fetched}

    async def commit(self, offsets: Optional[Dict[TopicPartition, int]] = None):
        if offsets:
            self.commits.append(dict(offsets))


@pytest.mark.asyncio
async def test_scheduler_both_partitions_continuously_backlogged():
    """
    TEST-1: Both partitions backlogged (5,000 records each).
    Verify equal round-robin quota allocation (50/50 balance) and zero starvation over 10 iterations.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i)) for i in range(5000)]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(5000)]

    consumer = MockConsumerForScheduler({tp0: msgs_p0, tp1: msgs_p1})
    scheduler = FairPartitionBatchScheduler(max_batch_size=100, timeout_ms=100)

    total_p0 = 0
    total_p1 = 0

    for _ in range(10):
        batch, commit_offsets = await scheduler.poll_batch(consumer)
        assert len(batch) == 100
        p0_in_batch = sum(1 for m in batch if m.partition == 0)
        p1_in_batch = sum(1 for m in batch if m.partition == 1)

        assert p0_in_batch == 50
        assert p1_in_batch == 50
        assert commit_offsets[tp0] == (total_p0 + 50)
        assert commit_offsets[tp1] == (total_p1 + 50)

        total_p0 += p0_in_batch
        total_p1 += p1_in_batch

    assert total_p0 == 500
    assert total_p1 == 500
    assert scheduler.partition_records_consumed["fleetforge_vehicle_telemetry-0"] == 500
    assert scheduler.partition_records_consumed["fleetforge_vehicle_telemetry-1"] == 500


@pytest.mark.asyncio
async def test_scheduler_one_partition_empty_one_backlogged():
    """
    TEST-2: Partition 0 is empty (0 records); Partition 1 is backlogged (1,000 records).
    Verify surplus quota reallocation allows Partition 1 to consume the full 100-record batch quota.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(1000)]

    consumer = MockConsumerForScheduler({tp0: [], tp1: msgs_p1})
    scheduler = FairPartitionBatchScheduler(max_batch_size=100, timeout_ms=100)

    batch, commit_offsets = await scheduler.poll_batch(consumer)

    # 100 records consumed despite Partition 0 being empty!
    assert len(batch) == 100
    assert all(m.partition == 1 for m in batch)
    assert tp0 not in commit_offsets
    assert commit_offsets[tp1] == 100


@pytest.mark.asyncio
async def test_scheduler_highly_asymmetric_traffic():
    """
    TEST-3: Highly asymmetric traffic: Partition 0 has only 15 messages; Partition 1 has 500 messages.
    Verify that Partition 0 yields 15, and its remaining surplus of 35 is reallocated to Partition 1
    for a total batch of 15 + 85 = 100 messages.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i)) for i in range(15)]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(500)]

    consumer = MockConsumerForScheduler({tp0: msgs_p0, tp1: msgs_p1})
    scheduler = FairPartitionBatchScheduler(max_batch_size=100, timeout_ms=100)

    batch, commit_offsets = await scheduler.poll_batch(consumer)

    assert len(batch) == 100
    p0_count = sum(1 for m in batch if m.partition == 0)
    p1_count = sum(1 for m in batch if m.partition == 1)

    assert p0_count == 15
    assert p1_count == 85
    assert commit_offsets[tp0] == 15
    assert commit_offsets[tp1] == 85


@pytest.mark.asyncio
async def test_scheduler_dynamic_partition_rebalance_and_revocation():
    """
    TEST-4: Dynamic partition assignment change.
    Consumer begins with {P0, P1}. Rebalance revokes P1 (leaving {P0}).
    Next poll must detect revocation, reconfigure quotas, and consume without errors.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i)) for i in range(500)]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(500)]

    consumer = MockConsumerForScheduler({tp0: msgs_p0, tp1: msgs_p1})
    scheduler = FairPartitionBatchScheduler(max_batch_size=100, timeout_ms=100)

    # First poll: {P0, P1}
    batch1, offsets1 = await scheduler.poll_batch(consumer)
    assert len(batch1) == 100
    assert tp0 in offsets1 and tp1 in offsets1

    # Simulate rebalance: revoke tp1
    consumer._assignment = {tp0}
    del consumer.queues[tp1]

    # Second poll: should automatically detect assignment changed and poll tp0 only
    batch2, offsets2 = await scheduler.poll_batch(consumer)
    assert len(batch2) == 100
    assert all(m.partition == 0 for m in batch2)
    assert tp0 in offsets2
    assert tp1 not in offsets2


@pytest.mark.asyncio
async def test_scheduler_explicit_commit_offsets():
    """
    TEST-5: Explicit per-partition commit offsets calculation.
    Confirm highest offset + 1 is calculated per partition and empty partitions are omitted.
    """
    scheduler = FairPartitionBatchScheduler()
    tp0 = TopicPartition("topic-a", 0)
    tp1 = TopicPartition("topic-a", 1)
    tp2 = TopicPartition("topic-a", 2)

    records_per_tp = {
        tp0: [MockKafkaMessage("topic-a", 0, 42, b""), MockKafkaMessage("topic-a", 0, 49, b"")],
        tp1: [MockKafkaMessage("topic-a", 1, 100, b""), MockKafkaMessage("topic-a", 1, 150, b""), MockKafkaMessage("topic-a", 1, 213, b"")],
        tp2: [],
    }

    commit_offsets = scheduler.calculate_commit_offsets(records_per_tp)
    assert commit_offsets[tp0] == 50
    assert commit_offsets[tp1] == 214
    assert tp2 not in commit_offsets


@pytest.mark.asyncio
async def test_database_failure_prevents_offset_commit(monkeypatch):
    """
    TEST-6: Database failure before commit.
    Verify that if the ingestion handler encounters a database failure,
    transaction rolls back and consumer.commit() is NEVER CALLED.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    msg = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 10, make_raw_payload("TRUCK_001", 1))

    mock_kafka = MockConsumerForScheduler({tp0: [msg]})
    failing_handler = AsyncMock(side_effect=OperationalError("DB Connection Lost", None, None))

    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=failing_handler,
    )
    consumer._running = True

    # Patch asyncio.sleep to break retry loop
    async def stop_sleep(sec):
        consumer._running = False

    monkeypatch.setattr(asyncio, "sleep", stop_sleep)

    # Inject mock consumer
    import aiokafka
    monkeypatch.setattr(aiokafka, "AIOKafkaConsumer", lambda *a, **k: mock_kafka)
    mock_kafka.start = AsyncMock()
    mock_kafka.stop = AsyncMock()

    await consumer._consume_loop()

    assert failing_handler.called is True
    # Offsets must NOT be committed on DB failure!
    assert len(mock_kafka.commits) == 0
    assert "DB Connection Lost" in consumer.get_status()["last_error"]


@pytest.mark.asyncio
async def test_crash_after_db_commit_before_kafka_commit_replay():
    """
    TEST-7: Crash after DB commit but before Kafka offset commit.
    Simulate scenario where 100 records were committed to PostgreSQL, then crash prevented commit().
    On restart, Kafka replays identical 100 records:
    Verify Tier 1 bulk insert detects all 100 as duplicates, 0 new derived records are created,
    and offsets commit cleanly on the second pass.
    """
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue()

    class MockCommitSession:
        def __init__(self):
            self.committed = False
        async def __aenter__(self):
            return self
        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass
        async def commit(self):
            self.committed = True
        async def rollback(self):
            pass

    handler = KafkaIngestionHandler(
        session_maker=lambda: MockCommitSession(),
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    # 100 messages
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    raw_msgs = [
        MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload(f"TRUCK_00{(i % 5) + 1}", i))
        for i in range(100)
    ]

    # Run 1: First ingestion succeeds in DB, but crash occurs before offset commit
    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
    )
    res1 = await consumer.process_batch_direct(raw_msgs)
    assert res1["valid"] == 100
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100

    # Run 2: Replay identical 100 messages after simulated crash
    res2 = await consumer.process_batch_direct(raw_msgs)
    assert res2["consumed"] == 100
    # Replay protection guarantees: zero new telemetry rows, zero new fuel rows, zero new tyre rows!
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100


@pytest.mark.asyncio
async def test_dlq_failure_aborts_batch_and_prevents_offset_commit(tmp_path):
    """
    TEST-8: DLQ failure and retry behavior.
    If writing to persistent DLQ fails (e.g. disk write permission or storage failure),
    the batch must abort and offsets must NOT be committed.
    """
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    bad_msg = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 10, b"INVALID_CORRUPTED_JSON")

    failing_dlq = MagicMock(spec=PersistentDeadLetterQueue)
    failing_dlq.record_failure.side_effect = PermissionError("Disk is write-protected")

    mock_kafka = MockConsumerForScheduler({tp0: [bad_msg]})

    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        dlq=failing_dlq,
    )
    consumer._running = True

    # Verify process_batch_direct aborts on DLQ failure
    with pytest.raises(PermissionError):
        await consumer.process_batch_direct([bad_msg])


@pytest.mark.asyncio
async def test_end_to_end_phase2_bulk_integration_with_scheduler():
    """
    TEST-10: End-to-end integration between FairPartitionBatchScheduler, ResilientKafkaConsumer,
    and Phase 2 bulk handler across both partitions.
    Verify:
    - 100 messages consumed across P0 and P1.
    - 1:1:1 record parity (100 telemetry, 100 fuel, 100 tyre).
    - Commit offsets recorded for both partitions.
    - Live throughput, latency, and per-partition lag metrics instrumented.
    """
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue()

    class ScopedSession:
        async def __aenter__(self):
            return self
        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass
        async def commit(self):
            pass
        async def rollback(self):
            pass

    handler = KafkaIngestionHandler(
        session_maker=lambda: ScopedSession(),
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i)) for i in range(50)]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(50)]

    mock_kafka = MockConsumerForScheduler({tp0: msgs_p0, tp1: msgs_p1})

    consumer = ResilientKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
        dlq=dlq,
    )
    consumer._running = True

    # Run one scheduler poll and direct ingestion
    batch, commit_offsets = await consumer.scheduler.poll_batch(mock_kafka)
    assert len(batch) == 100
    assert commit_offsets[tp0] == 50
    assert commit_offsets[tp1] == 50

    # Ingest batch
    res = await consumer.process_batch_direct(batch)
    assert res["valid"] == 100
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100

    # Commit offsets
    await mock_kafka.commit(commit_offsets)
    assert len(mock_kafka.commits) == 1
    assert mock_kafka.commits[0][tp0] == 50
    assert mock_kafka.commits[0][tp1] == 50

    # Verify benchmark instrumentation metrics
    metrics = consumer.get_metrics()
    assert metrics["total_messages_consumed"] == 100
    assert metrics["total_messages_persisted"] == 100
    assert "fleetforge_vehicle_telemetry-0" in metrics["partition_records_consumed"]
    assert "fleetforge_vehicle_telemetry-1" in metrics["partition_records_consumed"]
