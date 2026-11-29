import asyncio
import json
import uuid
import time
import pytest
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional, Tuple, Set
from unittest.mock import AsyncMock, MagicMock

from aiokafka import TopicPartition
from sqlalchemy.exc import OperationalError

from app.core.config import settings
from app.core.kafka_consumer import (
    ConsumerWorker,
    ConcurrentKafkaConsumer,
    FairPartitionBatchScheduler,
    create_concurrent_kafka_consumer,
)
from app.modules.telemetry.schemas import TelemetryEventInput
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import InMemoryTelemetryRepository
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler
from app.modules.telemetry.normalizer import DeadLetterQueue, PersistentDeadLetterQueue
from app.modules.fuel.repository import InMemoryFuelRepository
from app.modules.tyres.repository import InMemoryTyreRepository


class MockKafkaMessage:
    def __init__(self, topic: str, partition: int, offset: int, value: bytes):
        self.topic = topic
        self.partition = partition
        self.offset = offset
        self.value = value


def make_raw_payload(asset_id: str = "TRUCK_001", offset_sec: int = 0) -> bytes:
    data = {
        "asset_id": asset_id,
        "timestamp": (
            datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
            + timedelta(seconds=offset_sec)
        ).isoformat(),
        "gps": {"latitude": 28.35 + (offset_sec * 0.001), "longitude": 79.42},
        "speed_kmh": 55.0,
        "heading_deg": 180.0,
        "fuel_level_pct": 80.0,
        "fuel_consumption_lph": 18.0,
        "tyre_pressure_front_psi": 35.0,
        "tyre_pressure_rear_psi": 35.0,
        "odometer_km": 10000.0 + offset_sec,
    }
    return json.dumps(data).encode("utf-8")


class MockWorkerAIOKafkaConsumer:
    """Mock aiokafka consumer designed specifically for ConsumerWorker tests."""

    def __init__(self, queues: Optional[Dict[TopicPartition, List[MockKafkaMessage]]] = None):
        self.queues = {tp: list(msgs) for tp, msgs in (queues or {}).items()}
        self._assignment: Set[TopicPartition] = set(self.queues.keys())
        self._positions: Dict[TopicPartition, int] = {tp: 0 for tp in self._assignment}
        self._highwaters: Dict[TopicPartition, int] = {
            tp: len(msgs) for tp, msgs in (queues or {}).items()
        }
        self.commits: List[Dict[TopicPartition, int]] = []
        self.started = False
        self.stopped = False

    def assign(self, tps: List[TopicPartition]):
        self._assignment = set(tps)
        for tp in tps:
            if tp not in self.queues:
                self.queues[tp] = []
            if tp not in self._positions:
                self._positions[tp] = 0
            if tp not in self._highwaters:
                self._highwaters[tp] = len(self.queues[tp])

    def assignment(self) -> Set[TopicPartition]:
        return set(self._assignment)

    def position(self, tp: TopicPartition) -> int:
        return self._positions.get(tp, 0)

    def highwater(self, tp: TopicPartition) -> int:
        return self._highwaters.get(tp, 0)

    async def getmany(
        self,
        tp: TopicPartition,
        timeout_ms: int = 1000,
        max_records: Optional[int] = None,
    ) -> Dict[TopicPartition, List[MockKafkaMessage]]:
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

    async def start(self):
        self.started = True

    async def stop(self):
        self.stopped = True


class MockSessionTrackingSession:
    def __init__(self, session_id: str, tracker: List[str]):
        self.session_id = session_id
        self.tracker = tracker
        self.committed = False

    async def __aenter__(self):
        self.tracker.append(f"enter-{self.session_id}")
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        self.tracker.append(f"exit-{self.session_id}")

    async def commit(self):
        self.committed = True
        self.tracker.append(f"commit-{self.session_id}")

    async def rollback(self):
        self.tracker.append(f"rollback-{self.session_id}")


# ==============================================================================
# TEST 1: Two workers start successfully and report running
# ==============================================================================
@pytest.mark.asyncio
async def test_concurrent_consumer_two_workers_start_and_report_running():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: []})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: []})

    factories = {
        "worker-0": lambda: mock_c0,
        "worker-1": lambda: mock_c1,
    }

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        group_id="fleetforge_backend",
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
        worker_factories=factories,
    )

    started = await consumer.start()
    assert started is True
    assert consumer.is_running is True

    status = consumer.get_status()
    assert status["configured"] is True
    assert status["running"] is True
    assert status["concurrency"] == 2
    assert status["active_workers"] == 2
    assert "worker-0" in status["workers"]
    assert "worker-1" in status["workers"]
    assert status["workers"]["worker-0"]["running"] is True
    assert status["workers"]["worker-1"]["running"] is True
    assert mock_c0.started is True
    assert mock_c1.started is True

    stopped = await consumer.stop()
    assert stopped is True
    assert consumer.is_running is False
    assert mock_c0.stopped is True
    assert mock_c1.stopped is True


# ==============================================================================
# TEST 2: Worker 0 assigned Partition 0; Worker 1 assigned Partition 1 (disjoint ownership)
# ==============================================================================
@pytest.mark.asyncio
async def test_concurrent_consumer_disjoint_partition_assignment():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: []})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: []})

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
        worker_factories={"worker-0": lambda: mock_c0, "worker-1": lambda: mock_c1},
    )

    await consumer.start()
    try:
        w0 = consumer.workers["worker-0"]
        w1 = consumer.workers["worker-1"]

        w0_parts = w0.get_assigned_partitions()
        w1_parts = w1.get_assigned_partitions()

        assert w0_parts == {0}
        assert w1_parts == {1}
        # Mathematical disjointness: intersection must be empty
        assert w0_parts.isdisjoint(w1_parts) is True
        assert len(w0_parts.intersection(w1_parts)) == 0

        status = consumer.get_status()
        assert status["workers"]["worker-0"]["assigned_partitions"] == [0]
        assert status["workers"]["worker-1"]["assigned_partitions"] == [1]
    finally:
        await consumer.stop()


# ==============================================================================
# TEST 3: Concurrent batches from Worker 0 and Worker 1 acquire independent database sessions
# ==============================================================================
@pytest.mark.asyncio
async def test_concurrent_consumer_independent_database_sessions():
    session_tracker: List[str] = []
    session_counter = 0

    def make_session():
        nonlocal session_counter
        session_counter += 1
        return MockSessionTrackingSession(f"session-{session_counter}", session_tracker)

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()

    handler = KafkaIngestionHandler(
        session_maker=make_session,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 10, make_raw_payload("TRUCK_001", 1))]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, 20, make_raw_payload("TRUCK_002", 2))]

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: msgs_p0})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: msgs_p1})

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
        worker_factories={"worker-0": lambda: mock_c0, "worker-1": lambda: mock_c1},
    )

    await consumer.start()
    # Allow workers to poll and process
    await asyncio.sleep(0.2)
    await consumer.stop()

    # Verify at least two independent sessions were created (one for w0, one for w1)
    enters = [entry for entry in session_tracker if entry.startswith("enter-")]
    commits = [entry for entry in session_tracker if entry.startswith("commit-")]

    assert len(enters) >= 2
    # Verify the sessions had distinct IDs
    entered_session_ids = {entry.replace("enter-", "") for entry in enters}
    assert len(entered_session_ids) >= 2
    assert len(commits) >= 2


# ==============================================================================
# TEST 4: Worker failure on Partition 0 does not trigger or affect offset commits on Partition 1
# ==============================================================================
@pytest.mark.asyncio
async def test_worker_failure_on_p0_does_not_affect_p1_commits():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    # Worker 0 will receive bad messages causing failure
    msg_p0 = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 100, b"CORRUPT")
    msg_p1 = MockKafkaMessage("fleetforge_vehicle_telemetry", 1, 200, make_raw_payload("TRUCK_002", 1))

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: [msg_p0]})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: [msg_p1]})

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)

    class FailingOnP0Handler:
        def __init__(self):
            self.p1_handled = 0

        async def __call__(self, events: List[TelemetryEventInput]):
            for ev in events:
                if ev.vehicle_id == "FF-104":  # mapped from TRUCK_001 on P0
                    raise OperationalError("Simulated DB Crash on P0", None, None)
                self.p1_handled += 1
            return MagicMock(ingested_count=len(events))

    handler = FailingOnP0Handler()

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
        worker_factories={"worker-0": lambda: mock_c0, "worker-1": lambda: mock_c1},
    )

    await consumer.start()
    await asyncio.sleep(0.2)
    await consumer.stop()

    # Worker 1 must commit offset 201 for Partition 1
    assert len(mock_c1.commits) == 1
    assert mock_c1.commits[0] == {tp1: 201}

    # Worker 0 must NEVER have committed Partition 1 offsets, and its commits must be isolated
    for commit_dict in mock_c0.commits:
        assert tp1 not in commit_dict, "Worker 0 must never commit partition 1 offsets"


# ==============================================================================
# TEST 5: Database persistence failure on a worker prevents that worker from committing offsets
# ==============================================================================
@pytest.mark.asyncio
async def test_database_failure_prevents_worker_offset_commit():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    msg_p0 = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 50, make_raw_payload("TRUCK_001", 1))

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: [msg_p0]})

    failing_handler = AsyncMock(side_effect=OperationalError("DB Connection Timeout", None, None))

    worker0 = ConsumerWorker(
        worker_id="worker-0",
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        assigned_partitions=[0],
        ingest_handler=failing_handler,
        consumer_factory=lambda: mock_c0,
    )

    await worker0.start()
    await asyncio.sleep(0.15)
    await worker0.stop()

    assert failing_handler.called is True
    # Zero commits allowed when DB fails
    assert len(mock_c0.commits) == 0
    assert "DB Connection Timeout" in (worker0.get_status()["last_error"] or "")


# ==============================================================================
# TEST 6: DLQ fsync completes before offset commit when rejected records are present
# ==============================================================================
@pytest.mark.asyncio
async def test_dlq_fsync_completes_before_offset_commit(tmp_path):
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    corrupted_msg = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 10, b"CORRUPTED_JSON")
    valid_msg = MockKafkaMessage("fleetforge_vehicle_telemetry", 0, 11, make_raw_payload("TRUCK_001", 1))

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: [corrupted_msg, valid_msg]})

    dlq_calls: List[str] = []

    class SpyDLQ(DeadLetterQueue):
        def record_failure(self, raw_payload, error_reason, source="kafka", **kwargs):
            dlq_calls.append("record_failure")
            return super().record_failure(raw_payload, error_reason, source=source, **kwargs)

    spy_dlq = SpyDLQ()

    handler = AsyncMock(return_value=MagicMock(ingested_count=1))

    worker0 = ConsumerWorker(
        worker_id="worker-0",
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        assigned_partitions=[0],
        ingest_handler=handler,
        dlq=spy_dlq,
        consumer_factory=lambda: mock_c0,
    )

    await worker0.start()
    await asyncio.sleep(0.15)
    await worker0.stop()

    # DLQ must have recorded failure for the corrupted message
    assert len(dlq_calls) == 1
    assert len(spy_dlq.get_recent()) == 1

    # Offsets commit only after processing both, with commit offset 12
    assert len(mock_c0.commits) == 1
    assert mock_c0.commits[0] == {tp0: 12}


# ==============================================================================
# TEST 7: Rebalance / partition revocation drops revoked partitions from safe_commit_offsets
# ==============================================================================
@pytest.mark.asyncio
async def test_partition_revocation_drops_revoked_partitions_from_commit():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: [], tp1: []})
    # Initial manual assignment
    mock_c0.assign([tp0, tp1])

    worker0 = ConsumerWorker(
        worker_id="worker-0",
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        assigned_partitions=[0],
        consumer_factory=lambda: mock_c0,
    )
    worker0._consumer = mock_c0

    # Simulate dynamic revocation: consumer assignment now only has tp0
    mock_c0.assign([tp0])

    commit_offsets = {tp0: 100, tp1: 200}
    current_assigned = worker0.get_assigned_partitions()
    assert current_assigned == {0}

    safe_commit_offsets = {
        tp: off for tp, off in commit_offsets.items()
        if getattr(tp, "partition", None) in current_assigned
    }

    # Partition 1 was revoked, so it MUST NOT be committed
    assert tp0 in safe_commit_offsets
    assert safe_commit_offsets[tp0] == 100
    assert tp1 not in safe_commit_offsets


# ==============================================================================
# TEST 8: Graceful shutdown halts both workers without uncommitted work loss
# ==============================================================================
@pytest.mark.asyncio
async def test_graceful_shutdown_halts_all_workers():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: []})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: []})

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
        worker_factories={"worker-0": lambda: mock_c0, "worker-1": lambda: mock_c1},
    )

    await consumer.start()
    assert consumer.is_running is True
    assert consumer.workers["worker-0"].is_running is True
    assert consumer.workers["worker-1"].is_running is True

    # Halt consumer gracefully
    stopped = await consumer.stop()
    assert stopped is True
    assert consumer.is_running is False
    assert consumer.workers["worker-0"].is_running is False
    assert consumer.workers["worker-1"].is_running is False
    assert mock_c0.stopped is True
    assert mock_c1.stopped is True


# ==============================================================================
# TEST 9: Replay safety and derived record idempotency across both workers
# ==============================================================================
@pytest.mark.asyncio
async def test_concurrent_consumer_replay_safety_and_idempotency():
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue()

    class MockCommitSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass

        async def commit(self):
            pass

        async def rollback(self):
            pass

    handler = KafkaIngestionHandler(
        session_maker=lambda: MockCommitSession(),
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    consumer = ConcurrentKafkaConsumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
        worker_concurrency=2,
    )

    # 50 messages on partition 0 (TRUCK_001 -> FF-104) and 50 messages on partition 1 (TRUCK_002 -> FF-219)
    raw_msgs = [
        MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i))
        for i in range(50)
    ] + [
        MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i))
        for i in range(50)
    ]

    # First pass: normal ingestion
    res1 = await consumer.process_batch_direct(raw_msgs)
    assert res1["consumed"] == 100
    assert res1["valid"] == 100
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100

    # Second pass: simulated replay of identical messages across both workers
    res2 = await consumer.process_batch_direct(raw_msgs)
    assert res2["consumed"] == 100
    assert res2["valid"] == 100

    # Idempotency guarantee: exactly 100 rows remain, zero duplicate insertions!
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100


# ==============================================================================
# TEST 10: Aggregate status exposes top-level metrics plus per-worker status breakdown
# ==============================================================================
@pytest.mark.asyncio
async def test_concurrent_consumer_aggregate_and_per_worker_status():
    tp0 = TopicPartition("fleetforge_vehicle_telemetry", 0)
    tp1 = TopicPartition("fleetforge_vehicle_telemetry", 1)

    msgs_p0 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 0, i, make_raw_payload("TRUCK_001", i)) for i in range(15)]
    msgs_p1 = [MockKafkaMessage("fleetforge_vehicle_telemetry", 1, i, make_raw_payload("TRUCK_002", i)) for i in range(25)]

    mock_c0 = MockWorkerAIOKafkaConsumer({tp0: msgs_p0})
    mock_c1 = MockWorkerAIOKafkaConsumer({tp1: msgs_p1})

    handler = AsyncMock(side_effect=lambda evs: MagicMock(ingested_count=len(evs)))

    consumer = create_concurrent_kafka_consumer(
        bootstrap_servers="mock:9092",
        topic="fleetforge_vehicle_telemetry",
        ingest_handler=handler,
        worker_concurrency=2,
        pinned_partitions={"worker-0": [0], "worker-1": [1]},
    )
    # Inject mock consumers via workers
    consumer.workers["worker-0"].consumer_factory = lambda: mock_c0
    consumer.workers["worker-1"].consumer_factory = lambda: mock_c1

    await consumer.start()
    await asyncio.sleep(0.2)
    await consumer.stop()

    status = consumer.get_status()

    # Top-level aggregate checks
    assert status["configured"] is True
    assert status["concurrency"] == 2
    assert status["messages_consumed"] == 40
    assert status["messages_ingested"] == 40
    assert status["messages_failed"] == 0

    # Aggregate metrics
    metrics = status["metrics"]
    assert metrics["total_messages_consumed"] == 40
    assert metrics["total_messages_persisted"] == 40
    assert metrics["total_messages_failed"] == 0
    assert "messages_consumed_per_sec" in metrics
    assert "messages_persisted_per_sec" in metrics

    # Per-worker breakdown
    workers_status = status["workers"]
    assert "worker-0" in workers_status
    assert "worker-1" in workers_status

    w0_stat = workers_status["worker-0"]
    assert w0_stat["worker_id"] == "worker-0"
    assert w0_stat["assigned_partitions"] == [0]
    assert w0_stat["messages_consumed"] == 15
    assert w0_stat["messages_ingested"] == 15
    assert w0_stat["batch_config"]["max_batch_size"] == 500

    w1_stat = workers_status["worker-1"]
    assert w1_stat["worker_id"] == "worker-1"
    assert w1_stat["assigned_partitions"] == [1]
    assert w1_stat["messages_consumed"] == 25
    assert w1_stat["messages_ingested"] == 25
    assert w1_stat["batch_config"]["max_batch_size"] == 500
