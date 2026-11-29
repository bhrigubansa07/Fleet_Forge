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
from app.modules.telemetry.normalizer import DEFAULT_ASSET_MAPPING


async def run_pre_scale_check():
    results = {}
    
    # 1. Consumer API status
    try:
        req = urllib.request.Request("http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
        with urllib.request.urlopen(req, timeout=5) as res:
            api_status = json.loads(res.read().decode())
    except Exception as e:
        api_status = {"error": str(e)}
    results["api_status"] = api_status

    # 2. Asset Mapping Check
    mapping_count = len(DEFAULT_ASSET_MAPPING)
    unique_assets = len(set(DEFAULT_ASSET_MAPPING.keys()))
    unique_vehicles = len(set(DEFAULT_ASSET_MAPPING.values()))
    results["asset_mappings"] = {
        "count": mapping_count,
        "unique_assets": unique_assets,
        "unique_vehicles": unique_vehicles,
        "is_80_unique": (mapping_count == 80 and unique_assets == 80 and unique_vehicles == 80),
        "baseline_preserved": (
            DEFAULT_ASSET_MAPPING.get("TRUCK_001") == "FF-104" and
            DEFAULT_ASSET_MAPPING.get("TRUCK_002") == "FF-219" and
            DEFAULT_ASSET_MAPPING.get("TRUCK_003") == "FF-302" and
            DEFAULT_ASSET_MAPPING.get("TRUCK_004") == "FF-415" and
            DEFAULT_ASSET_MAPPING.get("TRUCK_005") == "FF-508"
        ),
        "expansion_valid": (
            DEFAULT_ASSET_MAPPING.get("TRUCK_006") == "FF-606" and
            DEFAULT_ASSET_MAPPING.get("TRUCK_080") == "FF-680"
        )
    }

    # 3. Database Check
    async with async_session_maker() as session:
        t_cnt = (await session.execute(text("SELECT COUNT(*) FROM telemetry_events"))).scalar()
        f_cnt = (await session.execute(text("SELECT COUNT(*) FROM fuel_records"))).scalar()
        ty_cnt = (await session.execute(text("SELECT COUNT(*) FROM tyre_records"))).scalar()
        v_cnt = (await session.execute(text("SELECT COUNT(*) FROM vehicles"))).scalar()

        veh_rows = (await session.execute(text("SELECT vehicle_id, registration_number, status, last_telemetry_timestamp FROM vehicles ORDER BY vehicle_id"))).fetchall()
        vehicles = [
            {"id": r[0], "reg": r[1], "status": r[2], "last_ts": r[3].isoformat() if r[3] else None}
            for r in veh_rows
        ]

    results["database"] = {
        "telemetry_events": t_cnt,
        "fuel_records": f_cnt,
        "tyre_records": ty_cnt,
        "registered_vehicles_count": v_cnt,
        "vehicles": vehicles,
    }

    # 4. DLQ check
    dlq_path = os.path.join("backend", "data", "dlq", "telemetry_dlq.jsonl")
    dlq_count = 0
    if os.path.exists(dlq_path):
        with open(dlq_path, "r") as f:
            dlq_count = sum(1 for line in f if line.strip())
    results["dlq_count"] = dlq_count

    # 5. Kafka Offsets & Stream Check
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

    # Probe Kafka with independent group or manual assign
    probe_consumer = AIOKafkaConsumer(**consumer_kwargs)
    group_client = AIOKafkaConsumer(
        group_id=settings.KAFKA_CONSUMER_GROUP,
        **consumer_kwargs
    )
    await probe_consumer.start()
    await group_client.start()
    try:
        tp0 = TopicPartition(settings.KAFKA_TOPIC, 0)
        tp1 = TopicPartition(settings.KAFKA_TOPIC, 1)
        probe_consumer.assign([tp0, tp1])
        
        end_offsets = await probe_consumer.end_offsets([tp0, tp1])
        comm0 = await group_client.committed(tp0)
        comm1 = await group_client.committed(tp1)

        lag0 = end_offsets[tp0] - (comm0 or 0)
        lag1 = end_offsets[tp1] - (comm1 or 0)

        # Sample stream for 5 seconds to identify active assets & timestamps
        for tp in [tp0, tp1]:
            probe_consumer.seek(tp, max(0, end_offsets[tp] - 10))
        
        recent_records = await probe_consumer.getmany(tp0, tp1, timeout_ms=3000, max_records=30)
        assets_seen = set()
        recent_ts = []
        for tp, msgs in recent_records.items():
            for m in msgs:
                try:
                    payload = json.loads(m.value.decode("utf-8"))
                    assets_seen.add(payload.get("asset_id"))
                    recent_ts.append(payload.get("timestamp"))
                except:
                    pass

        results["kafka"] = {
            "p0_end": end_offsets[tp0],
            "p0_committed": comm0,
            "p0_lag": lag0,
            "p1_end": end_offsets[tp1],
            "p1_committed": comm1,
            "p1_lag": lag1,
            "total_lag": lag0 + lag1,
            "active_assets_sampled": sorted(list(assets_seen)),
            "latest_simulator_timestamp": max(recent_ts) if recent_ts else None,
        }
    finally:
        await probe_consumer.stop()
        await group_client.stop()

    with open("backend/scripts/pre_scale_check_results.json", "w") as f:
        json.dump(results, f, indent=2)

    print("Pre-scale check complete. Results saved to backend/scripts/pre_scale_check_results.json")
    print(f"Active workers: {api_status.get('active_workers')} | Total lag: {results['kafka']['total_lag']}")
    print(f"Registered vehicles: {v_cnt} | Asset mappings: {mapping_count}")
    print(f"Sampled active assets: {results['kafka']['active_assets_sampled']}")
    print(f"Latest simulator timestamp: {results['kafka']['latest_simulator_timestamp']}")


if __name__ == "__main__":
    asyncio.run(run_pre_scale_check())
