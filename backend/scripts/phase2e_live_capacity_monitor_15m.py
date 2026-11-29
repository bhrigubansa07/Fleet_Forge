import asyncio
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

sys.path.insert(0, os.path.abspath("backend"))

from dotenv import load_dotenv
load_dotenv("backend/.env")

from aiokafka import AIOKafkaConsumer, TopicPartition
from sqlalchemy import text
from app.core.database import async_session_maker
from app.core.config import settings


def fetch_consumer_status():
    try:
        req = urllib.request.Request("http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
        with urllib.request.urlopen(req, timeout=5) as res:
            return json.loads(res.read().decode())
    except Exception as e:
        return {"error": str(e)}


async def sample_state(consumer, group_client, session_maker, tp0, tp1):
    now_utc = datetime.now(timezone.utc)
    
    # 1. Kafka Offsets
    end_offsets = await consumer.end_offsets([tp0, tp1])
    comm0 = await group_client.committed(tp0)
    comm1 = await group_client.committed(tp1)
    
    lag0 = end_offsets[tp0] - (comm0 or 0)
    lag1 = end_offsets[tp1] - (comm1 or 0)

    # 2. Database Counts, Pool & Vehicles
    async with session_maker() as session:
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()

        # Database connection pool stats from pg_stat_activity
        pg_stat = (await session.execute(text("""
            SELECT count(*) 
            FROM pg_stat_activity 
            WHERE usename = 'postgres.afrjhjimrmsmillnuoit' AND state = 'active'
        """))).scalar()

        veh_rows = (await session.execute(text("""
            SELECT vehicle_id, status, last_telemetry_timestamp 
            FROM vehicles 
            ORDER BY vehicle_id
        """))).fetchall()

    vehicles_ts = {
        r[0]: (r[2].isoformat() if r[2] else None)
        for r in veh_rows
    }
    fresh_count = sum(1 for ts in vehicles_ts.values() if ts is not None)

    # 3. DLQ File
    dlq_path = os.path.join("backend", "data", "dlq", "telemetry_dlq.jsonl")
    dlq_count = 0
    if os.path.exists(dlq_path):
        with open(dlq_path, "r") as f:
            dlq_count = sum(1 for line in f if line.strip())

    # 4. Consumer Status
    api_status = fetch_consumer_status()

    return {
        "timestamp": now_utc.isoformat(),
        "epoch": time.time(),
        "p0_end": end_offsets[tp0],
        "p0_comm": comm0,
        "p0_lag": lag0,
        "p1_end": end_offsets[tp1],
        "p1_comm": comm1,
        "p1_lag": lag1,
        "total_lag": lag0 + lag1,
        "total_end_offset": end_offsets[tp0] + end_offsets[tp1],
        "db_telemetry": t_cnt,
        "db_fuel": f_cnt,
        "db_tyre": ty_cnt,
        "db_active_conns": pg_stat,
        "dlq_count": dlq_count,
        "fresh_vehicles_count": fresh_count,
        "vehicles_ts": vehicles_ts,
        "api_status": api_status,
    }


async def main():
    print(f"Starting 15-Minute Live Capacity Monitor at {datetime.now(timezone.utc).isoformat()}...")
    consumer_kwargs = {
        "bootstrap_servers": settings.KAFKA_BOOTSTRAP_SERVERS,
        "enable_auto_commit": False,
        "auto_offset_reset": "latest",
        "security_protocol": settings.KAFKA_SECURITY_PROTOCOL,
    }
    if settings.KAFKA_SECURITY_PROTOCOL.startswith("SASL"):
        consumer_kwargs["sasl_mechanism"] = settings.KAFKA_SASL_MECHANISM
        consumer_kwargs["sasl_plain_username"] = settings.KAFKA_SASL_USERNAME
        consumer_kwargs["sasl_plain_password"] = settings.KAFKA_SASL_PASSWORD

    consumer = AIOKafkaConsumer(**consumer_kwargs)
    group_client = AIOKafkaConsumer(
        group_id=settings.KAFKA_CONSUMER_GROUP,
        **consumer_kwargs
    )
    await consumer.start()
    await group_client.start()

    tp0 = TopicPartition(settings.KAFKA_TOPIC, 0)
    tp1 = TopicPartition(settings.KAFKA_TOPIC, 1)

    snapshots = []
    output_path = "backend/scripts/phase2e_capacity_15m_results.json"

    try:
        # Initial baseline sample (Minute 0)
        initial_snap = await sample_state(consumer, group_client, async_session_maker, tp0, tp1)
        snapshots.append(initial_snap)
        print(f"[Minute 0/15] Initialized | Total Lag: {initial_snap['total_lag']} | DB Telemetry: {initial_snap['db_telemetry']} | Fresh Vehicles: {initial_snap['fresh_vehicles_count']}/80")

        # 15 interval samples (60 seconds each)
        for minute in range(1, 16):
            await asyncio.sleep(60.0)
            snap = await sample_state(consumer, group_client, async_session_maker, tp0, tp1)
            
            # Compute rates relative to previous snapshot
            prev = snapshots[-1]
            dt = snap["epoch"] - prev["epoch"]
            prod_delta = snap["total_end_offset"] - prev["total_end_offset"]
            pers_delta = snap["db_telemetry"] - prev["db_telemetry"]
            producer_eps = prod_delta / dt if dt > 0 else 0.0
            persisted_eps = pers_delta / dt if dt > 0 else 0.0

            w0_eps = snap["api_status"].get("workers", {}).get("worker-0", {}).get("metrics", {}).get("messages_persisted_per_sec", 0.0)
            w1_eps = snap["api_status"].get("workers", {}).get("worker-1", {}).get("metrics", {}).get("messages_persisted_per_sec", 0.0)
            lat_w0 = snap["api_status"].get("workers", {}).get("worker-0", {}).get("metrics", {}).get("end_to_end_telemetry_latency_ms", 0.0)
            lat_w1 = snap["api_status"].get("workers", {}).get("worker-1", {}).get("metrics", {}).get("end_to_end_telemetry_latency_ms", 0.0)
            avg_lat = (lat_w0 + lat_w1) / 2.0 if (lat_w0 and lat_w1) else (lat_w0 or lat_w1 or 0.0)

            snap["interval_metrics"] = {
                "minute": minute,
                "dt_seconds": dt,
                "producer_delta": prod_delta,
                "producer_eps": round(producer_eps, 2),
                "persisted_delta": pers_delta,
                "persisted_eps": round(persisted_eps, 2),
                "worker_0_eps": w0_eps,
                "worker_1_eps": w1_eps,
                "avg_latency_ms": round(avg_lat, 2),
            }
            snapshots.append(snap)

            # Persist incrementally so data is never lost
            with open(output_path, "w") as f:
                json.dump({"total_minutes": minute, "snapshots": snapshots}, f, indent=2)

            print(
                f"[Minute {minute:02d}/15] Prod: {producer_eps:.1f} EPS | "
                f"Persisted: {persisted_eps:.1f} EPS (W0: {w0_eps:.1f}, W1: {w1_eps:.1f}) | "
                f"Lag: {snap['total_lag']} (P0: {snap['p0_lag']}, P1: {snap['p1_lag']}) | "
                f"DB Telemetry: +{pers_delta} ({snap['db_telemetry']}) | "
                f"Latency: {avg_lat:.0f}ms | Fresh: {snap['fresh_vehicles_count']}/80"
            )

    finally:
        await consumer.stop()
        await group_client.stop()

    print(f"\n15-Minute Live Capacity Monitoring Complete. Full results saved to {output_path}")


if __name__ == "__main__":
    asyncio.run(main())
