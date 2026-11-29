import asyncio
import os
import uuid
import pytest
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from unittest.mock import AsyncMock, MagicMock

from sqlalchemy.exc import (
    IntegrityError,
    DataError,
    OperationalError,
    InterfaceError,
)

from app.modules.telemetry.schemas import TelemetryBatchIngestRequest, TelemetryEventInput
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import (
    InMemoryTelemetryRepository,
    SQLAlchemyTelemetryRepository,
)
from app.modules.telemetry.service import TelemetryService
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler
from app.modules.telemetry.normalizer import DeadLetterQueue, PersistentDeadLetterQueue
from app.modules.fuel.models import FuelRecord, FuelTheftAlert, RefuellingEvent
from app.modules.fuel.repository import InMemoryFuelRepository, SQLAlchemyFuelRepository
from app.modules.fuel.service import FuelService
from app.modules.tyres.models import TyreRecord, TyreAlert, TyreWearEstimate
from app.modules.tyres.repository import InMemoryTyreRepository, SQLAlchemyTyreRepository
from app.modules.tyres.service import TyreService
from app.modules.fleet.models import Vehicle


class MockSessionWithQueryCounter:
    """Mock AsyncSession that tracks and asserts database query / statement round-trips."""

    def __init__(self, fail_with_infra_error: bool = False, fail_with_row_error: bool = False):
        self.queries: List[str] = []
        self.committed = False
        self.rolled_back = False
        self.fail_with_infra_error = fail_with_infra_error
        self.fail_with_row_error = fail_with_row_error

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        pass

    async def execute(self, stmt, *args, **kwargs):
        stmt_str = str(stmt)
        self.queries.append(stmt_str)

        if self.fail_with_infra_error:
            raise OperationalError("Connection terminated unexpectedly", params=None, orig=Exception("DB disconnect"))
        if self.fail_with_row_error and "INSERT INTO telemetry_events" in stmt_str:
            raise IntegrityError("duplicate key value violates unique constraint", params=None, orig=Exception("uq_violation"))

        # Return mock result
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        mock_result.scalar_one_or_none.return_value = None
        return mock_result

    def add(self, entity):
        pass

    def add_all(self, entities):
        self.queries.append(f"BULK_ADD({len(entities)})")

    async def flush(self):
        self.queries.append("FLUSH")

    async def merge(self, entity):
        self.queries.append("MERGE")
        return entity

    async def commit(self):
        self.committed = True

    async def rollback(self):
        self.rolled_back = True

    def begin_nested(self):
        class NestedContext:
            async def __aenter__(self):
                return self
            async def __aexit__(self, exc_type, exc_val, exc_tb):
                pass
        return NestedContext()


def make_event(
    vehicle_id: str,
    timestamp: datetime,
    speed: float = 60.0,
    fuel_level: float = 85.0,
    front_psi: float = 35.0,
    rear_psi: float = 35.0,
    odometer_km: float = 10000.0,
    event_id: Optional[uuid.UUID] = None,
) -> TelemetryEventInput:
    return TelemetryEventInput(
        event_id=event_id or uuid.uuid4(),
        vehicle_id=vehicle_id,
        timestamp=timestamp,
        latitude=28.35,
        longitude=79.42,
        speed=speed,
        heading=90.0,
        fuel_level=fuel_level,
        fuel_consumption_lph=18.0,
        tyre_pressure_front_psi=front_psi,
        tyre_pressure_rear_psi=rear_psi,
        odometer_km=odometer_km,
    )


@pytest.fixture
def memory_stack():
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue(max_size=500)

    fuel_service = FuelService(repository=fuel_repo)
    tyre_service = TyreService(repository=tyre_repo)
    telemetry_service = TelemetryService(
        repository=telemetry_repo,
        fuel_service=fuel_service,
        tyre_service=tyre_service,
    )

    class FakeSession:
        async def __aenter__(self):
            return self
        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass
        async def commit(self):
            pass
        async def rollback(self):
            pass

    handler = KafkaIngestionHandler(
        session_maker=lambda: FakeSession(),
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    return {
        "telemetry_repo": telemetry_repo,
        "fuel_repo": fuel_repo,
        "tyre_repo": tyre_repo,
        "dlq": dlq,
        "fuel_service": fuel_service,
        "tyre_service": tyre_service,
        "telemetry_service": telemetry_service,
        "handler": handler,
    }


@pytest.mark.asyncio
async def test_bulk_insertion_and_1_to_1_parity(memory_stack):
    """
    Test 1: Persist a 100-event batch across 5 trucks.
    Verify exact 1:1:1 parity (100 telemetry events, 100 fuel records, 100 tyre records).
    """
    handler = memory_stack["handler"]
    telemetry_repo = memory_stack["telemetry_repo"]
    fuel_repo = memory_stack["fuel_repo"]
    tyre_repo = memory_stack["tyre_repo"]

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)

    events: List[TelemetryEventInput] = []
    for i in range(100):
        v = vehicles[i % 5]
        t = base_time + timedelta(seconds=i * 3)
        events.append(make_event(vehicle_id=v, timestamp=t, fuel_level=80.0, front_psi=35.0, rear_psi=35.0))

    response = await handler.handle_batch_optimized(events)

    assert response.status == "accepted"
    assert response.ingested_count == 100
    assert response.duplicate_count == 0
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100


@pytest.mark.asyncio
async def test_kafka_replay_duplicate_suppression(memory_stack):
    """
    Test 2: Replay the identical 100 events.
    Verify that 0 new telemetry records, 0 new fuel records, and 0 new tyre records
    are generated on Kafka replay (zero ghost duplicate derived records).
    """
    handler = memory_stack["handler"]
    telemetry_repo = memory_stack["telemetry_repo"]
    fuel_repo = memory_stack["fuel_repo"]
    tyre_repo = memory_stack["tyre_repo"]

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)

    events = [
        make_event(vehicle_id=vehicles[i % 5], timestamp=base_time + timedelta(seconds=i * 3))
        for i in range(100)
    ]

    # First pass: normal ingestion
    res1 = await handler.handle_batch_optimized(events)
    assert res1.ingested_count == 100
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100

    # Second pass: Kafka replay of identical events
    res2 = await handler.handle_batch_optimized(events)
    assert res2.ingested_count == 0
    assert res2.duplicate_count == 100

    # Ensure zero new derived records were created on replay
    assert len(telemetry_repo.events) == 100
    assert len(fuel_repo.records) == 100
    assert len(tyre_repo.records) == 100


@pytest.mark.asyncio
async def test_chronological_in_memory_state_chaining(memory_stack):
    """
    Test 3: Events arriving out of order within a batch are chronologically sorted
    per vehicle and chain in-memory state accurately.
    """
    handler = memory_stack["handler"]
    fuel_repo = memory_stack["fuel_repo"]

    t0 = datetime(2026, 11, 28, 14, 0, 0, tzinfo=timezone.utc)
    t1 = t0 + timedelta(seconds=30)
    t2 = t0 + timedelta(seconds=60)
    t3 = t0 + timedelta(seconds=90)

    # Shuffled input order: t2, t0, t3, t1
    events = [
        make_event("FF-104", timestamp=t2, fuel_level=80.0, speed=0.0),
        make_event("FF-104", timestamp=t0, fuel_level=82.0, speed=0.0),
        make_event("FF-104", timestamp=t3, fuel_level=79.0, speed=0.0),
        make_event("FF-104", timestamp=t1, fuel_level=81.0, speed=0.0),
    ]

    res = await handler.handle_batch_optimized(events)
    assert res.ingested_count == 4

    records = [r for r in fuel_repo.records if r.vehicle_id == "FF-104"]
    # Check that in-memory evaluations kept fuel records without false anomalies
    assert len(records) == 4
    thefts = await fuel_repo.list_active_theft_alerts()
    assert len(thefts) == 0


@pytest.mark.asyncio
async def test_cross_batch_boundary_transitions(memory_stack):
    """
    Test 4: State from Batch 1 serves as baseline for Batch 2, correctly
    detecting an anomaly that spans the batch boundary.
    """
    handler = memory_stack["handler"]
    fuel_repo = memory_stack["fuel_repo"]

    t0 = datetime(2026, 11, 28, 15, 0, 0, tzinfo=timezone.utc)
    t1 = t0 + timedelta(seconds=60)

    # Batch 1: Vehicle FF-104 at 85% fuel stopped
    batch1 = [make_event("FF-104", timestamp=t0, fuel_level=85.0, speed=0.0)]
    await handler.handle_batch_optimized(batch1)

    # Batch 2: Vehicle FF-104 at 72% fuel (-13% drop in 60s while stopped -> Theft!)
    batch2 = [make_event("FF-104", timestamp=t1, fuel_level=72.0, speed=0.0)]
    await handler.handle_batch_optimized(batch2)

    thefts = await fuel_repo.list_active_theft_alerts()
    assert len(thefts) == 1
    assert thefts[0].vehicle_id == "FF-104"
    assert thefts[0].drop_percentage == 13.0


@pytest.mark.asyncio
async def test_class_a_historical_event_isolation(memory_stack):
    """
    Test 5: Late-arriving historical event (t <= baseline.timestamp) is persisted
    without triggering anomaly alerts or regressing vehicle operational state.
    """
    handler = memory_stack["handler"]
    telemetry_repo = memory_stack["telemetry_repo"]
    fuel_repo = memory_stack["fuel_repo"]

    t_modern = datetime(2026, 11, 28, 16, 0, 0, tzinfo=timezone.utc)
    t_past = datetime(2026, 11, 28, 15, 30, 0, tzinfo=timezone.utc)

    # Ingest modern event first
    ev_modern = make_event("FF-104", timestamp=t_modern, speed=70.0, fuel_level=90.0)
    await handler.handle_batch_optimized([ev_modern])

    veh = await telemetry_repo.get_vehicle("FF-104")
    assert veh.last_telemetry_timestamp == t_modern
    assert veh.current_speed == 70.0

    # Ingest delayed historical event with drastically lower fuel (10%) and lower speed
    ev_past = make_event("FF-104", timestamp=t_past, speed=20.0, fuel_level=10.0)
    await handler.handle_batch_optimized([ev_past])

    # Check vehicle state did not regress
    veh = await telemetry_repo.get_vehicle("FF-104")
    assert veh.last_telemetry_timestamp == t_modern
    assert veh.current_speed == 70.0

    # Check that no false theft alert was triggered against modern record
    thefts = await fuel_repo.list_active_theft_alerts()
    assert len(thefts) == 0


@pytest.mark.asyncio
async def test_bulk_domain_anomalies_theft_puncture_imbalance(memory_stack):
    """
    Test 6: In a multi-truck bulk batch:
    - FF-104 has a sudden fuel theft
    - FF-219 has a rapid puncture
    - FF-302 has axle pressure imbalance while traveling
    - FF-415 has a valid refuelling event
    - FF-508 is completely normal
    """
    handler = memory_stack["handler"]
    fuel_repo = memory_stack["fuel_repo"]
    tyre_repo = memory_stack["tyre_repo"]

    t0 = datetime(2026, 11, 28, 17, 0, 0, tzinfo=timezone.utc)
    t1 = t0 + timedelta(seconds=45)

    initial_events = [
        make_event("FF-104", timestamp=t0, fuel_level=85.0, speed=0.0),
        make_event("FF-219", timestamp=t0, front_psi=35.0, rear_psi=35.0, speed=50.0),
        make_event("FF-302", timestamp=t0, front_psi=35.0, rear_psi=35.0, speed=55.0),
        make_event("FF-415", timestamp=t0, fuel_level=20.0, speed=0.0),
        make_event("FF-508", timestamp=t0, fuel_level=80.0, front_psi=35.0, rear_psi=35.0, speed=60.0),
    ]
    await handler.handle_batch_optimized(initial_events)

    subsequent_events = [
        # FF-104: fuel drops to 74% (-11% in 45s stopped -> THEFT)
        make_event("FF-104", timestamp=t1, fuel_level=74.0, speed=0.0),
        # FF-219: front tyre pressure drops from 35 to 31 (-4 PSI in 45s -> RAPID PUNCTURE)
        make_event("FF-219", timestamp=t1, front_psi=31.0, rear_psi=35.0, speed=50.0),
        # FF-302: front 41, rear 35 (imbalance = 6 PSI >= 6 PSI at speed 55 > 30 -> IMBALANCE, no drop)
        make_event("FF-302", timestamp=t1, front_psi=41.0, rear_psi=35.0, speed=55.0),
        # FF-415: fuel rises to 65% (+45% in 45s stopped -> REFUEL)
        make_event("FF-415", timestamp=t1, fuel_level=65.0, speed=0.0),
        # FF-508: normal
        make_event("FF-508", timestamp=t1, fuel_level=79.5, front_psi=35.0, rear_psi=35.0, speed=60.0),
    ]
    await handler.handle_batch_optimized(subsequent_events)

    # 1. Verify Fuel Theft Alert
    thefts = await fuel_repo.list_active_theft_alerts()
    assert len(thefts) == 1
    assert thefts[0].vehicle_id == "FF-104"

    # 2. Verify Refuelling Event
    refuels = await fuel_repo.list_refuelling_events()
    assert len(refuels) == 1
    assert refuels[0].vehicle_id == "FF-415"
    assert refuels[0].start_level_pct == 20.0
    assert refuels[0].end_level_pct == 65.0

    # 3. Verify Tyre Alerts (Rapid puncture on FF-219 + Imbalance on FF-302)
    tyre_alerts = await tyre_repo.list_active_tyre_alerts()
    punctures = [a for a in tyre_alerts if a.alert_type == "RAPID_DEFLATION"]
    imbalances = [a for a in tyre_alerts if a.alert_type == "PRESSURE_IMBALANCE"]
    assert len(punctures) == 1
    assert punctures[0].vehicle_id == "FF-219"
    assert punctures[0].axle == "FRONT"
    assert len(imbalances) == 1
    assert imbalances[0].vehicle_id == "FF-302"


@pytest.mark.asyncio
async def test_unrecoverable_infrastructure_failure_aborts_batch():
    """
    Test 7: An unrecoverable infrastructure failure (e.g. OperationalError)
    must abort the batch, rollback transaction, and re-raise so Kafka offset
    is never committed prematurely.
    """
    mock_session = MockSessionWithQueryCounter(fail_with_infra_error=True)
    telemetry_repo = SQLAlchemyTelemetryRepository(mock_session)
    fuel_repo = SQLAlchemyFuelRepository(mock_session)
    tyre_repo = SQLAlchemyTyreRepository(mock_session)
    dlq = DeadLetterQueue()

    handler = KafkaIngestionHandler(
        session_maker=lambda: mock_session,
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    events = [make_event("FF-104", timestamp=datetime.now(timezone.utc))]

    with pytest.raises(OperationalError):
        await handler.handle_batch_optimized(events)

    assert mock_session.rolled_back is True
    assert mock_session.committed is False


@pytest.mark.asyncio
async def test_database_query_efficiency_per_100_event_batch():
    """
    Test 8: Database query round-trip budget verification.
    Processing a 100-event batch across 5 trucks must execute <= 8 database
    statements in total (down from ~400 sequential queries in the legacy code).
    """
    mock_session = MockSessionWithQueryCounter()
    telemetry_repo = SQLAlchemyTelemetryRepository(mock_session)
    fuel_repo = SQLAlchemyFuelRepository(mock_session)
    tyre_repo = SQLAlchemyTyreRepository(mock_session)
    dlq = DeadLetterQueue()

    fuel_service = FuelService(fuel_repo)
    tyre_service = TyreService(tyre_repo)
    telemetry_service = TelemetryService(
        repository=telemetry_repo,
        fuel_service=fuel_service,
        tyre_service=tyre_service,
    )

    # Generate 100 events for 5 registered trucks
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    events = [
        make_event(vehicle_id=vehicles[i % 5], timestamp=base_time + timedelta(seconds=i * 2))
        for i in range(100)
    ]

    batch_request = TelemetryBatchIngestRequest(
        schema_version="2.0",
        source="condense-kafka",
        events=events,
    )

    # Mock is_vehicle_registered to return True without DB hit or mock repo
    telemetry_repo.is_vehicle_registered = AsyncMock(return_value=True)

    response = await telemetry_service.ingest_batch_optimized(
        request=batch_request,
        allow_partial=True,
        dlq=dlq,
    )

    # Count SQL statements executed on the session
    statement_count = len(mock_session.queries)
    # The queries recorded include:
    # 1. fuel baseline batch (SELECT DISTINCT ON)
    # 2. tyre baseline batch (SELECT DISTINCT ON)
    # 3. bulk insert telemetry_events
    # 4. bulk save fuel records
    # 5. bulk save tyre records
    # 6. bulk save tyre wear
    assert statement_count <= 8, f"Expected <= 8 DB round-trips for 100-event batch, got {statement_count}: {mock_session.queries}"


@pytest.mark.asyncio
async def test_recoverable_row_error_falls_back_to_tier2_dlq():
    """
    Test 9: Tier 1 bulk insert fails with a recoverable row error (e.g. IntegrityError).
    System must fall back to Tier 2 row-by-row isolation, route the offending row to DLQ,
    and successfully persist the valid rows without failing the entire batch.
    """
    call_count = 0
    persisted_mock_model = TelemetryEvent(
        id=uuid.uuid4(),
        event_id=uuid.uuid4(),
        vehicle_id="FF-104",
        timestamp=datetime.now(timezone.utc),
        latitude=28.35,
        longitude=79.42,
        speed_kmh=60.0,
        heading=90.0,
    )

    class Tier2FallbackSession:
        def __init__(self):
            self.tier1_attempted = False
            self.tier2_attempts = 0

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass

        async def flush(self):
            pass

        def begin_nested(self):
            class Nested:
                async def __aenter__(self):
                    return self
                async def __aexit__(self, exc_type, exc_val, exc_tb):
                    pass
            return Nested()

        async def execute(self, stmt, *args, **kwargs):
            nonlocal call_count
            call_count += 1
            stmt_str = str(stmt)

            if "INSERT INTO telemetry_events" in stmt_str:
                if not self.tier1_attempted:
                    # Tier 1 bulk insert fails with IntegrityError
                    self.tier1_attempted = True
                    raise IntegrityError("duplicate key violates uq_telemetry_vehicle_timestamp", params=None, orig=Exception())
                else:
                    # Tier 2 per-row insert
                    self.tier2_attempts += 1
                    if self.tier2_attempts == 1:
                        # Row 1 succeeds
                        res = MagicMock()
                        res.scalar_one_or_none.return_value = persisted_mock_model
                        return res
                    else:
                        # Row 2 fails with uq collision
                        raise IntegrityError("duplicate key violates uq_telemetry_vehicle_timestamp", params=None, orig=Exception())

            # For vehicle update queries
            res = MagicMock()
            res.scalars.return_value.all.return_value = []
            return res

    session = Tier2FallbackSession()
    repo = SQLAlchemyTelemetryRepository(session)
    dlq = DeadLetterQueue()

    ev1 = make_event("FF-104", timestamp=datetime.now(timezone.utc))
    ev2 = make_event("FF-104", timestamp=datetime.now(timezone.utc))

    persisted, dup_count = await repo.bulk_save_telemetry_events([ev1, ev2], dlq=dlq)

    assert session.tier1_attempted is True
    assert session.tier2_attempts == 2
    assert len(persisted) == 1
    assert dup_count == 1
    recent_dlq = dlq.get_recent(limit=10)
    assert len(recent_dlq) == 1
    assert "DB_TIMESTAMP_COLLISION" in recent_dlq[0]["error_reason"]
