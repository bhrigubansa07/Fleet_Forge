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
from aiokafka.admin import AIOKafkaAdminClient
from sqlalchemy import text
from app.core.database import async_session_maker
from app.core.config import settings
from app.modules.telemetry.normalizer import DEFAULT_ASSET_MAPPING


async def run_audit():
    audit_report = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "kafka_topic": settings.KAFKA_TOPIC,
        "consumer_group": settings.KAFKA_CONSUMER_GROUP,
    }

    # 1. Database Vehicles Table Audit
    print("Auditing Supabase PostgreSQL vehicles table...")
    async with async_session_maker() as session:
        v_total = (await session.execute(text("SELECT COUNT(*) FROM vehicles"))).scalar()
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()

        veh_rows = (await session.execute(text("""
            SELECT vehicle_id, registration_number, make, model, status, current_speed, latitude, longitude, heading, last_telemetry_timestamp
            FROM vehicles
            ORDER BY vehicle_id
        """))).fetchall()

        # Telemetry events distribution by vehicle_id
        veh_telemetry_dist = (await session.execute(text("""
            SELECT vehicle_id, COUNT(*) as cnt, MIN(timestamp) as min_ts, MAX(timestamp) as max_ts
            FROM telemetry_events
            GROUP BY vehicle_id
            ORDER BY vehicle_id
        """))).fetchall()

        # Check for duplicate telemetry timestamps per vehicle in recent events
        dup_check = (await session.execute(text("""
            SELECT vehicle_id, timestamp, COUNT(*)
            FROM telemetry_events
            GROUP BY vehicle_id, timestamp
            HAVING COUNT(*) > 1
            LIMIT 10
        """))).fetchall()

        # Database pool connections active
        active_conns = (await session.execute(text("""
            SELECT count(*) 
            FROM pg_stat_activity 
            WHERE usename = 'postgres.afrjhjimrmsmillnuoit' AND state = 'active'
        """))).scalar()

    vehicles = []
    vehicles_with_telemetry = []
    vehicles_without_telemetry = []

    for r in veh_rows:
        v_info = {
            "vehicle_id": r[0],
            "registration": r[1],
            "make": r[2],
            "model": r[3],
            "status": r[4],
            "speed": r[5],
            "lat": r[6],
            "lon": r[7],
            "heading": r[8],
            "last_ts": r[9].isoformat() if r[9] else None,
        }
        vehicles.append(v_info)
        if r[9]:
            vehicles_with_telemetry.append(r[0])
        else:
            vehicles_without_telemetry.append(r[0])

    telemetry_dist = {
        r[0]: {
            "count": r[1],
            "min_ts": r[2].isoformat() if r[2] else None,
            "max_ts": r[3].isoformat() if r[3] else None,
        }
        for r in veh_telemetry_dist
    }

    audit_report["database"] = {
        "total_vehicles_registered": v_total,
        "vehicles_with_telemetry_count": len(vehicles_with_telemetry),
        "vehicles_without_telemetry_count": len(vehicles_without_telemetry),
        "vehicles_with_telemetry": vehicles_with_telemetry,
        "vehicles_without_telemetry": vehicles_without_telemetry,
        "total_telemetry_events": t_cnt,
        "total_fuel_records": f_cnt,
        "total_tyre_records": ty_cnt,
        "telemetry_per_vehicle": telemetry_dist,
        "duplicates_detected": len(dup_check),
        "active_pg_connections": active_conns,
    }

    # 2. DLQ Audit
    dlq_path = os.path.join("backend", "data", "dlq", "telemetry_dlq.jsonl")
    dlq_entries = []
    if os.path.exists(dlq_path):
        with open(dlq_path, "r") as f:
            for line in f:
                if line.strip():
                    try:
                        dlq_entries.append(json.loads(line))
                    except:
                        pass
    audit_report["dlq"] = {
        "count": len(dlq_entries),
        "entries": dlq_entries,
    }

    # 3. Kafka Stream & Offsets Audit (Read-only via AdminClient & Anonymous Consumer)
    print("Auditing Kafka offsets and inspecting stream without consumer group...")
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

    admin_client = AIOKafkaAdminClient(
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        security_protocol=settings.KAFKA_SECURITY_PROTOCOL,
        sasl_mechanism=settings.KAFKA_SASL_MECHANISM,
        sasl_plain_username=settings.KAFKA_SASL_USERNAME,
        sasl_plain_password=settings.KAFKA_SASL_PASSWORD,
    )
    # Anonymous consumer: group_id=None so it cannot join or affect consumer groups!
    anon_consumer = AIOKafkaConsumer(**consumer_kwargs)

    await admin_client.start()
    await anon_consumer.start()
    try:
        tp0 = TopicPartition(settings.KAFKA_TOPIC, 0)
        tp1 = TopicPartition(settings.KAFKA_TOPIC, 1)

        # Committed offsets for fleetforge_backend
        group_offsets = await admin_client.list_consumer_group_offsets(settings.KAFKA_CONSUMER_GROUP)
        comm0_meta = group_offsets.get(tp0)
        comm1_meta = group_offsets.get(tp1)
        comm0 = comm0_meta.offset if comm0_meta is not None else 0
        comm1 = comm1_meta.offset if comm1_meta is not None else 0

        end_offsets = await anon_consumer.end_offsets([tp0, tp1])
        lag0 = end_offsets[tp0] - (comm0 if comm0 is not None else 0)
        lag1 = end_offsets[tp1] - (comm1 if comm1 is not None else 0)

        # Sample recent messages across both partitions (last 100 messages per partition)
        anon_consumer.assign([tp0, tp1])
        for tp in [tp0, tp1]:
            anon_consumer.seek(tp, max(0, end_offsets[tp] - 100))

        records = await anon_consumer.getmany(tp0, tp1, timeout_ms=4000, max_records=200)

        assets_seen = set()
        keys_seen = set()
        partition_assets = {0: set(), 1: set()}
        timestamps = []
        mapping_failures = []
        sample_messages = []

        for tp, msgs in records.items():
            for m in msgs:
                try:
                    payload = json.loads(m.value.decode("utf-8"))
                    asset_id = payload.get("asset_id") or payload.get("vehicle_id")
                    assets_seen.add(asset_id)
                    partition_assets[tp.partition].add(asset_id)
                    key_str = m.key.decode("utf-8") if m.key else None
                    keys_seen.add(key_str)
                    ts = payload.get("timestamp")
                    if ts:
                        timestamps.append(ts)

                    # Check mapping
                    mapped_id = DEFAULT_ASSET_MAPPING.get(asset_id)
                    if not mapped_id:
                        mapping_failures.append({"asset_id": asset_id, "offset": m.offset, "partition": tp.partition})

                    if len(sample_messages) < 10:
                        sample_messages.append({
                            "partition": tp.partition,
                            "offset": m.offset,
                            "key": key_str,
                            "asset_id": asset_id,
                            "mapped_vehicle_id": mapped_id,
                            "timestamp": ts,
                            "speed": payload.get("speed_kmh"),
                            "gps": payload.get("gps"),
                            "fuel": payload.get("fuel_level_pct"),
                            "tyre_front": payload.get("tyre_pressure_front_psi"),
                        })
                except Exception as e:
                    pass

        # Measure current stream publication rate over 10 seconds
        t_start = time.time()
        end_start = await anon_consumer.end_offsets([tp0, tp1])
        await asyncio.sleep(10.0)
        end_stop = await anon_consumer.end_offsets([tp0, tp1])
        dt = time.time() - t_start

        rate_p0 = (end_stop[tp0] - end_start[tp0]) / dt
        rate_p1 = (end_stop[tp1] - end_start[tp1]) / dt
        total_producer_rate = rate_p0 + rate_p1

        audit_report["kafka"] = {
            "p0_end": end_offsets[tp0],
            "p0_committed": comm0,
            "p0_lag": lag0,
            "p1_end": end_offsets[tp1],
            "p1_committed": comm1,
            "p1_lag": lag1,
            "total_lag": lag0 + lag1,
            "producer_rate_p0_eps": round(rate_p0, 2),
            "producer_rate_p1_eps": round(rate_p1, 2),
            "total_producer_eps": round(total_producer_rate, 2),
            "distinct_assets_in_stream": sorted(list(assets_seen)),
            "distinct_assets_count": len(assets_seen),
            "partition_0_assets": sorted(list(partition_assets[0])),
            "partition_1_assets": sorted(list(partition_assets[1])),
            "distinct_keys": sorted(list(keys_seen)),
            "keys_match_asset_ids": (assets_seen == keys_seen),
            "mapping_failures_count": len(mapping_failures),
            "latest_stream_timestamp": max(timestamps) if timestamps else None,
            "sample_records": sample_messages,
        }
    finally:
        await admin_client.close()
        await anon_consumer.stop()

    # 4. Fetch live consumer API status
    import urllib.request
    try:
        req = urllib.request.Request("http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
        with urllib.request.urlopen(req, timeout=5) as res:
            audit_report["consumer_api_status"] = json.loads(res.read().decode())
    except Exception as e:
        audit_report["consumer_api_status"] = {"error": str(e)}

    # Save complete audit report
    out_file = "backend/scripts/phase2f_audit_results.json"
    with open(out_file, "w") as f:
        json.dump(audit_report, f, indent=2)

    print(f"\nAudit complete! Saved to {out_file}")
    print(f"Registered vehicles: {v_total}")
    print(f"Vehicles receiving telemetry in DB: {len(vehicles_with_telemetry)}/80")
    print(f"Distinct assets observed in Kafka stream: {len(assets_seen)} -> {sorted(list(assets_seen))}")
    print(f"Producer rate: {total_producer_rate:.2f} EPS (P0: {rate_p0:.2f}, P1: {rate_p1:.2f})")
    print(f"Total Kafka lag: {lag0 + lag1} (P0: {lag0}, P1: {lag1})")
    print(f"Total Telemetry: {t_cnt} | Fuel: {f_cnt} | Tyre: {ty_cnt}")
    print(f"DLQ count: {len(dlq_entries)}")


if __name__ == "__main__":
    asyncio.run(run_audit())
