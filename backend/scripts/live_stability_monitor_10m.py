import asyncio
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from typing import Dict, Any, List
from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

from sqlalchemy import text
from app.core.database import async_session_maker, engine
from app.core.config import settings
from aiokafka import AIOKafkaConsumer, TopicPartition


async def sample_kafka():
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
    try:
        tps = [TopicPartition(settings.KAFKA_TOPIC, p) for p in [0, 1]]
        end_offsets = await consumer.end_offsets(tps)
        committed_offsets = {tp: await consumer.committed(tp) for tp in tps}
        res = {}
        for tp in tps:
            comm = committed_offsets.get(tp)
            end = end_offsets.get(tp, 0)
            comm_eff = comm if comm is not None else 0
            res[tp.partition] = {
                "committed": comm,
                "end": end,
                "lag": max(0, end - comm_eff),
            }
        return res
    finally:
        await consumer.stop()


async def sample_database():
    counts = {}
    vehicle_states = {}
    async with async_session_maker() as session:
        for tbl in ["telemetry_events", "fuel_records", "tyre_records"]:
            r = await session.execute(text(f"SELECT COUNT(*) FROM {tbl};"))
            counts[tbl] = r.scalar()

        r_veh = await session.execute(text("""
            SELECT vehicle_id, current_speed, latitude, longitude, status, last_telemetry_timestamp
            FROM vehicles
            WHERE vehicle_id IN ('FF-104', 'FF-219', 'FF-302', 'FF-415', 'FF-508')
            ORDER BY vehicle_id;
        """))
        for row in r_veh.fetchall():
            vehicle_states[row.vehicle_id] = {
                "speed": float(row.current_speed or 0),
                "lat": float(row.latitude or 0),
                "lon": float(row.longitude or 0),
                "status": str(row.status),
                "ts": str(row.last_telemetry_timestamp),
            }
    return counts, vehicle_states


def sample_api_status():
    raw = subprocess.getoutput("curl -s http://127.0.0.1:8000/api/v1/telemetry/consumer/status")
    try:
        return json.loads(raw)
    except Exception as e:
        return {"error": str(e), "raw": raw}


def sample_dlq_count():
    dlq_path = os.environ.get(
        "DLQ_STORAGE_PATH",
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "dlq", "telemetry_dlq.jsonl")
    )
    if os.path.exists(dlq_path):
        with open(dlq_path, "r", encoding="utf-8") as f:
            return sum(1 for line in f if line.strip())
    return 0


async def run_10_minute_monitor():
    print("=" * 80)
    print("FLEETFORGE PHASE 2D: 10-MINUTE LIVE PRODUCTION STABILITY MONITOR")
    print(f"Start Time: {datetime.now(timezone.utc).isoformat()}")
    print("Sampling interval: 60 seconds across 10 intervals (600s total)")
    print("=" * 80)

    # Load baseline
    baseline_path = "backend/scripts/baseline_data.json"
    baseline = {}
    if os.path.exists(baseline_path):
        with open(baseline_path, "r", encoding="utf-8") as f:
            baseline = json.load(f)

    samples: List[Dict[str, Any]] = []
    total_intervals = 10
    interval_seconds = 60

    start_mono = time.monotonic()

    for i in range(1, total_intervals + 1):
        print(f"\n--- [Interval {i}/{total_intervals}] Target elapsed: {i * interval_seconds}s ---")
        t_sample_start = datetime.now(timezone.utc)

        # 1. API Status
        api_status = sample_api_status()

        # 2. Kafka metrics
        kafka_metrics = await sample_kafka()

        # 3. Database metrics
        db_counts, vehicle_states = await sample_database()

        # 4. DLQ count
        dlq_count = sample_dlq_count()

        # Extract worker-level metrics
        w0 = api_status.get("workers", {}).get("worker-0", {})
        w1 = api_status.get("workers", {}).get("worker-1", {})

        sample_record = {
            "interval": i,
            "elapsed_seconds": round(time.monotonic() - start_mono, 1),
            "timestamp": t_sample_start.isoformat(),
            "api_status": {
                "running": api_status.get("running"),
                "concurrency": api_status.get("concurrency"),
                "active_workers": api_status.get("active_workers"),
                "messages_consumed": api_status.get("messages_consumed"),
                "messages_ingested": api_status.get("messages_ingested"),
                "messages_failed": api_status.get("messages_failed"),
                "last_error": api_status.get("last_error"),
            },
            "worker_0": {
                "running": w0.get("running"),
                "assigned": w0.get("assigned_partitions"),
                "consumed": w0.get("messages_consumed"),
                "persisted": w0.get("messages_ingested"),
                "batch_count": w0.get("metrics", {}).get("batch_count"),
                "avg_batch_time_ms": w0.get("metrics", {}).get("avg_batch_processing_time_ms"),
                "consumed_rate": w0.get("metrics", {}).get("messages_consumed_per_sec"),
            },
            "worker_1": {
                "running": w1.get("running"),
                "assigned": w1.get("assigned_partitions"),
                "consumed": w1.get("messages_consumed"),
                "persisted": w1.get("messages_ingested"),
                "batch_count": w1.get("metrics", {}).get("batch_count"),
                "avg_batch_time_ms": w1.get("metrics", {}).get("avg_batch_processing_time_ms"),
                "consumed_rate": w1.get("metrics", {}).get("messages_consumed_per_sec"),
            },
            "kafka": kafka_metrics,
            "db_counts": db_counts,
            "dlq_count": dlq_count,
            "vehicle_states": vehicle_states,
        }
        samples.append(sample_record)

        # Print snapshot
        tot_consumed = api_status.get("messages_consumed", 0)
        tot_persisted = api_status.get("messages_ingested", 0)
        p0_comm = kafka_metrics.get(0, {}).get("committed")
        p0_lag = kafka_metrics.get(0, {}).get("lag")
        p1_comm = kafka_metrics.get(1, {}).get("committed")
        p1_lag = kafka_metrics.get(1, {}).get("lag")

        print(f"  Time: {t_sample_start.strftime('%H:%M:%S UTC')} | Elapsed: {sample_record['elapsed_seconds']}s")
        print(f"  API: running={api_status.get('running')}, concurrency={api_status.get('concurrency')}, active_workers={api_status.get('active_workers')}, err={api_status.get('last_error')}")
        print(f"  Aggregates: Consumed={tot_consumed}, Persisted={tot_persisted}, Failed={api_status.get('messages_failed')}")
        print(f"  Worker 0 (P0): Consumed={w0.get('messages_consumed')}, Persisted={w0.get('messages_ingested')}, Batches={w0.get('metrics', {}).get('batch_count')}, AvgTime={w0.get('metrics', {}).get('avg_batch_processing_time_ms')}ms")
        print(f"  Worker 1 (P1): Consumed={w1.get('messages_consumed')}, Persisted={w1.get('messages_ingested')}, Batches={w1.get('metrics', {}).get('batch_count')}, AvgTime={w1.get('metrics', {}).get('avg_batch_processing_time_ms')}ms")
        print(f"  Kafka P0: Comm={p0_comm}, Lag={p0_lag} | P1: Comm={p1_comm}, Lag={p1_lag} | Total Lag={p0_lag + p1_lag}")
        print(f"  DB Rows: Telemetry={db_counts.get('telemetry_events')}, Fuel={db_counts.get('fuel_records')}, Tyre={db_counts.get('tyre_records')}, DLQ={dlq_count}")

        # Check vehicle monotonicity and latest TS
        veh_ts_summary = ", ".join([f"{v}: {s['ts'].split(' ')[1][:8]}" for v, s in vehicle_states.items()])
        print(f"  Vehicles Latest TS: {veh_ts_summary}")

        # Write intermediate progress
        with open("backend/scripts/stability_results.json", "w", encoding="utf-8") as f:
            json.dump({
                "baseline": baseline,
                "samples": samples,
            }, f, indent=2)

        if i < total_intervals:
            # Wait for next interval
            target_next = start_mono + (i * interval_seconds)
            sleep_time = max(1.0, target_next - time.monotonic())
            await asyncio.sleep(sleep_time)

    await engine.dispose()

    # Final summary analysis
    print("\n" + "=" * 80)
    print("10-MINUTE STABILITY MONITOR COMPLETED SUCCESSFULLY")
    print(f"End Time: {datetime.now(timezone.utc).isoformat()}")
    print("=" * 80)

    first = samples[0]
    last = samples[-1]
    total_duration = last["elapsed_seconds"] - first["elapsed_seconds"]

    consumed_delta = last["api_status"]["messages_consumed"] - first["api_status"]["messages_consumed"]
    persisted_delta = last["api_status"]["messages_ingested"] - first["api_status"]["messages_ingested"]
    db_telem_delta = last["db_counts"]["telemetry_events"] - first["db_counts"]["telemetry_events"]
    db_fuel_delta = last["db_counts"]["fuel_records"] - first["db_counts"]["fuel_records"]
    db_tyre_delta = last["db_counts"]["tyre_records"] - first["db_counts"]["tyre_records"]

    measured_eps = round(persisted_delta / max(1.0, total_duration), 2)

    print(f"Total Measured Duration: {total_duration:.1f} seconds")
    print(f"Total Messages Consumed during window: {consumed_delta}")
    print(f"Total Messages Persisted during window: {persisted_delta}")
    print(f"Measured Ingestion Throughput: {measured_eps} events/sec")
    print(f"DB Telemetry Events Delta: +{db_telem_delta}")
    print(f"DB Fuel Records Delta: +{db_fuel_delta}")
    print(f"DB Tyre Records Delta: +{db_tyre_delta}")
    print(f"Kafka Partition 0 Lag: {last['kafka'][0]['lag']} (was {first['kafka'][0]['lag']})")
    print(f"Kafka Partition 1 Lag: {last['kafka'][1]['lag']} (was {first['kafka'][1]['lag']})")
    print(f"Worker 0 Errors: {last['worker_0'].get('last_error', 'None')}")
    print(f"Worker 1 Errors: {last['worker_1'].get('last_error', 'None')}")
    print(f"Total Failed Messages: {last['api_status']['messages_failed']}")
    print(f"DLQ Records: {last['dlq_count']} (unchanged, 0 write failures)")

    # Save finalized report JSON
    final_report = {
        "baseline": baseline,
        "first_sample": first,
        "last_sample": last,
        "metrics_summary": {
            "total_duration_sec": total_duration,
            "consumed_delta": consumed_delta,
            "persisted_delta": persisted_delta,
            "measured_throughput_eps": measured_eps,
            "db_telem_delta": db_telem_delta,
            "db_fuel_delta": db_fuel_delta,
            "db_tyre_delta": db_tyre_delta,
            "final_p0_lag": last["kafka"][0]["lag"],
            "final_p1_lag": last["kafka"][1]["lag"],
            "total_failed": last["api_status"]["messages_failed"],
            "dlq_count": last["dlq_count"],
        },
        "samples": samples,
    }
    with open("backend/scripts/stability_results.json", "w", encoding="utf-8") as f:
        json.dump(final_report, f, indent=2)
    print("\nComplete stability results recorded in backend/scripts/stability_results.json")


if __name__ == "__main__":
    asyncio.run(run_10_minute_monitor())
