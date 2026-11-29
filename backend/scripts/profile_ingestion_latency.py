import asyncio
import os
import sys
import time
from datetime import datetime, timezone
from typing import List, Dict, Any
import uuid

# Add backend directory to sys.path
backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from dotenv import load_dotenv
load_dotenv(os.path.join(backend_dir, ".env"))

from sqlalchemy import text, event
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from app.core.config import settings
from app.modules.telemetry.schemas import TelemetryEventInput, TelemetryBatchIngestRequest
from app.modules.telemetry.repository import SQLAlchemyTelemetryRepository
from app.modules.telemetry.service import TelemetryService, VehicleRegistryCache
from app.modules.fuel.repository import SQLAlchemyFuelRepository
from app.modules.fuel.service import FuelService
from app.modules.tyres.repository import SQLAlchemyTyreRepository
from app.modules.tyres.service import TyreService

async def main():
    print("=" * 80)
    print("FLEETFORGE PHASE 2G — DATABASE INGESTION PERFORMANCE INVESTIGATION")
    print("=" * 80)
    print(f"DATABASE_URL: {settings.DATABASE_URL.split('@')[-1] if '@' in settings.DATABASE_URL else 'HIDDEN'}")
    print(f"Pool size: {settings.DATABASE_POOL_SIZE}, max_overflow: {settings.DATABASE_MAX_OVERFLOW}")

    # Create an instrumented async engine
    test_engine = create_async_engine(
        settings.DATABASE_URL,
        pool_size=5,
        max_overflow=0,
        pool_timeout=30,
        pool_pre_ping=True,
    )
    test_session_maker = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    # Instrument cursor execution to count statements and measure timings
    executed_statements = []

    @event.listens_for(test_engine.sync_engine, "before_cursor_execute")
    def before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
        context._query_start_time = time.perf_counter()

    @event.listens_for(test_engine.sync_engine, "after_cursor_execute")
    def after_cursor_execute(conn, cursor, statement, parameters, context, executemany):
        duration_ms = (time.perf_counter() - context._query_start_time) * 1000.0
        # Categorize statement
        stmt_clean = " ".join(statement.split()[:4]).upper()
        executed_statements.append({
            "stmt_prefix": stmt_clean,
            "statement": statement[:120].replace("\n", " "),
            "duration_ms": duration_ms,
            "executemany": executemany,
            "param_count": len(parameters) if parameters else 0,
        })

    # Step 1: Measure baseline network round-trip latency
    print("\n--- 1. NETWORK ROUND-TRIP LATENCY (SELECT 1) ---")
    rtts = []
    async with test_session_maker() as session:
        for i in range(5):
            t0 = time.perf_counter()
            res = await session.execute(text("SELECT 1;"))
            _ = res.scalar()
            dt = (time.perf_counter() - t0) * 1000.0
            rtts.append(dt)
            print(f"  Ping {i+1}: {dt:.2f} ms")
    avg_rtt = sum(rtts) / len(rtts)
    print(f"  Average Network RTT: {avg_rtt:.2f} ms (min: {min(rtts):.2f} ms, max: {max(rtts):.2f} ms)")

    # Step 2: Inspect existing database table sizes and indexes
    print("\n--- 2. DATABASE TABLE SIZES & INDEX AUDIT ---")
    async with test_session_maker() as session:
        table_query = text("""
            SELECT
                relname as table_name,
                n_live_tup as approximate_row_count
            FROM pg_stat_user_tables
            WHERE relname IN ('telemetry_events', 'fuel_records', 'tyre_records', 'vehicles', 'tyre_alerts', 'tyre_wear_estimates', 'fuel_theft_alerts', 'refuelling_events')
            ORDER BY n_live_tup DESC;
        """)
        res = await session.execute(table_query)
        rows = res.fetchall()
        for r in rows:
            print(f"  Table: {r[0]:<25} Live Rows: {r[1]:,}")

        index_query = text("""
            SELECT
                tablename,
                indexname,
                indexdef
            FROM pg_indexes
            WHERE tablename IN ('telemetry_events', 'fuel_records', 'tyre_records', 'vehicles', 'tyre_wear_estimates')
            ORDER BY tablename, indexname;
        """)
        res = await session.execute(index_query)
        indexes = res.fetchall()
        print("\n  Existing Indexes:")
        for idx in indexes:
            print(f"    [{idx[0]}] {idx[1]}: {idx[2]}")

    # Step 3: Profile individual queries used in ingestion
    print("\n--- 3. PROFILING INDIVIDUAL INGESTION QUERIES (80 VEHICLES) ---")
    # All 80 vehicle IDs
    vehicle_ids = [f"FF-{600 + i}" if i >= 6 else ["FF-104", "FF-219", "FF-302", "FF-415", "FF-508"][i-1] for i in range(1, 81)]

    async with test_session_maker() as session:
        # A. Vehicle registry bulk lookup
        executed_statements.clear()
        t0 = time.perf_counter()
        t_repo = SQLAlchemyTelemetryRepository(session)
        vids = await t_repo.get_registered_vehicle_ids(vehicle_ids)
        dt_vids = (time.perf_counter() - t0) * 1000.0
        print(f"  A. get_registered_vehicle_ids (80 vids): {dt_vids:.2f} ms (Found: {len(vids)})")
        for s in executed_statements:
            print(f"     -> SQL [{s['duration_ms']:.2f} ms]: {s['statement']}")

        # B. Fuel baseline DISTINCT ON
        executed_statements.clear()
        t0 = time.perf_counter()
        f_repo = SQLAlchemyFuelRepository(session)
        f_base = await f_repo.get_latest_fuel_records_batch(vehicle_ids)
        dt_fbase = (time.perf_counter() - t0) * 1000.0
        print(f"  B. get_latest_fuel_records_batch DISTINCT ON: {dt_fbase:.2f} ms (Found: {len(f_base)})")
        for s in executed_statements:
            print(f"     -> SQL [{s['duration_ms']:.2f} ms]: {s['statement']}")

        # Explain analyze Fuel DISTINCT ON
        f_explain = await session.execute(text("""
            EXPLAIN ANALYZE
            SELECT DISTINCT ON (vehicle_id) *
            FROM fuel_records
            WHERE vehicle_id = ANY(:vids)
            ORDER BY vehicle_id, timestamp DESC;
        """), {"vids": vehicle_ids})
        print("     EXPLAIN ANALYZE for Fuel DISTINCT ON:")
        for line in f_explain.fetchall():
            print(f"       {line[0]}")

        # C. Tyre baseline DISTINCT ON
        executed_statements.clear()
        t0 = time.perf_counter()
        ty_repo = SQLAlchemyTyreRepository(session)
        ty_base = await ty_repo.get_latest_tyre_records_batch(vehicle_ids)
        dt_tybase = (time.perf_counter() - t0) * 1000.0
        print(f"  C. get_latest_tyre_records_batch DISTINCT ON: {dt_tybase:.2f} ms (Found: {len(ty_base)})")
        for s in executed_statements:
            print(f"     -> SQL [{s['duration_ms']:.2f} ms]: {s['statement']}")

    # Step 4: Full End-to-End Batch Simulation with Exact Statement Tracking (ROLLED BACK)
    print("\n--- 4. FULL 500-EVENT BATCH PROFILING (DRY-RUN / ROLLED BACK) ---")
    # Synthesize realistic 500-event batch across 80 vehicles (in memory only for profiling)
    now = datetime.now(timezone.utc)
    mock_events = []
    for i in range(500):
        vid = vehicle_ids[i % len(vehicle_ids)]
        mock_events.append(TelemetryEventInput(
            event_id=uuid.uuid4(),
            vehicle_id=vid,
            timestamp=now,
            latitude=37.7749 + (i * 0.0001),
            longitude=-122.4194 + (i * 0.0001),
            speed=55.0,
            heading=90.0,
            fuel_level=75.0,
            fuel_consumption_lph=28.0,
            odometer_km=15000.0 + i,
            tire_pressure_psi=34.5,
            tyre_pressure_front_psi=34.5,
            tyre_pressure_rear_psi=34.0,
            raw_payload={"simulated": True},
        ))

    cache = VehicleRegistryCache()
    cache.put_registered(vehicle_ids)

    executed_statements.clear()
    t_batch_start = time.perf_counter()

    async with test_session_maker() as session:
        try:
            # We wrap in a transaction that will be ROLLED BACK
            t_repo = SQLAlchemyTelemetryRepository(session)
            f_repo = SQLAlchemyFuelRepository(session)
            ty_repo = SQLAlchemyTyreRepository(session)

            f_service = FuelService(f_repo)
            ty_service = TyreService(ty_repo)

            tel_service = TelemetryService(
                repository=t_repo,
                fuel_service=f_service,
                tyre_service=ty_service,
                registry_cache=cache,
            )

            req = TelemetryBatchIngestRequest(
                schema_version="2.0",
                source="profile-test",
                events=mock_events,
            )

            t_ingest_start = time.perf_counter()
            resp = await tel_service.ingest_batch_optimized(req, allow_partial=True)
            dt_ingest = (time.perf_counter() - t_ingest_start) * 1000.0

            # Measure simulated commit time (using a simple flush/savepoint or testing commit in a sub-transaction)
            t_flush_start = time.perf_counter()
            await session.flush()
            dt_flush = (time.perf_counter() - t_flush_start) * 1000.0

            print(f"  Ingest Batch Execution Time: {dt_ingest:.2f} ms ({dt_ingest/1000:.2f} s)")
            print(f"  Session Flush Time: {dt_flush:.2f} ms")
            print(f"  Ingested Count: {resp.ingested_count}, Duplicates: {resp.duplicate_count}")

        finally:
            # STRICT REQUIREMENT: ALWAYS ROLLBACK PROFILE TEST
            await session.rollback()
            print("  [SAFETY] Transaction successfully rolled back! 0 records retained.")

    total_batch_ms = (time.perf_counter() - t_batch_start) * 1000.0
    print(f"  Total Batch Duration: {total_batch_ms:.2f} ms ({total_batch_ms/1000:.2f} s)")

    print(f"\n--- 5. SQL STATEMENTS EXECUTED DURING 500-EVENT BATCH ({len(executed_statements)} TOTAL) ---")
    stmt_types = {}
    total_sql_time = 0.0
    for s in executed_statements:
        prefix = s["stmt_prefix"]
        stmt_types[prefix] = stmt_types.get(prefix, 0) + 1
        total_sql_time += s["duration_ms"]

    for prefix, count in sorted(stmt_types.items(), key=lambda x: -x[1]):
        print(f"  {prefix:<25}: {count:>5} executions")
    print(f"  Total Cumulative SQL Execution Time: {total_sql_time:.2f} ms ({total_sql_time/1000:.2f} s)")

    # Print top 15 slowest statements
    print("\n  Top Slowest Queries:")
    sorted_stmts = sorted(executed_statements, key=lambda x: -x["duration_ms"])
    for s in sorted_stmts[:15]:
        print(f"    [{s['duration_ms']:>8.2f} ms] {s['statement']}")

    await test_engine.dispose()
    print("\n" + "=" * 80)
    print("INVESTIGATION COMPLETE")
    print("=" * 80)

if __name__ == "__main__":
    asyncio.run(main())
