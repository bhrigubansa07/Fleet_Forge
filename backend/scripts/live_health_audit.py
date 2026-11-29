"""
STRICTLY READ-ONLY Health Audit Script for FleetForge.
No state mutation, no offset commits, no Kafka writes.
Takes 3 snapshots at 30-second intervals.
"""
import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone
import urllib.request

sys.path.insert(0, os.path.abspath("backend"))

from dotenv import load_dotenv
load_dotenv("backend/.env")

from aiokafka import AIOKafkaConsumer, TopicPartition
from aiokafka.admin import AIOKafkaAdminClient
from sqlalchemy import text
from app.core.database import async_session_maker
from app.core.config import settings

def get_consumer_api_status():
    try:
        req = urllib.request.Request("http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
        with urllib.request.urlopen(req, timeout=5) as res:
            return json.loads(res.read().decode())
    except Exception as e:
        return {"error": str(e)}

async def sample_snapshot(consumer_client, c_group_client, session_maker, tp0, tp1):
    now_utc = datetime.now(timezone.utc)
    
    # 1. Kafka Offsets
    end_offsets = await consumer_client.end_offsets([tp0, tp1])
    comm0 = await c_group_client.committed(tp0)
    comm1 = await c_group_client.committed(tp1)

    lag0 = end_offsets[tp0] - (comm0 or 0)
    lag1 = end_offsets[tp1] - (comm1 or 0)
    total_lag = lag0 + lag1

    # 2. Database Counts & Vehicle Status
    async with session_maker() as session:
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()
        
        veh_stmt = text("""
            SELECT vehicle_id, make, model, current_speed, latitude, longitude, heading, status, last_telemetry_timestamp, updated_at
            FROM vehicles
            ORDER BY vehicle_id;
        """)
        veh_rows = (await session.execute(veh_stmt)).fetchall()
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

    # 3. DLQ File Check
    dlq_path = os.path.join("backend", "data", "dlq", "telemetry_dlq.jsonl")
    dlq_count = 0
    if os.path.exists(dlq_path):
        with open(dlq_path, "r") as f:
            dlq_count = sum(1 for line in f if line.strip())

    # 4. Consumer Status Endpoint
    api_status = get_consumer_api_status()

    return {
        "timestamp": now_utc.isoformat(),
        "kafka": {
            "p0": {"committed": comm0, "end": end_offsets[tp0], "lag": lag0},
            "p1": {"committed": comm1, "end": end_offsets[tp1], "lag": lag1},
            "total_lag": total_lag,
            "total_end_offset": end_offsets[tp0] + end_offsets[tp1],
            "total_committed_offset": (comm0 or 0) + (comm1 or 0),
        },
        "db": {
            "telemetry_events": t_cnt,
            "fuel_records": f_cnt,
            "tyre_records": ty_cnt,
        },
        "vehicles": vehicles,
        "dlq_count": dlq_count,
        "api_status": api_status,
    }

async def run_audit():
    print("=== STARTING READ-ONLY HEALTH AUDIT ===")

    # Group Status & Active Members via Admin Client
    admin = AIOKafkaAdminClient(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
    )
    await admin.start()
    group_summary = {}
    try:
        desc_list = await admin.describe_consumer_groups([settings.KAFKA_CONSUMER_GROUP])
        for g_resp in desc_list:
            for g in getattr(g_resp, "groups", []):
                group_summary = {
                    "group_id": g.group,
                    "state": g.state,
                    "protocol_type": g.protocol_type,
                    "protocol": g.protocol,
                    "members_count": len(g.members),
                    "members": [
                        {
                            "member_id": m.member_id,
                            "client_id": m.client_id,
                            "client_host": m.client_host,
                        }
                        for m in g.members
                    ]
                }
    except Exception as e:
        group_summary["error"] = str(e)
    finally:
        await admin.close()

    print("Consumer Group Details:", json.dumps(group_summary, indent=2))

    # Prepare Read-Only Consumers for Offset Sampling
    tp0 = TopicPartition(settings.KAFKA_TOPIC, 0)
    tp1 = TopicPartition(settings.KAFKA_TOPIC, 1)

    read_consumer = AIOKafkaConsumer(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
        enable_auto_commit=False,
    )
    await read_consumer.start()
    read_consumer.assign([tp0, tp1])

    c_group_consumer = AIOKafkaConsumer(
        group_id=settings.KAFKA_CONSUMER_GROUP,
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
        enable_auto_commit=False,
    )
    await c_group_consumer.start()

    snapshots = []
    
    try:
        # Snapshot 1: t = 0s
        print("\nTaking Snapshot 1 (t = 0s)...")
        s1 = await sample_snapshot(read_consumer, c_group_consumer, async_session_maker, tp0, tp1)
        snapshots.append(s1)
        print(f"  [Snapshot 1] Lag: P0={s1['kafka']['p0']['lag']}, P1={s1['kafka']['p1']['lag']}, Total={s1['kafka']['total_lag']} | DB={s1['db']['telemetry_events']}")

        print("Waiting 30 seconds for Snapshot 2...")
        await asyncio.sleep(30)

        # Snapshot 2: t = 30s
        print("Taking Snapshot 2 (t = 30s)...")
        s2 = await sample_snapshot(read_consumer, c_group_consumer, async_session_maker, tp0, tp1)
        snapshots.append(s2)
        print(f"  [Snapshot 2] Lag: P0={s2['kafka']['p0']['lag']}, P1={s2['kafka']['p1']['lag']}, Total={s2['kafka']['total_lag']} | DB={s2['db']['telemetry_events']}")

        print("Waiting 30 seconds for Snapshot 3...")
        await asyncio.sleep(30)

        # Snapshot 3: t = 60s
        print("Taking Snapshot 3 (t = 60s)...")
        s3 = await sample_snapshot(read_consumer, c_group_consumer, async_session_maker, tp0, tp1)
        snapshots.append(s3)
        print(f"  [Snapshot 3] Lag: P0={s3['kafka']['p0']['lag']}, P1={s3['kafka']['p1']['lag']}, Total={s3['kafka']['total_lag']} | DB={s3['db']['telemetry_events']}")
    finally:
        await c_group_consumer.stop()
        await read_consumer.stop()

    # Calculations
    t1_dt = datetime.fromisoformat(s1["timestamp"])
    t3_dt = datetime.fromisoformat(s3["timestamp"])
    window_sec = (t3_dt - t1_dt).total_seconds()

    # Rates
    produced_events = s3["kafka"]["total_end_offset"] - s1["kafka"]["total_end_offset"]
    producer_rate = round(produced_events / window_sec, 2)

    committed_events = s3["kafka"]["total_committed_offset"] - s1["kafka"]["total_committed_offset"]
    ingestion_rate = round(committed_events / window_sec, 2)

    persisted_events = s3["db"]["telemetry_events"] - s1["db"]["telemetry_events"]
    persistence_rate = round(persisted_events / window_sec, 2)

    net_lag_reduction = s1["kafka"]["total_lag"] - s3["kafka"]["total_lag"]
    drainage_rate = round(net_lag_reduction / window_sec, 2)

    current_lag = s3["kafka"]["total_lag"]
    est_seconds = round(current_lag / drainage_rate, 1) if drainage_rate > 0 else None
    est_minutes = round(est_seconds / 60, 1) if est_seconds else None

    # Synchronization classification
    wall_clock_now = datetime.now(timezone.utc)
    sync_report = []
    for v in s3["vehicles"]:
        vid = v["vehicle_id"]
        ts_str = v["last_telemetry_timestamp"]
        ts_dt = datetime.fromisoformat(ts_str) if ts_str else None
        
        # Age relative to wall clock
        age_seconds = round((wall_clock_now - ts_dt).total_seconds(), 1) if ts_dt else None
        
        # Synchronized if within 120 seconds of wall clock, else historical replay
        is_synchronized = age_seconds is not None and age_seconds <= 120
        status_category = "SYNCHRONIZED (Real-Time)" if is_synchronized else "REPLAYING (Historical Catch-Up)"
        
        sync_report.append({
            "vehicle_id": vid,
            "make": v["make"],
            "model": v["model"],
            "speed": v["current_speed"],
            "latitude": v["latitude"],
            "longitude": v["longitude"],
            "heading": v["heading"],
            "vehicle_status": v["status"],
            "last_telemetry_timestamp": ts_str,
            "seconds_behind_wall_clock": age_seconds,
            "sync_category": status_category,
        })

    # Overall Health Assessment
    errors_detected = []
    api_status = s3["api_status"]
    if api_status.get("error"):
        errors_detected.append(f"API status error: {api_status['error']}")
    if api_status.get("last_error"):
        errors_detected.append(f"Consumer reported last_error: {api_status['last_error']}")
    if api_status.get("messages_failed", 0) > 0:
        errors_detected.append(f"Messages failed count: {api_status['messages_failed']}")
    if s3["dlq_count"] > 0:
        errors_detected.append(f"DLQ contains {s3['dlq_count']} entries")
    if group_summary.get("members_count") != 1:
        errors_detected.append(f"Unexpected member count: {group_summary.get('members_count')}")
    if drainage_rate <= 0:
        errors_detected.append(f"Lag is not decreasing (drainage rate: {drainage_rate})")

    if not errors_detected:
        overall_assessment = "PASS"
    elif drainage_rate <= 0:
        overall_assessment = "FAIL"
    else:
        overall_assessment = "WARNING"

    final_payload = {
        "assessment": overall_assessment,
        "group_summary": group_summary,
        "window_duration_seconds": window_sec,
        "snapshots": {
            "snapshot_1": s1,
            "snapshot_2": s2,
            "snapshot_3": s3,
        },
        "lag_analysis": {
            "start_lag": s1["kafka"]["total_lag"],
            "middle_lag": s2["kafka"]["total_lag"],
            "end_lag": s3["kafka"]["total_lag"],
            "net_lag_reduction": net_lag_reduction,
            "partition_0_lag_change": f"{s1['kafka']['p0']['lag']} -> {s3['kafka']['p0']['lag']} ({s1['kafka']['p0']['lag'] - s3['kafka']['p0']['lag']} reduced)",
            "partition_1_lag_change": f"{s1['kafka']['p1']['lag']} -> {s3['kafka']['p1']['lag']} ({s1['kafka']['p1']['lag'] - s3['kafka']['p1']['lag']} reduced)",
        },
        "throughput_analysis": {
            "producer_rate_eps": producer_rate,
            "ingestion_rate_eps": ingestion_rate,
            "persistence_rate_eps": persistence_rate,
            "net_drainage_rate_eps": drainage_rate,
        },
        "estimated_time_to_zero_lag": {
            "current_remaining_lag": current_lag,
            "estimated_seconds": est_seconds,
            "estimated_minutes": est_minutes,
        },
        "vehicle_synchronization": sync_report,
        "health_checks": {
            "consumer_running": api_status.get("running"),
            "consumer_configured": api_status.get("configured"),
            "consumer_last_error": api_status.get("last_error"),
            "consumer_messages_failed": api_status.get("messages_failed"),
            "dlq_entries_count": s3["dlq_count"],
            "errors_detected": errors_detected,
        }
    }

    out_file = os.path.join("backend", "scripts", "live_health_audit_results.json")
    with open(out_file, "w") as f:
        json.dump(final_payload, f, indent=2)

    print("\n=== FINAL HEALTH AUDIT RESULTS ===")
    print(json.dumps({
        "assessment": overall_assessment,
        "lag_start": s1["kafka"]["total_lag"],
        "lag_end": s3["kafka"]["total_lag"],
        "net_lag_reduction": net_lag_reduction,
        "producer_rate_eps": producer_rate,
        "persistence_rate_eps": persistence_rate,
        "net_drainage_rate_eps": drainage_rate,
        "remaining_lag": current_lag,
        "estimated_minutes_to_zero": est_minutes,
        "errors": errors_detected,
    }, indent=2))

if __name__ == "__main__":
    asyncio.run(run_audit())
