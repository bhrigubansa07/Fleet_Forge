import asyncio
import json
import os
import time
from datetime import datetime, timezone
from typing import Dict, Any, List

from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

import httpx
from sqlalchemy import text
from aiokafka import AIOKafkaConsumer, TopicPartition

from app.core.config import settings
from app.core.database import async_session_maker, engine


async def collect_snapshot(client: httpx.AsyncClient, kafka_consumer: AIOKafkaConsumer, session) -> Dict[str, Any]:
    t_snap = datetime.now(timezone.utc)
    
    # 1. Consumer status API
    try:
        r = await client.get("http://127.0.0.1:8000/api/v1/telemetry/consumer/status", timeout=5.0)
        status_data = r.json()
    except Exception as e:
        status_data = {"error": str(e)}

    # 2. Kafka partition end offsets & lag
    tps = [TopicPartition(settings.KAFKA_TOPIC, 0), TopicPartition(settings.KAFKA_TOPIC, 1)]
    end_offsets = await kafka_consumer.end_offsets(tps)
    committed_offsets = {}
    lag_per_tp = {}
    total_lag = 0
    for tp in tps:
        comm = await kafka_consumer.committed(tp)
        committed_offsets[tp.partition] = comm
        eff_comm = comm if comm is not None else 0
        lag = max(0, end_offsets[tp] - eff_comm)
        lag_per_tp[tp.partition] = lag
        total_lag += lag

    # 3. DB table counts
    tables = ["telemetry_events", "fuel_records", "tyre_records", "fuel_theft_alerts", "refuelling_events", "tyre_alerts"]
    db_counts = {}
    for tbl in tables:
        res = await session.execute(text(f"SELECT COUNT(*) FROM {tbl};"))
        db_counts[tbl] = res.scalar()

    # 4. Vehicles state
    r_veh = await session.execute(text("""
        SELECT vehicle_id, current_speed, latitude, longitude, heading, status, last_telemetry_timestamp
        FROM vehicles
        ORDER BY vehicle_id;
    """))
    vehicles = [
        {
            "id": row.vehicle_id,
            "speed": row.current_speed,
            "lat": row.latitude,
            "lon": row.longitude,
            "heading": row.heading,
            "status": row.status,
            "last_ts": row.last_telemetry_timestamp.isoformat() if row.last_telemetry_timestamp else None,
        }
        for row in r_veh.fetchall()
    ]

    # 5. DLQ API
    try:
        r_dlq = await client.get("http://127.0.0.1:8000/api/v1/telemetry/dlq", timeout=5.0)
        dlq_records = r_dlq.json()
    except Exception:
        dlq_records = []

    return {
        "timestamp": t_snap.isoformat(),
        "status": status_data,
        "committed_offsets": committed_offsets,
        "end_offsets": {tp.partition: end_offsets[tp] for tp in tps},
        "lag": lag_per_tp,
        "total_lag": total_lag,
        "db_counts": db_counts,
        "vehicles": vehicles,
        "dlq_count": len(dlq_records),
    }


async def run_60s_validation():
    consumer_kwargs = {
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

    kafka_consumer = AIOKafkaConsumer(settings.KAFKA_TOPIC, **consumer_kwargs)
    await kafka_consumer.start()

    snapshots: List[Dict[str, Any]] = []

    try:
        async with httpx.AsyncClient() as client:
            async with async_session_maker() as session:
                print("=================================================================")
                print("FLEETFORGE PHASE 5: CONTROLLED 60-SECOND LIVE INGESTION MONITOR")
                print("=================================================================")
                print("Starting 60-second observation window with 10-second sampling intervals...\n")

                for i in range(7):  # 0s, 10s, 20s, 30s, 40s, 50s, 60s
                    t0 = time.time()
                    snap = await collect_snapshot(client, kafka_consumer, session)
                    snapshots.append(snap)

                    sec = i * 10
                    p0_comm = snap["committed_offsets"].get(0)
                    p1_comm = snap["committed_offsets"].get(1)
                    p0_lag = snap["lag"].get(0, 0)
                    p1_lag = snap["lag"].get(1, 0)
                    total_lag = snap["total_lag"]
                    metrics = snap["status"].get("metrics", {})
                    p0_consumed = metrics.get("partition_records_consumed", {}).get("fleetforge_vehicle_telemetry-0", 0)
                    p1_consumed = metrics.get("partition_records_consumed", {}).get("fleetforge_vehicle_telemetry-1", 0)
                    eps_persisted = metrics.get("messages_persisted_per_sec", 0.0)
                    eps_consumed = metrics.get("messages_consumed_per_sec", 0.0)
                    db_telem = snap["db_counts"].get("telemetry_events", 0)
                    db_fuel = snap["db_counts"].get("fuel_records", 0)
                    db_tyres = snap["db_counts"].get("tyre_records", 0)

                    print(f"[{sec:02d}s] Lag: Total={total_lag} (P0={p0_lag}, P1={p1_lag}) | "
                          f"Committed: (P0={p0_comm}, P1={p1_comm}) | "
                          f"Consumed: (P0={p0_consumed}, P1={p1_consumed}) | "
                          f"Rates: {eps_persisted} pers/s, {eps_consumed} cons/s | "
                          f"DB Rows: telem={db_telem}, fuel={db_fuel}, tyres={db_tyres}")

                    if i < 6:
                        sleep_time = max(0.1, 10.0 - (time.time() - t0))
                        await asyncio.sleep(sleep_time)

    finally:
        await kafka_consumer.stop()
        await engine.dispose()

    # Save snapshots JSON
    out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validation_60s_snapshots.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(snapshots, f, indent=2)
    print(f"\nDetailed 60s validation telemetry snapshots saved to: {out_path}")


if __name__ == "__main__":
    asyncio.run(run_60s_validation())
