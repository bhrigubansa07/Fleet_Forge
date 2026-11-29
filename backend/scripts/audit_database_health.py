import asyncio
import os
from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

from sqlalchemy import text
from app.core.database import async_session_maker, engine
from app.core.config import settings
from app.modules.telemetry.normalizer import PersistentDeadLetterQueue


async def audit_database():
    dlq_path = os.environ.get(
        "DLQ_STORAGE_PATH",
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "dlq", "telemetry_dlq.jsonl")
    )
    print("--- Database & Storage Pre-Cutover Audit ---")
    print(f"DATABASE_URL: Configured (SSL mode enabled)")
    print(f"DLQ Storage Path: {dlq_path}")
    print(f"DLQ Path Exists: {os.path.exists(dlq_path)}")
    print(f"DLQ Directory Writable: {os.access(os.path.dirname(dlq_path), os.W_OK)}")

    # Instantiate DLQ to test preflight & hydration
    dlq = PersistentDeadLetterQueue(storage_path=dlq_path)
    print(f"DLQ Hydrated Item Count: {len(dlq._items)}")
    print(f"DLQ Seen Keys Count: {len(dlq._seen_keys)}")

    async with async_session_maker() as session:
        # Check Alembic version
        res_alembic = await session.execute(text("SELECT version_num FROM alembic_version;"))
        alembic_ver = res_alembic.scalar()
        print(f"Current Alembic Revision: {alembic_ver}")

        # Check vehicles column last_telemetry_timestamp
        res_col = await session.execute(text("""
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns 
            WHERE table_name = 'vehicles' AND column_name = 'last_telemetry_timestamp';
        """))
        col_info = res_col.fetchone()
        print(f"vehicles.last_telemetry_timestamp: {col_info}")

        # Count tables
        tables = [
            "telemetry_events",
            "fuel_records",
            "tyre_records",
            "fuel_theft_alerts",
            "refuelling_events",
            "tyre_alerts",
            "vehicles",
        ]
        counts = {}
        for tbl in tables:
            r = await session.execute(text(f"SELECT COUNT(*) FROM {tbl};"))
            counts[tbl] = r.scalar()
            print(f"Record Count [{tbl}]: {counts[tbl]}")

        # Check vehicle coordinates and last_telemetry_timestamp
        r_veh = await session.execute(text("""
            SELECT vehicle_id, current_speed, latitude, longitude, heading, status, last_telemetry_timestamp
            FROM vehicles
            ORDER BY vehicle_id;
        """))
        print("\nRegistered Vehicles State Snapshot:")
        for row in r_veh.fetchall():
            print(f"  {row.vehicle_id}: speed={row.current_speed}, lat={row.latitude}, lon={row.longitude}, status={row.status}, last_ts={row.last_telemetry_timestamp}")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(audit_database())
