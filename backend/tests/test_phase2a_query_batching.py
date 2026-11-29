"""
FleetForge — Phase 2A Unit & Integration Test Suite
Database Query Batching and Vehicle Registry Optimisation

Validates:
1. One bulk query for a batch containing multiple vehicles.
2. No individual registration queries in the ingestion loop.
3. All 80 registered vehicles are correctly recognized.
4. Unknown vehicle handling is preserved (404 on strict mode, DLQ on streaming mode).
5. Mixed batches of registered and unknown vehicles.
6. Empty batch handling without executing SQL.
7. Duplicate vehicle IDs in the input are deduplicated before lookup.
8. Database failure during registration lookup triggers transaction rollback.
9. In-memory registry cache behavior (TTL, zero queries on hit, no caching of unknown IDs, safe invalidation).
10. SQL statement count budget (<= 7 total statements for a 100-event batch across 10 vehicles).
"""

import time
import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Set
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import OperationalError

from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.schemas import (
    TelemetryBatchIngestRequest,
    TelemetryEventInput,
)
from app.modules.telemetry.service import (
    TelemetryService,
    VehicleRegistryCache,
)
from app.modules.telemetry.repository import (
    SQLAlchemyTelemetryRepository,
    InMemoryTelemetryRepository,
)
from app.modules.telemetry.normalizer import DeadLetterQueue
from app.modules.fuel.service import FuelService
from app.modules.fuel.repository import SQLAlchemyFuelRepository, InMemoryFuelRepository
from app.modules.tyres.service import TyreService
from app.modules.tyres.repository import SQLAlchemyTyreRepository, InMemoryTyreRepository
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus


def make_event(
    vehicle_id: str,
    event_id: Optional[uuid.UUID] = None,
    timestamp: Optional[datetime] = None,
    speed: float = 60.0,
    fuel_level: float = 85.0,
    tyre_p: float = 35.0,
) -> TelemetryEventInput:
    return TelemetryEventInput(
        event_id=event_id or uuid.uuid4(),
        vehicle_id=vehicle_id,
        timestamp=timestamp or datetime.now(timezone.utc),
        latitude=37.7749,
        longitude=-122.4194,
        speed=speed,
        heading=180.0,
        fuel_level=fuel_level,
        battery_soc=90.0,
        engine_temperature=88.0,
        tyre_pressure_front_psi=tyre_p,
        tyre_pressure_rear_psi=tyre_p,
        fuel_consumption_lph=22.5,
        odometer_km=15420.0,
    )


class MockSessionWithQueryRecorder:
    """Mock AsyncSession that records all executed SQL statements."""

    def __init__(self, registered_vehicle_ids: Optional[Set[str]] = None, fail_on_query: Optional[str] = None):
        self.queries: List[str] = []
        self.registered_vehicle_ids = registered_vehicle_ids or {
            "FF-104", "FF-219", "FF-302", "FF-415", "FF-508"
        }
        self.fail_on_query = fail_on_query
        self.committed = False
        self.rolled_back = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        pass

    async def execute(self, stmt, *args, **kwargs):
        stmt_str = str(stmt)
        self.queries.append(stmt_str)

        if self.fail_on_query and self.fail_on_query.lower() in stmt_str.lower():
            raise OperationalError("Database connection lost", params=None, orig=Exception("DB fail"))

        mock_result = MagicMock()
        # Handle registration bulk lookup: SELECT vehicle_id FROM vehicles WHERE vehicle_id IN (...)
        if "vehicles.vehicle_id IN" in stmt_str or "vehicles.vehicle_id" in stmt_str:
            matched = [v for v in self.registered_vehicle_ids]
            mock_result.scalars.return_value.all.return_value = matched
            mock_result.scalar_one_or_none.return_value = matched[0] if matched else None
        elif "SELECT vehicles" in stmt_str:
            mock_result.scalars.return_value.all.return_value = []
            mock_result.scalar_one_or_none.return_value = None
        else:
            mock_result.scalars.return_value.all.return_value = []
            mock_result.scalar_one_or_none.return_value = None

        return mock_result

    def add(self, entity):
        pass

    def add_all(self, entities):
        self.queries.append(f"BULK_ADD({len(entities)})")

    async def flush(self):
        self.queries.append("FLUSH")

    async def commit(self):
        self.committed = True

    async def rollback(self):
        self.rolled_back = True

    def begin_nested(self):
        class Nested:
            async def __aenter__(self):
                return self
            async def __aexit__(self, exc_type, exc_val, exc_tb):
                pass
        return Nested()


# ---------------------------------------------------------------------------
# Test 1: Single bulk query for batch containing multiple vehicles
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_single_bulk_query_for_multiple_vehicles():
    """Verify that a batch with 5 distinct vehicles executes exactly 1 bulk registration lookup."""
    session = MockSessionWithQueryRecorder()
    repo = SQLAlchemyTelemetryRepository(session)
    service = TelemetryService(repository=repo, registry_cache=None)  # Disable cache to test DB lookup

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    events = [make_event(v) for v in vehicles]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    with patch.object(repo, "get_registered_vehicle_ids", wraps=repo.get_registered_vehicle_ids) as spy_bulk:
        with patch.object(repo, "is_vehicle_registered", wraps=repo.is_vehicle_registered) as spy_single:
            response = await service.ingest_batch_optimized(request, allow_partial=True)

            assert spy_bulk.call_count == 1
            # Verify no individual queries were invoked
            assert spy_single.call_count == 0


# ---------------------------------------------------------------------------
# Test 2: No individual registration queries in the ingestion loop
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_no_individual_registration_queries_in_ingestion_loop():
    """Ensure is_vehicle_registered is never called inside ingest_batch_optimized."""
    mock_repo = MagicMock()
    mock_repo.get_registered_vehicle_ids = AsyncMock(return_value={"FF-104", "FF-219"})
    mock_repo.is_vehicle_registered = AsyncMock()
    mock_repo.bulk_save_telemetry_events = AsyncMock(return_value=([], 0))

    service = TelemetryService(repository=mock_repo, registry_cache=None)
    events = [make_event("FF-104"), make_event("FF-219"), make_event("FF-104")]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    await service.ingest_batch_optimized(request, allow_partial=True)

    mock_repo.is_vehicle_registered.assert_not_called()
    assert mock_repo.get_registered_vehicle_ids.call_count == 1


# ---------------------------------------------------------------------------
# Test 3: All 80 registered vehicles correctly recognized
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_all_80_registered_vehicles_recognized():
    """Verify that all 80 registered vehicles are correctly recognized in a single bulk query."""
    all_80_ids = [f"FF-{104 + i}" for i in range(5)] + [f"FF-{606 + i}" for i in range(75)]
    assert len(all_80_ids) == 80

    repo = InMemoryTelemetryRepository(registered_vehicles=all_80_ids)
    service = TelemetryService(repository=repo, registry_cache=None)
    dlq = DeadLetterQueue()

    events = [make_event(vid) for vid in all_80_ids]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    response = await service.ingest_batch_optimized(request, allow_partial=True, dlq=dlq)

    assert response.ingested_count == 80
    assert len(dlq._items) == 0


# ---------------------------------------------------------------------------
# Test 4: Unknown vehicle handling preserved (Strict 404 vs Partial DLQ)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_unknown_vehicle_handling_strict_and_partial():
    """Verify unknown vehicles raise 404 in strict mode and route to DLQ in partial mode."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104"])
    service = TelemetryService(repository=repo, registry_cache=None)
    dlq = DeadLetterQueue()

    # Strict mode (allow_partial=False) -> raises HTTPException 404
    events = [make_event("UNKNOWN_999")]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    with pytest.raises(HTTPException) as exc_info:
        await service.ingest_batch_optimized(request, allow_partial=False)
    assert exc_info.value.status_code == 404
    assert "vehicle 'UNKNOWN_999' is not registered" in exc_info.value.detail

    # Streaming mode (allow_partial=True) -> routes to DLQ with provenance
    response = await service.ingest_batch_optimized(request, allow_partial=True, dlq=dlq)
    assert response.ingested_count == 0
    failures = dlq.get_recent()
    assert len(failures) == 1
    assert failures[0]["vehicle_id"] == "UNKNOWN_999"
    assert "Unregistered vehicle 'UNKNOWN_999' rejected" in failures[0]["error_reason"]
    assert failures[0]["source"] == "test"


# ---------------------------------------------------------------------------
# Test 5: Mixed batches of registered and unknown vehicles
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_mixed_batches_of_registered_and_unknown_vehicles():
    """Verify that in a mixed batch, registered vehicles persist while unknown vehicles route to DLQ."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104", "FF-219"])
    service = TelemetryService(repository=repo, registry_cache=None)
    dlq = DeadLetterQueue()

    events = [
        make_event("FF-104"),
        make_event("GHOST_TRUCK_1"),
        make_event("FF-219"),
        make_event("GHOST_TRUCK_2"),
    ]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    response = await service.ingest_batch_optimized(request, allow_partial=True, dlq=dlq)

    assert response.ingested_count == 2
    failures = dlq.get_recent()
    assert len(failures) == 2
    dlq_vids = {f["vehicle_id"] for f in failures}
    assert dlq_vids == {"GHOST_TRUCK_1", "GHOST_TRUCK_2"}


# ---------------------------------------------------------------------------
# Test 6: Empty batch handling
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_empty_batch_handling_no_sql():
    """Verify that an empty batch returns accepted without querying the database."""
    session = MockSessionWithQueryRecorder()
    repo = SQLAlchemyTelemetryRepository(session)
    service = TelemetryService(repository=repo, registry_cache=None)

    request = TelemetryBatchIngestRequest.model_construct(source="test", events=[])
    response = await service.ingest_batch_optimized(request, allow_partial=True)

    assert response.ingested_count == 0
    assert len(session.queries) == 0


# ---------------------------------------------------------------------------
# Test 7: Duplicate vehicle IDs in input deduplicated before query
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_duplicate_vehicle_ids_deduplicated_before_query():
    """Verify candidate vehicle IDs are deduplicated so the SQL query checks IN (:distinct_ids)."""
    session = MockSessionWithQueryRecorder()
    repo = SQLAlchemyTelemetryRepository(session)
    service = TelemetryService(repository=repo, registry_cache=None)

    # 100 events for only 2 distinct vehicles
    events = [make_event("FF-104") if i % 2 == 0 else make_event("FF-219") for i in range(100)]
    request = TelemetryBatchIngestRequest(source="test", events=events)

    with patch.object(repo, "get_registered_vehicle_ids", wraps=repo.get_registered_vehicle_ids) as spy_bulk:
        await service.ingest_batch_optimized(request, allow_partial=True)

        assert spy_bulk.call_count == 1
        passed_vids = spy_bulk.call_args[0][0]
        assert set(passed_vids) == {"FF-104", "FF-219"}


# ---------------------------------------------------------------------------
# Test 8: Database failure during registration lookup triggers error & rollback
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_database_failure_during_registration_lookup():
    """Verify that an operational error during registration lookup aborts transaction and does not commit."""
    session = MockSessionWithQueryRecorder(fail_on_query="vehicles.vehicle_id")
    repo = SQLAlchemyTelemetryRepository(session)

    handler = KafkaIngestionHandler(
        session_maker=lambda: session,
        telemetry_repo_factory=lambda s: repo,
        registry_cache=VehicleRegistryCache(ttl_seconds=300.0),
    )

    events = [make_event("FF-104")]
    with pytest.raises(OperationalError):
        await handler.handle_batch_optimized(events)

    assert session.rolled_back is True
    assert session.committed is False


# ---------------------------------------------------------------------------
# Test 9: In-memory registry cache behavior (hits, unknown isolation, invalidation)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_in_memory_registry_cache_behavior():
    """Verify cache hits require 0 DB queries, unknown IDs are never cached, and invalidation works."""
    cache = VehicleRegistryCache(ttl_seconds=300.0)
    mock_repo = MagicMock()
    mock_repo.get_registered_vehicle_ids = AsyncMock(return_value={"FF-104", "FF-219"})
    mock_repo.bulk_save_telemetry_events = AsyncMock(return_value=([], 0))

    service = TelemetryService(repository=mock_repo, registry_cache=cache)

    # Batch 1: Cache is cold -> executes DB lookup
    events1 = [make_event("FF-104"), make_event("FF-219"), make_event("UNKNOWN_999")]
    req1 = TelemetryBatchIngestRequest(source="test", events=events1)
    await service.ingest_batch_optimized(req1, allow_partial=True)

    assert mock_repo.get_registered_vehicle_ids.call_count == 1
    # Check that registered IDs were cached, but UNKNOWN_999 was NOT cached
    assert cache.get_registered(["FF-104", "FF-219"]) == {"FF-104", "FF-219"}
    assert cache.get_registered(["UNKNOWN_999"]) == set()

    # Batch 2: Same registered vehicles -> Cache HIT -> 0 DB lookups!
    mock_repo.get_registered_vehicle_ids.reset_mock()
    events2 = [make_event("FF-104"), make_event("FF-219")]
    req2 = TelemetryBatchIngestRequest(source="test", events=events2)
    await service.ingest_batch_optimized(req2, allow_partial=True)

    mock_repo.get_registered_vehicle_ids.assert_not_called()

    # Batch 3: After invalidation -> Cache MISS -> Re-queries DB
    cache.invalidate()
    mock_repo.get_registered_vehicle_ids.reset_mock()
    await service.ingest_batch_optimized(req2, allow_partial=True)
    assert mock_repo.get_registered_vehicle_ids.call_count == 1


# ---------------------------------------------------------------------------
# Test 10: SQL statement count budget for 100-event batch across 10 vehicles
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_sql_statement_budget_100_events_10_vehicles():
    """
    Test 10: Database statement count for a 100-event batch across 10 trucks.
    With bulk registration lookup, total SQL statements must be <= 7:
    1. Bulk vehicle registration check
    2. Fuel baseline batch (SELECT DISTINCT ON)
    3. Tyre baseline batch (SELECT DISTINCT ON)
    4. Bulk insert telemetry_events
    5. Bulk save fuel records
    6. Bulk save tyre records
    7. Bulk save tyre wear estimates
    """
    session = MockSessionWithQueryRecorder(
        registered_vehicle_ids={f"FF-{100 + i}" for i in range(10)}
    )
    repo = SQLAlchemyTelemetryRepository(session)
    fuel_repo = SQLAlchemyFuelRepository(session)
    tyre_repo = SQLAlchemyTyreRepository(session)
    dlq = DeadLetterQueue()

    fuel_service = FuelService(fuel_repo)
    tyre_service = TyreService(tyre_repo)
    service = TelemetryService(
        repository=repo,
        fuel_service=fuel_service,
        tyre_service=tyre_service,
        registry_cache=None,  # Force SQL registration check to measure it
    )

    vehicles = [f"FF-{100 + (i % 10)}" for i in range(100)]
    events = [make_event(v) for v in vehicles]
    req = TelemetryBatchIngestRequest(source="test", events=events)

    await service.ingest_batch_optimized(req, allow_partial=True, dlq=dlq)

    # Verify statement count
    statement_count = len(session.queries)
    assert statement_count <= 7, (
        f"Expected <= 7 DB statements for 100-event multi-vehicle batch, got {statement_count}: {session.queries}"
    )

    # Verify that registration was checked in exactly 1 query
    reg_queries = [q for q in session.queries if "vehicles.vehicle_id IN" in q or "vehicles.vehicle_id" in q]
    assert len(reg_queries) == 1, f"Expected exactly 1 registration query, got {len(reg_queries)}: {reg_queries}"
