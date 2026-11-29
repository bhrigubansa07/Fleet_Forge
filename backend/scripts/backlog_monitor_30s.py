"""
READ-ONLY Backlog Monitor Script for FleetForge.
Samples Kafka offsets, consumer metrics, and vehicle state at 30-second intervals.
"""
import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone

sys.path.insert(0, os.path.abspath("backend"))

from dotenv import load_dotenv
load_dotenv("backend/.env")

from aiokafka import AIOKafkaConsumer, TopicPartition
from sqlalchemy import text
from app.core.database import async_session_maker
from app.core.config import settings
import urllib.request

def fetch_consumer_status():
    try:
        req = urllib.request.Request("http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
        with urllib.request.urlopen(req, timeout=5) as response:
            return json.loads(response.read().decode())
    except Exception as e:
        return {"error": str(e)}

async def sample_state():
    # 1. Kafka Offsets
    consumer = AIOKafkaConsumer(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
        enable_auto_commit=False,
    )
    await consumer.start()
    tp0 = TopicPartition(settings.KAFKA_TOPIC, 0)
    tp1 = TopicPartition(settings.KAFKA_TOPIC, 1)
    consumer.assign([tp0, tp1])
    end_offsets = await consumer.end_offsets([tp0, tp1])

    c_group = AIOKafkaConsumer(
        group_id=settings.KAFKA_CONSUMER_GROUP,
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
        enable_auto_commit=False,
    )
    await c_group.start()
    comm0 = await c_group.committed(tp0)
    comm1 = await c_group.committed(tp1)
    await c_group.stop()
    await consumer.stop()

    lag0 = end_offsets[tp0] - (comm0 or 0)
    lag1 = end_offsets[tp1] - (comm1 or 0)

    # 2. Database state
    async with async_session_maker() as session:
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()
        
        veh_query = text("""
            SELECT vehicle_id, make, model, current_speed, latitude, longitude, heading, status, last_telemetry_timestamp, updated_at
            FROM vehicles
            ORDER BY vehicle_id;
        """)
        veh_rows = (await session.execute(veh_query)).fetchall()
        vehicles = [
            {
                "vehicle_id": r[0],
                "make": r[1],
                "model": r[2],
                "current_speed": r[3],
                "latitude": r[4],
                "longitude": r[5],
                "heading": r[6],
                "status": r[7],
                "last_telemetry_timestamp": r[8].isoformat() if r[8] else None,
                "updated_at": r[9].isoformat() if r[9] else None,
            }
            for r in veh_rows
        ]

    # 3. DLQ File
    dlq_path = os.path.join("backend", "data", "dlq", "telemetry_dlq.jsonl")
    dlq_lines = 0
    if os.path.exists(dlq_path):
        with open(dlq_path, "r") as f:
            dlq_lines = sum(1 for line in f if line.strip())

    # 4. Consumer Status API
    status = fetch_consumer_status()

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "kafka": {
            "p0": {"committed": comm0, "end": end_offsets[tp0], "lag": lag0},
            "p1": {"committed": comm1, "end": end_offsets[tp1], "lag": lag1},
            "total_lag": lag0 + lag1,
            "total_end_offset": end_offsets[tp0] + end_offsets[tp1],
            "total_committed_offset": (comm0 or 0) + (comm1 or 0),
        },
        "db": {
            "telemetry_events": t_cnt,
            "fuel_records": f_cnt,
            "tyre_records": ty_cnt,
        },
        "vehicles": vehicles,
        "dlq_count": dlq_lines,
        "consumer_status": status,
    }

async def main():
    print("=== STARTING 30-SECOND INTERVAL BACKLOG MONITOR ===")
    snapshots = []
    
    # Sample 0 (t = 0s)
    print("Sampling Snapshot 1 (t = 0s)...")
    s0 = await sample_state()
    snapshots.append(s0)
    print(f"  t=0s: Total Lag = {s0['kafka']['total_lag']} (P0: {s0['kafka']['p0']['lag']}, P1: {s0['kafka']['p1']['lag']}) | DB Telemetry = {s0['db']['telemetry_events']}")
    
    # Wait 30 seconds
    print("Sleeping 30 seconds...")
    await asyncio.sleep(30)
    
    # Sample 1 (t = 30s)
    print("Sampling Snapshot 2 (t = 30s)...")
    s1 = await sample_state()
    snapshots.append(s1)
    print(f"  t=30s: Total Lag = {s1['kafka']['total_lag']} (P0: {s1['kafka']['p0']['lag']}, P1: {s1['kafka']['p1']['lag']}) | DB Telemetry = {s1['db']['telemetry_events']}")
    
    # Wait 30 seconds
    print("Sleeping 30 seconds...")
    await asyncio.sleep(30)
    
    # Sample 2 (t = 60s)
    print("Sampling Snapshot 3 (t = 60s)...")
    s2 = await sample_state()
    snapshots.append(s2)
    print(f"  t=60s: Total Lag = {s2['kafka']['total_lag']} (P0: {s2['kafka']['p0']['lag']}, P1: {s2['kafka']['p1']['lag']}) | DB Telemetry = {s2['db']['telemetry_events']}")

    # Calculations
    t0_dt = datetime.fromisoformat(s0["timestamp"])
    t2_dt = datetime.fromisoformat(s2["timestamp"])
    total_duration_sec = (t2_dt - t0_dt).total_seconds()

    # Records produced (end offset delta)
    produced_events = s2["kafka"]["total_end_offset"] - s0["kafka"]["total_end_offset"]
    producer_rate = round(produced_events / total_duration_sec, 2)

    # Records consumed/committed
    committed_delta = s2["kafka"]["total_committed_offset"] - s0["kafka"]["total_committed_offset"]
    consumed_rate = round(committed_delta / total_duration_sec, 2)

    # Records persisted in DB
    persisted_delta = s2["db"]["telemetry_events"] - s0["db"]["telemetry_events"]
    persisted_rate = round(persisted_delta / total_duration_sec, 2)

    # Net lag reduction
    lag_reduction = s0["kafka"]["total_lag"] - s2["kafka"]["total_lag"]
    drainage_rate = round(lag_reduction / total_duration_sec, 2)

    current_lag = s2["kafka"]["total_lag"]
    est_seconds_remaining = round(current_lag / drainage_rate, 1) if drainage_rate > 0 else None
    est_minutes_remaining = round(est_seconds_remaining / 60, 1) if est_seconds_remaining else None

    # Staleness check
    # Check max timestamp across all vehicles
    vehicle_timestamps = []
    for v in s2["vehicles"]:
        if v["last_telemetry_timestamp"]:
            ts = datetime.fromisoformat(v["last_telemetry_timestamp"])
            vehicle_timestamps.append((v["vehicle_id"], ts))
    
    max_ts = max(t for _, t in vehicle_timestamps) if vehicle_timestamps else None
    staleness_report = []
    for vid, ts in vehicle_timestamps:
        diff_from_max = (max_ts - ts).total_seconds() if max_ts else 0
        staleness_report.append({
            "vehicle_id": vid,
            "last_ts": ts.isoformat(),
            "lag_behind_latest_stream_sec": round(diff_from_max, 1),
            "is_stale_stream": diff_from_max > 3600, # more than 1 hr behind stream leader
        })

    summary = {
        "snapshots": snapshots,
        "analysis": {
            "duration_sec": total_duration_sec,
            "lag_start": s0["kafka"]["total_lag"],
            "lag_middle": s1["kafka"]["total_lag"],
            "lag_end": s2["kafka"]["total_lag"],
            "net_lag_reduction": lag_reduction,
            "produced_events": produced_events,
            "producer_rate_eps": producer_rate,
            "committed_events": committed_delta,
            "consumed_rate_eps": consumed_rate,
            "persisted_events": persisted_delta,
            "persisted_rate_eps": persisted_rate,
            "net_drainage_rate_eps": drainage_rate,
            "current_remaining_lag": current_lag,
            "estimated_drainage_time_seconds": est_seconds_remaining,
            "estimated_drainage_time_minutes": est_minutes_remaining,
            "staleness_report": staleness_report,
        }
    }

    output_path = os.path.join("backend", "scripts", "backlog_monitor_results.json")
    with open(output_path, "w") as f:
        json.dump(summary, f, indent=2)

    print("\n=== SUMMARY RESULTS ===")
    print(json.dumps(summary["analysis"], indent=2))

if __name__ == "__main__":
    asyncio.run(main())
