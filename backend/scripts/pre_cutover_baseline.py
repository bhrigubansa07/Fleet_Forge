import asyncio
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from typing import Dict, Any
from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

from sqlalchemy import text
from app.core.database import async_session_maker, engine
from app.core.config import settings
from aiokafka import AIOKafkaConsumer, TopicPartition


async def run_baseline_audit():
    print("=" * 70)
    print("FLEETFORGE PHASE 2D: PRE-CUTOVER BASELINE AUDIT")
    print(f"Timestamp: {datetime.now(timezone.utc).isoformat()}")
    print("=" * 70)

    # 1. Inspect running process
    print("\n1. INSPECTING RUNNING BACKEND PROCESS:")
    proc_info = subprocess.getoutput("ps aux | grep uvicorn | grep -v grep")
    print(proc_info)

    # 2. Query consumer status from live running server
    print("\n2. QUERYING CONSUMER STATUS ENDPOINT (http://127.0.0.1:8000/api/v1/telemetry/consumer/status):")
    status_raw = subprocess.getoutput("curl -s http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
    try:
        status_json = json.loads(status_raw)
        print(json.dumps(status_json, indent=2))
    except Exception as e:
        print(f"Error parsing consumer status: {e}\nRaw output: {status_raw}")
        status_json = {}

    # 3. Query Kafka cluster directly for partition offsets and lag
    print("\n3. QUERYING KAFKA BROKER (20.219.168.118:9093):")
    consumer_kwargs: Dict[str, Any] = {
        "bootstrap_servers": settings.KAFKA_BOOTSTRAP_SERVERS,
        "group_id": settings.KAFKA_CONSUMER_GROUP,
        "enable_auto_commit": False,
        "auto_offset_reset": "earliest",
        "security_protocol": settings.KAFKA_SECURITY_PROTOCOL,
    }
    if settings.KAFKA_SECURITY_PROTOCOL.startswith("SASL"):
        consumer_kwargs["sasl_mechanism"] = settings.KAFKA_SASL_MECHANISM
        consumer_kwargs["sasl_plain_username"] = settings.KAFKA_SASL_USERNAME
        consumer_kwargs["sasl_plain_password"] = settings.KAFKA_SASL_PASSWORD

    consumer = AIOKafkaConsumer(settings.KAFKA_TOPIC, **consumer_kwargs)
    await consumer.start()
    kafka_metrics = {}
    try:
        tps = [TopicPartition(settings.KAFKA_TOPIC, p) for p in [0, 1]]
        end_offsets = await consumer.end_offsets(tps)
        committed_offsets = {tp: await consumer.committed(tp) for tp in tps}

        total_lag = 0
        for tp in tps:
            comm = committed_offsets.get(tp)
            end = end_offsets.get(tp, 0)
            comm_eff = comm if comm is not None else 0
            lag = max(0, end - comm_eff)
            total_lag += lag
            kafka_metrics[tp.partition] = {
                "committed_offset": comm,
                "end_offset": end,
                "lag": lag,
            }
            print(f"  Partition {tp.partition}: Committed={comm}, EndOffset={end}, Lag={lag}")
        print(f"  Total Lag across both partitions: {total_lag}")
    finally:
        await consumer.stop()

    # 4. Query PostgreSQL database counts and vehicle state
    print("\n4. QUERYING SUPABASE POSTGRESQL DATABASE:")
    db_counts = {}
    vehicle_states = []
    async with async_session_maker() as session:
        for tbl in ["telemetry_events", "fuel_records", "tyre_records", "vehicles"]:
            r = await session.execute(text(f"SELECT COUNT(*) FROM {tbl};"))
            cnt = r.scalar()
            db_counts[tbl] = cnt
            print(f"  Table '{tbl}' row count: {cnt}")

        # Active 5 vehicles check
        r_veh = await session.execute(text("""
            SELECT vehicle_id, current_speed, latitude, longitude, status, last_telemetry_timestamp
            FROM vehicles
            WHERE vehicle_id IN ('FF-104', 'FF-219', 'FF-302', 'FF-415', 'FF-508')
            ORDER BY vehicle_id;
        """))
        print("\n  Active 5 Vehicles Latest State:")
        for row in r_veh.fetchall():
            veh_info = {
                "vehicle_id": row.vehicle_id,
                "speed": row.current_speed,
                "lat": row.latitude,
                "lon": row.longitude,
                "status": row.status,
                "last_ts": str(row.last_telemetry_timestamp),
            }
            vehicle_states.append(veh_info)
            print(f"    {row.vehicle_id}: speed={row.current_speed} km/h, lat={row.latitude:.5f}, lon={row.longitude:.5f}, status={row.status}, ts={row.last_telemetry_timestamp}")

    await engine.dispose()

    # 5. DLQ line count
    dlq_path = os.environ.get(
        "DLQ_STORAGE_PATH",
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "dlq", "telemetry_dlq.jsonl")
    )
    dlq_count = 0
    if os.path.exists(dlq_path):
        with open(dlq_path, "r", encoding="utf-8") as f:
            dlq_count = sum(1 for line in f if line.strip())
    print(f"\n5. DLQ FILE STATUS: {dlq_path}")
    print(f"   DLQ total records: {dlq_count}")

    # Output JSON summary for artifact
    summary = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "process_info": proc_info,
        "consumer_status": status_json,
        "kafka_metrics": {str(k): v for k, v in kafka_metrics.items()},
        "database_counts": db_counts,
        "active_vehicles": vehicle_states,
        "dlq_count": dlq_count,
    }
    with open("backend/scripts/baseline_data.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print("\nBaseline data saved to backend/scripts/baseline_data.json.")
    print("=" * 70)


if __name__ == "__main__":
    asyncio.run(run_baseline_audit())
