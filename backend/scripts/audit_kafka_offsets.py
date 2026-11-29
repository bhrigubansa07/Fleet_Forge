import asyncio
import os
from typing import Dict, Any
from dotenv import load_dotenv

# Ensure backend/.env is loaded
env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

from aiokafka import AIOKafkaConsumer, TopicPartition
from aiokafka.admin import AIOKafkaAdminClient
from app.core.config import settings


async def check_kafka_health():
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
        partitions = consumer.partitions_for_topic(settings.KAFKA_TOPIC)
        if not partitions:
            print("ERROR: No partitions found for topic", settings.KAFKA_TOPIC)
            return

        tps = [TopicPartition(settings.KAFKA_TOPIC, p) for p in sorted(partitions)]
        
        # End offsets
        end_offsets = await consumer.end_offsets(tps)
        
        # Committed offsets for group
        committed_offsets = {}
        for tp in tps:
            comm = await consumer.committed(tp)
            committed_offsets[tp] = comm

        total_lag = 0
        print(f"Topic: {settings.KAFKA_TOPIC}")
        print(f"Consumer Group: {settings.KAFKA_CONSUMER_GROUP}")
        print(f"Partitions Discovered: {len(tps)}")

        for tp in tps:
            end_off = end_offsets.get(tp, 0)
            comm_off = committed_offsets.get(tp)
            # If committed is None, consumer hasn't committed any offset yet (treat as 0)
            effective_comm = comm_off if comm_off is not None else 0
            lag = max(0, end_off - effective_comm)
            total_lag += lag
            print(f"  Partition {tp.partition}:")
            print(f"    Committed Offset: {comm_off}")
            print(f"    End Offset (Latest): {end_off}")
            print(f"    Consumer Lag: {lag}")

        print(f"Total Consumer Lag: {total_lag}")

    finally:
        await consumer.stop()


if __name__ == "__main__":
    asyncio.run(check_kafka_health())
