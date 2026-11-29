import asyncio
import time
import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any
from unittest.mock import MagicMock

from app.core.kafka_consumer import FairPartitionBatchScheduler, ResilientKafkaConsumer
from app.modules.telemetry.schemas import TelemetryBatchIngestRequest, TelemetryEventInput
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import InMemoryTelemetryRepository, SQLAlchemyTelemetryRepository
from app.modules.telemetry.service import TelemetryService
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler
from app.modules.telemetry.normalizer import DeadLetterQueue
from app.modules.fuel.repository import InMemoryFuelRepository, SQLAlchemyFuelRepository
from app.modules.fuel.service import FuelService
from app.modules.tyres.repository import InMemoryTyreRepository, SQLAlchemyTyreRepository
from app.modules.tyres.service import TyreService


class SQLStatementCounterSession:
    """Mock database session that counts exact SQL statements executed during bulk ingestion."""

    def __init__(self):
        self.statements: List[str] = []
        self.committed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        pass

    async def execute(self, stmt, *args, **kwargs):
        stmt_str = str(stmt)
        self.statements.append(stmt_str)
        res = MagicMock()
        res.scalars.return_value.all.return_value = []
        res.scalar_one_or_none.return_value = None
        return res

    def add(self, entity):
        pass

    def add_all(self, entities):
        self.statements.append(f"BULK_ADD({len(entities)})")

    async def flush(self):
        self.statements.append("FLUSH")

    async def merge(self, entity):
        self.statements.append("MERGE")
        return entity

    async def commit(self):
        self.committed = True

    async def rollback(self):
        pass

    def begin_nested(self):
        class NestedContext:
            async def __aenter__(self):
                return self
            async def __aexit__(self, exc_type, exc_val, exc_tb):
                pass
        return NestedContext()


def make_event(v_id: str, ts: datetime, i: int) -> TelemetryEventInput:
    return TelemetryEventInput(
        event_id=uuid.uuid4(),
        vehicle_id=v_id,
        timestamp=ts,
        latitude=28.3536 + (i * 0.0001),
        longitude=79.4243 + (i * 0.0001),
        speed=60.0 + (i % 20),
        heading=180.0,
        fuel_level=80.0 - (i * 0.05),
        fuel_consumption_lph=18.0,
        tyre_pressure_front_psi=35.0,
        tyre_pressure_rear_psi=35.0,
        odometer_km=10000.0 + i,
    )


async def benchmark_sql_statement_count():
    """Verify <= 8 database statements per 100-event batch."""
    session = SQLStatementCounterSession()
    telemetry_repo = SQLAlchemyTelemetryRepository(session)
    fuel_repo = SQLAlchemyFuelRepository(session)
    tyre_repo = SQLAlchemyTyreRepository(session)
    dlq = DeadLetterQueue()

    fuel_service = FuelService(fuel_repo)
    tyre_service = TyreService(tyre_repo)
    telemetry_service = TelemetryService(
        repository=telemetry_repo,
        fuel_service=fuel_service,
        tyre_service=tyre_service,
    )

    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    events = [make_event(vehicles[i % 5], base_time + timedelta(seconds=i * 2), i) for i in range(100)]

    request = TelemetryBatchIngestRequest(
        schema_version="2.0",
        source="condense-kafka",
        events=events,
    )

    from unittest.mock import AsyncMock
    telemetry_repo.is_vehicle_registered = AsyncMock(return_value=True)

    await telemetry_service.ingest_batch_optimized(request, allow_partial=True, dlq=dlq)
    return session.statements


async def benchmark_throughput_and_latency(iterations: int = 10, batch_size: int = 100):
    """Measures empirical throughput and processing latency over multiple batch cycles."""
    vehicles = ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"]
    telemetry_repo = InMemoryTelemetryRepository(registered_vehicles=vehicles)
    fuel_repo = InMemoryFuelRepository()
    tyre_repo = InMemoryTyreRepository()
    dlq = DeadLetterQueue()

    class BenchmarkSession:
        async def __aenter__(self):
            return self
        async def __aexit__(self, exc_type, exc_val, exc_tb):
            pass
        async def commit(self):
            pass
        async def rollback(self):
            pass

    handler = KafkaIngestionHandler(
        session_maker=lambda: BenchmarkSession(),
        dlq=dlq,
        telemetry_repo_factory=lambda s: telemetry_repo,
        fuel_repo_factory=lambda s: fuel_repo,
        tyre_repo_factory=lambda s: tyre_repo,
    )

    batch_times: List[float] = []
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    total_events = iterations * batch_size

    t_global_start = time.perf_counter()

    for it in range(iterations):
        events = [
            make_event(vehicles[i % 5], base_time + timedelta(seconds=(it * batch_size + i) * 3), it * batch_size + i)
            for i in range(batch_size)
        ]
        t0 = time.perf_counter()
        resp = await handler(events)
        t1 = time.perf_counter()
        batch_times.append((t1 - t0) * 1000.0)  # ms

    t_global_end = time.perf_counter()
    total_wall_sec = t_global_end - t_global_start
    throughput_eps = total_events / total_wall_sec

    batch_times.sort()
    avg_batch_ms = sum(batch_times) / len(batch_times)
    min_batch_ms = batch_times[0]
    p95_batch_ms = batch_times[int(len(batch_times) * 0.95)]
    max_batch_ms = batch_times[-1]

    return {
        "iterations": iterations,
        "batch_size": batch_size,
        "total_events": total_events,
        "total_wall_sec": round(total_wall_sec, 4),
        "throughput_eps": round(throughput_eps, 1),
        "min_batch_ms": round(min_batch_ms, 2),
        "avg_batch_ms": round(avg_batch_ms, 2),
        "p95_batch_ms": round(p95_batch_ms, 2),
        "max_batch_ms": round(max_batch_ms, 2),
        "persisted_telemetry": len(telemetry_repo.events),
        "persisted_fuel": len(fuel_repo.records),
        "persisted_tyres": len(tyre_repo.records),
    }


async def main():
    statements = await benchmark_sql_statement_count()
    print(f"SQL Statements Executed per 100-event batch: {len(statements)}")
    for i, s in enumerate(statements, 1):
        print(f"  {i}. {s[:80]}...")

    results = await benchmark_throughput_and_latency(iterations=10, batch_size=100)
    print("\nBenchmark Results:")
    print(f"  Total Events Processed: {results['total_events']} across {results['iterations']} batches")
    print(f"  Total Ingestion Wall Time: {results['total_wall_sec']} s")
    print(f"  Throughput: {results['throughput_eps']} events/sec")
    print(f"  Batch Processing Time (Avg): {results['avg_batch_ms']} ms")
    print(f"  Batch Processing Time (Min): {results['min_batch_ms']} ms")
    print(f"  Batch Processing Time (P95): {results['p95_batch_ms']} ms")
    print(f"  Batch Processing Time (Max): {results['max_batch_ms']} ms")
    print(f"  Entity Parity: Telemetry={results['persisted_telemetry']}, Fuel={results['persisted_fuel']}, Tyres={results['persisted_tyres']}")


if __name__ == "__main__":
    asyncio.run(main())
