import asyncio
import json
import os
from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

from aiokafka import AIOKafkaConsumer, TopicPartition
from app.core.config import settings
from app.modules.telemetry.normalizer import DEFAULT_ASSET_MAPPING


async def inspect_simulator():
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
    await consumer.start()
    try:
        tps = [TopicPartition(settings.KAFKA_TOPIC, p) for p in [0, 1]]
        consumer.assign(tps)
        
        # Seek to latest - 10 on both partitions
        end_offsets = await consumer.end_offsets(tps)
        for tp in tps:
            latest_off = end_offsets[tp]
            consumer.seek(tp, max(0, latest_off - 5))

        print(f"Sampling recent messages from {settings.KAFKA_TOPIC}...")
        records = await consumer.getmany(*tps, timeout_ms=3000, max_records=10)
        
        assets_seen = set()
        timestamps = []
        for tp, msgs in records.items():
            for msg in msgs:
                try:
                    payload = json.loads(msg.value.decode("utf-8"))
                    asset = payload.get("asset_id") or payload.get("vehicle_id")
                    assets_seen.add(asset)
                    ts = payload.get("timestamp")
                    timestamps.append(ts)
                    mapped_fleet_id = DEFAULT_ASSET_MAPPING.get(asset, asset)
                    print(f"  P{tp.partition} Offset {msg.offset}: asset={asset} -> mapped={mapped_fleet_id}, time={ts}, speed={payload.get('speed_kmh')}")
                except Exception as e:
                    print(f"  P{tp.partition} Offset {msg.offset}: Parse error: {e}")

        print(f"\nActive Assets in Stream: {sorted(list(assets_seen))}")
        print(f"Asset Mapping: {DEFAULT_ASSET_MAPPING}")
        if timestamps:
            print(f"Most Recent Simulator Timestamp: {max(timestamps)}")

    finally:
        await consumer.stop()


if __name__ == "__main__":
    asyncio.run(inspect_simulator())
