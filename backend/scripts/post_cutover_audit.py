"""
READ-ONLY Post-Cutover Audit Script for FleetForge.
Queries database, Kafka, and consumer status without making any changes.
"""
import asyncio
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath("backend"))

from dotenv import load_dotenv
load_dotenv("backend/.env")

from aiokafka import AIOKafkaConsumer, TopicPartition
from aiokafka.admin import AIOKafkaAdminClient
from sqlalchemy import text
from app.core.database import async_session_maker, engine
from app.core.config import settings

async def run_audit():
    results = {}

    # --- 1. Reconcile missing fuel record ---
    async with async_session_maker() as session:
        # Check counts
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()
        
        results["db_counts"] = {
            "telemetry_events": t_cnt,
            "fuel_records": f_cnt,
            "tyre_records": ty_cnt,
            "difference_telemetry_vs_fuel": t_cnt - f_cnt,
            "difference_telemetry_vs_tyre": t_cnt - ty_cnt,
        }

        # Find the telemetry event(s) missing from fuel_records
        missing_fuel_query = text("""
            SELECT t.id, t.event_id, t.vehicle_id, t.timestamp, t.fuel_level, t.created_at
            FROM telemetry_events t
            LEFT JOIN fuel_records f ON t.vehicle_id = f.vehicle_id AND t.timestamp = f.timestamp
            WHERE f.id IS NULL
            ORDER BY t.created_at ASC
            LIMIT 10;
        """)
        missing_rows = (await session.execute(missing_fuel_query)).fetchall()
        results["missing_fuel_records"] = [
            {
                "id": str(r[0]),
                "event_id": str(r[1]),
                "vehicle_id": r[2],
                "timestamp": r[3].isoformat() if r[3] else None,
                "fuel_level": r[4],
                "created_at": r[5].isoformat() if r[5] else None,
            }
            for r in missing_rows
        ]

        # Also check if any fuel_records are missing from telemetry_events
        missing_telemetry_query = text("""
            SELECT f.id, f.vehicle_id, f.timestamp, f.created_at
            FROM fuel_records f
            LEFT JOIN telemetry_events t ON f.vehicle_id = t.vehicle_id AND f.timestamp = t.timestamp
            WHERE t.id IS NULL
            LIMIT 10;
        """)
        orphaned_fuel = (await session.execute(missing_telemetry_query)).fetchall()
        results["orphaned_fuel_records"] = [
            {
                "id": str(r[0]),
                "vehicle_id": r[1],
                "timestamp": r[2].isoformat() if r[2] else None,
                "created_at": r[3].isoformat() if r[3] else None,
            }
            for r in orphaned_fuel
        ]

        # Check vehicle coordinates and timestamps
        veh_query = text("""
            SELECT vehicle_id, make, model, current_speed, latitude, longitude, heading, status, last_telemetry_timestamp, updated_at
            FROM vehicles
            ORDER BY vehicle_id;
        """)
        veh_rows = (await session.execute(veh_query)).fetchall()
        results["vehicles"] = [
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

        # --- 2. Database latency profiling ---
        # Measure RTT of simple ping
        t0 = time.perf_counter()
        await session.execute(text("SELECT 1;"))
        ping_latency_ms = (time.perf_counter() - t0) * 1000

        # Measure read query latency
        t0 = time.perf_counter()
        await session.execute(text("SELECT id FROM vehicles LIMIT 5;"))
        read_latency_ms = (time.perf_counter() - t0) * 1000

        results["db_latency_profile"] = {
            "single_query_rtt_ms": round(ping_latency_ms, 2),
            "table_read_rtt_ms": round(read_latency_ms, 2),
        }

    # --- 3. Kafka offsets and lag audit ---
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
    results["kafka"] = {
        "topic": settings.KAFKA_TOPIC,
        "group_id": settings.KAFKA_CONSUMER_GROUP,
        "partition_0": {
            "committed_offset": comm0,
            "latest_end_offset": end_offsets[tp0],
            "lag": lag0,
        },
        "partition_1": {
            "committed_offset": comm1,
            "latest_end_offset": end_offsets[tp1],
            "lag": lag1,
        },
        "total_lag": lag0 + lag1,
    }

    # --- 4. Kafka Admin Client check for active consumer group members ---
    admin = AIOKafkaAdminClient(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
    )
    await admin.start()
    try:
        group_desc = await admin.describe_consumer_groups([settings.KAFKA_CONSUMER_GROUP])
        results["consumer_group_details"] = []
        for g in group_desc:
            results["consumer_group_details"].append({
                "group": g.group,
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
            })
    except Exception as e:
        results["consumer_group_details_error"] = str(e)
    finally:
        await admin.close()

    print(json.dumps(results, indent=2))

if __name__ == "__main__":
    asyncio.run(run_audit())
