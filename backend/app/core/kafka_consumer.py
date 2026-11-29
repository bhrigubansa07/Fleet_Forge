import asyncio
import logging
import time
from typing import Any, Callable, Dict, List, Optional, Set, Tuple
from datetime import datetime, timezone

from app.core.config import settings
from app.modules.telemetry.normalizer import (
    DeadLetterQueue,
    default_dlq,
    normalize_condense_payload,
)
from app.modules.telemetry.schemas import TelemetryEventInput

logger = logging.getLogger("fleetforge.kafka.consumer")

_UNSET = object()


class FairPartitionBatchScheduler:
    """
    Partition-aware fair batch scheduler for aiokafka consumers.

    Guarantees:
    - Fair round-robin polling across assigned TopicPartitions.
    - Equal opportunity consumption preventing partition starvation when one or both partitions are backlogged.
    - Dynamic surplus quota reallocation when partitions are empty or receive asymmetric traffic.
    - Dynamic tracking of partition assignment changes and revocations across rebalances.
    - Explicit calculation of per-partition commit offsets (highest processed offset + 1).
    - Detailed per-partition metrics (records consumed, consumer lag).
    """

    def __init__(
        self,
        max_batch_size: Optional[int] = None,
        timeout_ms: Optional[int] = None,
        min_batch_threshold: Optional[int] = None,
    ):
        self.max_batch_size = (
            max_batch_size
            if max_batch_size is not None
            else getattr(settings, "KAFKA_MAX_BATCH_SIZE", 500)
        )
        self.timeout_ms = (
            timeout_ms
            if timeout_ms is not None
            else getattr(settings, "KAFKA_BATCH_TIMEOUT_MS", 1000)
        )
        self.min_batch_threshold = (
            min_batch_threshold
            if min_batch_threshold is not None
            else getattr(settings, "KAFKA_MIN_BATCH_THRESHOLD", 50)
        )
        self._cursor_index: int = 0
        self._last_assigned: List[Any] = []
        self.partition_records_consumed: Dict[str, int] = {}
        self.partition_lag: Dict[str, int] = {}

    def get_partition_key(self, tp: Any) -> str:
        topic = getattr(tp, "topic", "")
        partition = getattr(tp, "partition", 0)
        return f"{topic}-{partition}" if topic else str(partition)

    def calculate_commit_offsets(self, records_per_tp: Dict[Any, List[Any]]) -> Dict[Any, int]:
        """
        Calculates exact per-partition commit offsets:
        Offset to commit for each TopicPartition is highest processed record offset + 1.
        """
        offsets: Dict[Any, int] = {}
        for tp, records in records_per_tp.items():
            if records:
                max_offset = max(getattr(r, "offset", 0) for r in records)
                offsets[tp] = max_offset + 1
        return offsets

    async def poll_batch(self, consumer: Any) -> Tuple[List[Any], Dict[Any, int]]:
        """
        Executes fair, round-robin, quota-bounded batch polling across assigned TopicPartitions.
        Returns:
            Tuple of (batch_records, commit_offsets)
        """
        if not consumer:
            return [], {}

        assigned = []
        if hasattr(consumer, "assignment"):
            try:
                raw_assigned = consumer.assignment() if callable(consumer.assignment) else consumer.assignment
                if raw_assigned and hasattr(raw_assigned, "__iter__"):
                    assigned = list(raw_assigned)
            except Exception:
                assigned = []

        if not assigned:
            # Fallback for unassigned partitions / mocks without explicit assignment
            if hasattr(consumer, "getmany"):
                try:
                    tp_batch = await consumer.getmany(timeout_ms=self.timeout_ms, max_records=self.max_batch_size)
                    if isinstance(tp_batch, dict):
                        batch_records = []
                        records_per_tp = {}
                        for tp, msgs in tp_batch.items():
                            records_per_tp[tp] = list(msgs)
                            batch_records.extend(msgs)
                        commit_offsets = self.calculate_commit_offsets(records_per_tp)
                        return batch_records, commit_offsets
                except Exception as e:
                    logger.warning("Fallback getmany error: %s", e)
            return [], {}

        # Sort assigned partitions deterministically
        current_tps = sorted(assigned, key=lambda tp: (getattr(tp, "topic", ""), getattr(tp, "partition", 0)))

        # Detect dynamic assignment changes / rebalances
        current_keys = {self.get_partition_key(tp) for tp in current_tps}
        last_keys = {self.get_partition_key(tp) for tp in self._last_assigned}
        if current_keys != last_keys:
            logger.info("Kafka partition assignment changed: %s -> %s", list(last_keys), list(current_keys))
            self._last_assigned = current_tps
            if self._cursor_index >= len(current_tps):
                self._cursor_index = 0

        n = len(current_tps)
        ordered_tps = [current_tps[(self._cursor_index + i) % n] for i in range(n)]
        self._cursor_index = (self._cursor_index + 1) % n

        # Base fair quota per partition
        base_quota = max(1, self.max_batch_size // n)

        batch_records: List[Any] = []
        records_per_tp: Dict[Any, List[Any]] = {}
        total_fetched = 0

        # Pass 1: Fair round-robin allocation
        for tp in ordered_tps:
            quota = min(base_quota, self.max_batch_size - total_fetched)
            if quota <= 0:
                break
            try:
                tp_batch = await consumer.getmany(tp, timeout_ms=self.timeout_ms, max_records=quota)
                msgs = tp_batch.get(tp, []) if isinstance(tp_batch, dict) else []
            except Exception as e:
                logger.warning("Error polling partition %s: %s", self.get_partition_key(tp), e)
                msgs = []

            records_per_tp[tp] = list(msgs)
            batch_records.extend(msgs)
            total_fetched += len(msgs)

        # Pass 2: Surplus quota reallocation (Handling empty partitions and asymmetric traffic)
        if total_fetched < self.max_batch_size:
            surplus = self.max_batch_size - total_fetched
            # Check partitions that exhausted their initial quota (may have more records queued)
            candidate_tps = [tp for tp in ordered_tps if len(records_per_tp.get(tp, [])) >= base_quota]
            for tp in candidate_tps:
                if surplus <= 0:
                    break
                try:
                    extra_batch = await consumer.getmany(tp, timeout_ms=100, max_records=surplus)
                    extra_msgs = extra_batch.get(tp, []) if isinstance(extra_batch, dict) else []
                except Exception as e:
                    logger.warning("Error in surplus poll for partition %s: %s", self.get_partition_key(tp), e)
                    extra_msgs = []

                if extra_msgs:
                    records_per_tp[tp].extend(extra_msgs)
                    batch_records.extend(extra_msgs)
                    surplus -= len(extra_msgs)

        # Calculate explicit per-partition commit offsets
        commit_offsets = self.calculate_commit_offsets(records_per_tp)

        # Update per-partition throughput metrics
        for tp, msgs in records_per_tp.items():
            if msgs:
                key = self.get_partition_key(tp)
                self.partition_records_consumed[key] = self.partition_records_consumed.get(key, 0) + len(msgs)

        # Update per-partition consumer lag metrics
        for tp in current_tps:
            key = self.get_partition_key(tp)
            try:
                hw = consumer.highwater(tp) if hasattr(consumer, "highwater") else None
                pos = consumer.position(tp) if hasattr(consumer, "position") else None
                if hw is not None and pos is not None:
                    self.partition_lag[key] = max(0, hw - pos)
            except Exception:
                pass

        return batch_records, commit_offsets


class ResilientKafkaConsumer:
    """
    Production-grade asynchronous Kafka consumer for FleetForge telemetry ingestion.
    Connects to Condense-managed Kafka cluster with fair partition batch scheduling,
    graceful reconnection, normalized payload ingestion, batching, and DLQ tracking.
    """

    def __init__(
        self,
        bootstrap_servers: Any = _UNSET,
        topic: Optional[str] = None,
        group_id: Optional[str] = None,
        ingest_handler: Optional[Callable[[List[TelemetryEventInput]], Any]] = None,
        dlq: Optional[DeadLetterQueue] = None,
        scheduler: Optional[FairPartitionBatchScheduler] = None,
    ):
        self.bootstrap_servers = (
            settings.KAFKA_BOOTSTRAP_SERVERS
            if bootstrap_servers is _UNSET
            else bootstrap_servers
        )
        self.topic = topic or settings.KAFKA_TOPIC
        self.group_id = group_id or settings.KAFKA_CONSUMER_GROUP
        self.ingest_handler = ingest_handler
        self.dlq = dlq or default_dlq
        self.scheduler = scheduler or FairPartitionBatchScheduler(
            max_batch_size=getattr(settings, "KAFKA_MAX_BATCH_SIZE", 500),
            timeout_ms=getattr(settings, "KAFKA_BATCH_TIMEOUT_MS", 1000),
            min_batch_threshold=getattr(settings, "KAFKA_MIN_BATCH_THRESHOLD", 50),
        )

        self._running = False
        self._task: Optional[asyncio.Task] = None
        self._consumer = None
        self._messages_consumed: int = 0
        self._messages_ingested: int = 0
        self._messages_failed: int = 0
        self._last_heartbeat: Optional[datetime] = None
        self._last_error: Optional[str] = None

        # Instrumentation
        self._start_time: Optional[float] = None
        self._last_batch_processing_time_ms: float = 0.0
        self._last_db_commit_time_ms: float = 0.0
        self._latest_end_to_end_latency_ms: Optional[float] = None
        self._total_batch_processing_time_ms: float = 0.0
        self._batch_count: int = 0

    @property
    def is_configured(self) -> bool:
        return bool(self.bootstrap_servers and self.topic)

    @property
    def is_running(self) -> bool:
        return self._running

    def get_metrics(self) -> Dict[str, Any]:
        """Calculates live ingestion throughput, latency, and per-partition lag metrics."""
        now = time.time()
        elapsed = max(0.001, (now - self._start_time)) if self._start_time else 0.001
        consumed_rate = round(self._messages_consumed / elapsed, 2) if self._start_time else 0.0
        persisted_rate = round(self._messages_ingested / elapsed, 2) if self._start_time else 0.0
        avg_batch_time = (
            round(self._total_batch_processing_time_ms / max(1, self._batch_count), 2)
            if self._batch_count > 0
            else 0.0
        )
        return {
            "messages_consumed_per_sec": consumed_rate,
            "messages_persisted_per_sec": persisted_rate,
            "total_messages_consumed": self._messages_consumed,
            "total_messages_persisted": self._messages_ingested,
            "total_messages_failed": self._messages_failed,
            "batch_count": self._batch_count,
            "last_batch_processing_time_ms": round(self._last_batch_processing_time_ms, 2),
            "last_db_commit_time_ms": round(self._last_db_commit_time_ms, 2),
            "avg_batch_processing_time_ms": avg_batch_time,
            "end_to_end_telemetry_latency_ms": (
                round(self._latest_end_to_end_latency_ms, 2)
                if self._latest_end_to_end_latency_ms is not None
                else None
            ),
            "partition_records_consumed": dict(self.scheduler.partition_records_consumed),
            "partition_lag": dict(self.scheduler.partition_lag),
        }

    def get_status(self) -> Dict[str, Any]:
        status = {
            "configured": self.is_configured,
            "running": self._running,
            "bootstrap_servers": self.bootstrap_servers,
            "topic": self.topic,
            "group_id": self.group_id,
            "messages_consumed": self._messages_consumed,
            "messages_ingested": self._messages_ingested,
            "messages_failed": self._messages_failed,
            "last_heartbeat": self._last_heartbeat.isoformat() if self._last_heartbeat else None,
            "last_error": self._last_error,
            "batch_config": {
                "max_batch_size": self.scheduler.max_batch_size,
                "timeout_ms": self.scheduler.timeout_ms,
                "min_batch_threshold": getattr(self.scheduler, "min_batch_threshold", 50),
            },
            "metrics": self.get_metrics(),
        }
        return status

    async def process_batch_direct(
        self,
        raw_messages: List[Any],
    ) -> Dict[str, Any]:
        """
        Directly executes the ingestion and normalization pipeline for a list of raw messages.
        Useful for unit and integration testing without requiring a live broker connection.
        """
        valid_events: List[TelemetryEventInput] = []
        for raw in raw_messages:
            self._messages_consumed += 1
            val = getattr(raw, "value", raw)
            topic = getattr(raw, "topic", None)
            partition = getattr(raw, "partition", None)
            offset = getattr(raw, "offset", None)
            ev = normalize_condense_payload(val, dlq=self.dlq, topic=topic, partition=partition, offset=offset)
            if ev:
                valid_events.append(ev)
            else:
                self._messages_failed += 1

        if valid_events:
            if not self.ingest_handler:
                raise RuntimeError("No ingest_handler registered for processing valid events.")
            res = self.ingest_handler(valid_events)
            if asyncio.iscoroutine(res):
                ingest_res = await res
            else:
                ingest_res = res
            self._messages_ingested += (
                getattr(ingest_res, "ingested_count", len(valid_events))
            )

        return {
            "consumed": len(raw_messages),
            "valid": len(valid_events),
            "failed": len(raw_messages) - len(valid_events),
        }

    async def start(self) -> bool:
        """Starts the background Kafka consumption worker."""
        if not self.is_configured:
            logger.info("Kafka consumer not started: bootstrap servers or topic unconfigured.")
            return False

        if self._running:
            logger.warning("Kafka consumer already running.")
            return True

        self._running = True
        self._start_time = time.time()
        self._task = asyncio.create_task(self._consume_loop(), name="fleetforge-kafka-consumer")
        logger.info("Started background Kafka telemetry consumer for topic '%s'.", self.topic)
        return True

    async def stop(self) -> bool:
        """Gracefully halts consumption and commits remaining offsets."""
        if not self._running:
            return False

        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        if self._consumer:
            try:
                await self._consumer.stop()
            except Exception as exc:
                logger.error("Error stopping aiokafka consumer: %s", exc)
            self._consumer = None

        logger.info("Stopped background Kafka telemetry consumer.")
        return True

    async def _consume_loop(self) -> None:
        """Resilient consumption loop with fair partition scheduling and exponential backoff."""
        if not self._start_time:
            self._start_time = time.time()
        backoff = 2
        max_backoff = 60

        while self._running:
            try:
                from aiokafka import AIOKafkaConsumer

                # Build security credentials kwargs
                consumer_kwargs: Dict[str, Any] = {
                    "bootstrap_servers": self.bootstrap_servers,
                    "group_id": self.group_id,
                    "auto_offset_reset": settings.KAFKA_AUTO_OFFSET_RESET,
                    "enable_auto_commit": False,
                    "security_protocol": settings.KAFKA_SECURITY_PROTOCOL,
                }

                if settings.KAFKA_SECURITY_PROTOCOL.startswith("SASL"):
                    consumer_kwargs["sasl_mechanism"] = settings.KAFKA_SASL_MECHANISM
                    consumer_kwargs["sasl_plain_username"] = settings.KAFKA_SASL_USERNAME
                    consumer_kwargs["sasl_plain_password"] = settings.KAFKA_SASL_PASSWORD

                self._consumer = AIOKafkaConsumer(self.topic, **consumer_kwargs)
                await self._consumer.start()
                logger.info("Connected to Kafka cluster at %s", self.bootstrap_servers)
                backoff = 2  # Reset backoff on successful connect

                while self._running:
                    self._last_heartbeat = datetime.now(timezone.utc)
                    t_poll_start = time.perf_counter()

                    batch_records, commit_offsets = await self.scheduler.poll_batch(self._consumer)

                    if not batch_records:
                        await asyncio.sleep(0.1)
                        continue

                    t_process_start = time.perf_counter()
                    valid_events: List[TelemetryEventInput] = []

                    for msg in batch_records:
                        self._messages_consumed += 1
                        val = getattr(msg, "value", msg)
                        topic = getattr(msg, "topic", None)
                        partition = getattr(msg, "partition", None)
                        offset = getattr(msg, "offset", None)

                        event_input = normalize_condense_payload(
                            val,
                            dlq=self.dlq,
                            topic=topic,
                            partition=partition,
                            offset=offset,
                        )
                        if event_input:
                            valid_events.append(event_input)
                        else:
                            self._messages_failed += 1

                    # Compute telemetry end-to-end latency
                    if valid_events:
                        now_utc = datetime.now(timezone.utc)
                        latencies = [
                            (now_utc - (ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc))).total_seconds() * 1000.0
                            for ev in valid_events
                        ]
                        self._latest_end_to_end_latency_ms = max(latencies) if latencies else None

                    # Ingest valid events via handler if registered
                    t_db_start = time.perf_counter()
                    if valid_events:
                        if not self.ingest_handler:
                            logger.warning(
                                "No ingest_handler registered for Kafka consumer; "
                                "skipping offset commit for %d valid events.",
                                len(valid_events),
                            )
                            await asyncio.sleep(1.0)
                            continue

                        # Execute ingestion handler (routes to handle_batch_optimized)
                        # Do NOT suppress persistence exceptions: on database failure,
                        # exception triggers backoff/reconnect loop WITHOUT committing offsets.
                        res = self.ingest_handler(valid_events)
                        if asyncio.iscoroutine(res):
                            ingest_res = await res
                        else:
                            ingest_res = res
                        self._messages_ingested += (
                            getattr(ingest_res, "ingested_count", len(valid_events))
                        )

                    # Commit offsets ONLY after successful database persistence
                    # (or when batch contained only invalid/corrupted payloads safely recorded in DLQ)
                    if commit_offsets:
                        await self._consumer.commit(commit_offsets)

                    t_end = time.perf_counter()
                    self._last_batch_processing_time_ms = (t_db_start - t_process_start) * 1000.0
                    self._last_db_commit_time_ms = (t_end - t_db_start) * 1000.0
                    self._batch_count += 1
                    self._total_batch_processing_time_ms += (t_end - t_poll_start) * 1000.0
                    self._last_error = None

            except asyncio.CancelledError:
                break
            except Exception as exc:
                self._last_error = str(exc)
                logger.error("Kafka consumer error: %s. Retrying in %d seconds...", exc, backoff)
                if self._consumer:
                    try:
                        await self._consumer.stop()
                    except Exception:
                        pass
                    self._consumer = None

                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, max_backoff)


class ConsumerWorker:
    """
    Individual Kafka consumption worker pinned to a specific assigned partition
    or operating as an independent member of a shared consumer group.

    Guarantees:
    - Runs in an isolated asyncio.Task.
    - Owns an independent AIOKafkaConsumer instance.
    - Manages an independent FairPartitionBatchScheduler with configurable batch size and timeout.
    - Passes batches to ingest_handler, which acquires an isolated AsyncSession per batch.
    - Explicit per-partition offset commits only after database commit and DLQ fsync.
    - Rebalance safety: validates partition ownership before committing offsets.
    - Detailed worker-level metrics, heartbeats, and error tracking.
    """

    def __init__(
        self,
        worker_id: str,
        bootstrap_servers: Any = _UNSET,
        topic: Optional[str] = None,
        group_id: Optional[str] = None,
        assigned_partitions: Optional[List[int]] = None,
        ingest_handler: Optional[Callable[[List[TelemetryEventInput]], Any]] = None,
        dlq: Optional[DeadLetterQueue] = None,
        max_batch_size: Optional[int] = None,
        timeout_ms: Optional[int] = None,
        min_batch_threshold: Optional[int] = None,
        consumer_factory: Optional[Callable[..., Any]] = None,
    ):
        self.worker_id = worker_id
        self.bootstrap_servers = (
            settings.KAFKA_BOOTSTRAP_SERVERS
            if bootstrap_servers is _UNSET
            else bootstrap_servers
        )
        self.topic = topic or settings.KAFKA_TOPIC
        self.group_id = group_id or settings.KAFKA_CONSUMER_GROUP
        self.assigned_partitions = (
            list(assigned_partitions) if assigned_partitions is not None else None
        )
        self.ingest_handler = ingest_handler
        self.dlq = dlq or default_dlq
        self.max_batch_size = (
            max_batch_size
            if max_batch_size is not None
            else getattr(settings, "KAFKA_MAX_BATCH_SIZE", 500)
        )
        self.timeout_ms = (
            timeout_ms
            if timeout_ms is not None
            else getattr(settings, "KAFKA_BATCH_TIMEOUT_MS", 1000)
        )
        self.min_batch_threshold = (
            min_batch_threshold
            if min_batch_threshold is not None
            else getattr(settings, "KAFKA_MIN_BATCH_THRESHOLD", 50)
        )
        self.consumer_factory = consumer_factory

        self.scheduler = FairPartitionBatchScheduler(
            max_batch_size=self.max_batch_size,
            timeout_ms=self.timeout_ms,
            min_batch_threshold=self.min_batch_threshold,
        )

        self._running = False
        self._task: Optional[asyncio.Task] = None
        self._consumer = None
        self._messages_consumed: int = 0
        self._messages_ingested: int = 0
        self._messages_failed: int = 0
        self._last_heartbeat: Optional[datetime] = None
        self._last_error: Optional[str] = None

        # Instrumentation
        self._start_time: Optional[float] = None
        self._last_batch_processing_time_ms: float = 0.0
        self._last_db_commit_time_ms: float = 0.0
        self._latest_end_to_end_latency_ms: Optional[float] = None
        self._total_batch_processing_time_ms: float = 0.0
        self._batch_count: int = 0

    @property
    def is_configured(self) -> bool:
        return bool(self.bootstrap_servers and self.topic)

    @property
    def is_running(self) -> bool:
        return self._running

    def get_assigned_partitions(self) -> Set[int]:
        """Returns the set of partition IDs currently assigned to this worker."""
        if self._consumer and hasattr(self._consumer, "assignment"):
            try:
                raw = self._consumer.assignment() if callable(self._consumer.assignment) else self._consumer.assignment
                if raw:
                    return {getattr(tp, "partition", 0) for tp in raw}
            except Exception:
                pass
        return set(self.assigned_partitions) if self.assigned_partitions is not None else set()

    def get_metrics(self) -> Dict[str, Any]:
        now = time.time()
        elapsed = max(0.001, (now - self._start_time)) if self._start_time else 0.001
        consumed_rate = round(self._messages_consumed / elapsed, 2) if self._start_time else 0.0
        persisted_rate = round(self._messages_ingested / elapsed, 2) if self._start_time else 0.0
        avg_batch_time = (
            round(self._total_batch_processing_time_ms / max(1, self._batch_count), 2)
            if self._batch_count > 0
            else 0.0
        )
        return {
            "messages_consumed_per_sec": consumed_rate,
            "messages_persisted_per_sec": persisted_rate,
            "total_messages_consumed": self._messages_consumed,
            "total_messages_persisted": self._messages_ingested,
            "total_messages_failed": self._messages_failed,
            "batch_count": self._batch_count,
            "last_batch_processing_time_ms": round(self._last_batch_processing_time_ms, 2),
            "last_db_commit_time_ms": round(self._last_db_commit_time_ms, 2),
            "avg_batch_processing_time_ms": avg_batch_time,
            "end_to_end_telemetry_latency_ms": (
                round(self._latest_end_to_end_latency_ms, 2)
                if self._latest_end_to_end_latency_ms is not None
                else None
            ),
            "partition_records_consumed": dict(self.scheduler.partition_records_consumed),
            "partition_lag": dict(self.scheduler.partition_lag),
        }

    def get_status(self) -> Dict[str, Any]:
        return {
            "worker_id": self.worker_id,
            "running": self._running,
            "assigned_partitions": sorted(list(self.get_assigned_partitions())),
            "messages_consumed": self._messages_consumed,
            "messages_ingested": self._messages_ingested,
            "messages_failed": self._messages_failed,
            "last_heartbeat": self._last_heartbeat.isoformat() if self._last_heartbeat else None,
            "last_error": self._last_error,
            "batch_config": {
                "max_batch_size": self.max_batch_size,
                "timeout_ms": self.timeout_ms,
                "min_batch_threshold": self.min_batch_threshold,
            },
            "metrics": self.get_metrics(),
        }

    async def start(self) -> bool:
        if not self.is_configured:
            logger.info("Worker %s not started: Kafka bootstrap servers or topic unconfigured.", self.worker_id)
            return False

        if self._running:
            logger.warning("Worker %s already running.", self.worker_id)
            return True

        self._running = True
        self._start_time = time.time()
        self._task = asyncio.create_task(self._consume_loop(), name=f"fleetforge-kafka-{self.worker_id}")
        logger.info("Started background worker %s (partitions=%s).", self.worker_id, self.assigned_partitions)
        return True

    async def stop(self) -> bool:
        if not self._running:
            return False

        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        if self._consumer:
            try:
                await self._consumer.stop()
            except Exception as exc:
                logger.error("Worker %s error stopping consumer: %s", self.worker_id, exc)
            self._consumer = None

        logger.info("Stopped worker %s.", self.worker_id)
        return True

    async def _consume_loop(self) -> None:
        if not self._start_time:
            self._start_time = time.time()
        backoff = 2
        max_backoff = 60

        while self._running:
            try:
                if self.consumer_factory:
                    self._consumer = self.consumer_factory()
                else:
                    from aiokafka import AIOKafkaConsumer

                    consumer_kwargs: Dict[str, Any] = {
                        "bootstrap_servers": self.bootstrap_servers,
                        "group_id": self.group_id,
                        "auto_offset_reset": settings.KAFKA_AUTO_OFFSET_RESET,
                        "enable_auto_commit": False,
                        "security_protocol": settings.KAFKA_SECURITY_PROTOCOL,
                    }

                    if settings.KAFKA_SECURITY_PROTOCOL.startswith("SASL"):
                        consumer_kwargs["sasl_mechanism"] = settings.KAFKA_SASL_MECHANISM
                        consumer_kwargs["sasl_plain_username"] = settings.KAFKA_SASL_USERNAME
                        consumer_kwargs["sasl_plain_password"] = settings.KAFKA_SASL_PASSWORD

                    if self.assigned_partitions is not None:
                        # Manual assignment mode for dedicated partition pinning
                        self._consumer = AIOKafkaConsumer(**consumer_kwargs)
                    else:
                        # Coordinated group subscription mode
                        self._consumer = AIOKafkaConsumer(self.topic, **consumer_kwargs)

                if self.assigned_partitions is not None:
                    # Pin partitions before start if manually assigned
                    from aiokafka import TopicPartition
                    tps = [TopicPartition(self.topic, p) for p in self.assigned_partitions]
                    self._consumer.assign(tps)

                await self._consumer.start()

                logger.info("Worker %s connected (assigned=%s)", self.worker_id, self.assigned_partitions)
                backoff = 2

                while self._running:
                    self._last_heartbeat = datetime.now(timezone.utc)
                    t_poll_start = time.perf_counter()

                    batch_records, commit_offsets = await self.scheduler.poll_batch(self._consumer)

                    if not batch_records:
                        await asyncio.sleep(0.05)
                        continue

                    t_process_start = time.perf_counter()
                    valid_events: List[TelemetryEventInput] = []

                    for msg in batch_records:
                        self._messages_consumed += 1
                        val = getattr(msg, "value", msg)
                        topic = getattr(msg, "topic", None)
                        partition = getattr(msg, "partition", None)
                        offset = getattr(msg, "offset", None)

                        event_input = normalize_condense_payload(
                            val,
                            dlq=self.dlq,
                            topic=topic,
                            partition=partition,
                            offset=offset,
                        )
                        if event_input:
                            valid_events.append(event_input)
                        else:
                            self._messages_failed += 1

                    # Compute telemetry latency
                    if valid_events:
                        now_utc = datetime.now(timezone.utc)
                        latencies = [
                            (now_utc - (ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc))).total_seconds() * 1000.0
                            for ev in valid_events
                        ]
                        self._latest_end_to_end_latency_ms = max(latencies) if latencies else None

                    # Ingest valid events via handler with isolated session
                    t_db_start = time.perf_counter()
                    if valid_events:
                        if not self.ingest_handler:
                            logger.warning("Worker %s: No ingest_handler registered; skipping commit.", self.worker_id)
                            await asyncio.sleep(1.0)
                            continue

                        res = self.ingest_handler(valid_events)
                        if asyncio.iscoroutine(res):
                            ingest_res = await res
                        else:
                            ingest_res = res
                        self._messages_ingested += getattr(ingest_res, "ingested_count", len(valid_events))

                    # Offset commit safety: only commit if persistent and verify partition ownership
                    if commit_offsets:
                        current_assigned = self.get_assigned_partitions()
                        safe_commit_offsets = {
                            tp: off for tp, off in commit_offsets.items()
                            if getattr(tp, "partition", None) in current_assigned
                        }
                        if safe_commit_offsets:
                            await self._consumer.commit(safe_commit_offsets)

                    t_end = time.perf_counter()
                    self._last_batch_processing_time_ms = (t_db_start - t_process_start) * 1000.0
                    self._last_db_commit_time_ms = (t_end - t_db_start) * 1000.0
                    self._batch_count += 1
                    self._total_batch_processing_time_ms += (t_end - t_poll_start) * 1000.0
                    self._last_error = None

            except asyncio.CancelledError:
                break
            except Exception as exc:
                self._last_error = str(exc)
                logger.error("Worker %s error: %s. Retrying in %d seconds...", self.worker_id, exc, backoff)
                if self._consumer:
                    try:
                        await self._consumer.stop()
                    except Exception:
                        pass
                    self._consumer = None

                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, max_backoff)


class ConcurrentKafkaConsumer:
    """
    Manager coordinating multiple concurrent Kafka consumer workers within a single backend process.

    Target Architecture (FleetForge Phase 2D):
    - 2 concurrent workers sharing consumer group 'fleetforge_backend'.
    - Worker 0 processes Partition 0.
    - Worker 1 processes Partition 1.
    - Disjoint partition assignment eliminates cross-worker partition contention.
    - Each worker independently obtains a scoped database AsyncSession per batch.
    - Shared database connection pool (max 2 active connections for workers).
    - Shared in-memory vehicle registry cache.
    - Full backward-compatible aggregate status and metrics reporting for existing APIs.
    """

    def __init__(
        self,
        bootstrap_servers: Any = _UNSET,
        topic: Optional[str] = None,
        group_id: Optional[str] = None,
        ingest_handler: Optional[Callable[[List[TelemetryEventInput]], Any]] = None,
        dlq: Optional[DeadLetterQueue] = None,
        worker_concurrency: Optional[int] = None,
        max_batch_size: Optional[int] = None,
        timeout_ms: Optional[int] = None,
        min_batch_threshold: Optional[int] = None,
        pinned_partitions: Optional[Dict[str, List[int]]] = None,
        worker_factories: Optional[Dict[str, Callable[..., Any]]] = None,
    ):
        self.bootstrap_servers = (
            settings.KAFKA_BOOTSTRAP_SERVERS
            if bootstrap_servers is _UNSET
            else bootstrap_servers
        )
        self.topic = topic or settings.KAFKA_TOPIC
        self.group_id = group_id or settings.KAFKA_CONSUMER_GROUP
        self.ingest_handler = ingest_handler
        self.dlq = dlq or default_dlq
        self.concurrency = (
            worker_concurrency
            if worker_concurrency is not None
            else getattr(settings, "KAFKA_WORKER_CONCURRENCY", 2)
        )
        self.max_batch_size = (
            max_batch_size
            if max_batch_size is not None
            else getattr(settings, "KAFKA_MAX_BATCH_SIZE", 500)
        )
        self.timeout_ms = (
            timeout_ms
            if timeout_ms is not None
            else getattr(settings, "KAFKA_BATCH_TIMEOUT_MS", 1000)
        )
        self.min_batch_threshold = (
            min_batch_threshold
            if min_batch_threshold is not None
            else getattr(settings, "KAFKA_MIN_BATCH_THRESHOLD", 50)
        )

        self.workers: Dict[str, ConsumerWorker] = {}
        for i in range(self.concurrency):
            w_id = f"worker-{i}"
            assigned = (
                pinned_partitions.get(w_id, [i])
                if pinned_partitions is not None
                else [i]
            )
            factory = worker_factories.get(w_id) if worker_factories else None
            self.workers[w_id] = ConsumerWorker(
                worker_id=w_id,
                bootstrap_servers=self.bootstrap_servers,
                topic=self.topic,
                group_id=self.group_id,
                assigned_partitions=assigned,
                ingest_handler=self.ingest_handler,
                dlq=self.dlq,
                max_batch_size=self.max_batch_size,
                timeout_ms=self.timeout_ms,
                min_batch_threshold=self.min_batch_threshold,
                consumer_factory=factory,
            )

        self._running = False

    @property
    def is_configured(self) -> bool:
        return bool(self.bootstrap_servers and self.topic)

    @property
    def is_running(self) -> bool:
        return self._running

    def get_metrics(self) -> Dict[str, Any]:
        """Aggregates metrics across all active workers."""
        workers_status = {w_id: w.get_status() for w_id, w in self.workers.items()}
        total_consumed = sum(w["messages_consumed"] for w in workers_status.values())
        total_persisted = sum(w["messages_ingested"] for w in workers_status.values())
        total_failed = sum(w["messages_failed"] for w in workers_status.values())

        agg_consumed_rate = round(sum(w["metrics"]["messages_consumed_per_sec"] for w in workers_status.values()), 2)
        agg_persisted_rate = round(sum(w["metrics"]["messages_persisted_per_sec"] for w in workers_status.values()), 2)

        agg_partition_consumed = {}
        agg_partition_lag = {}
        for w in workers_status.values():
            agg_partition_consumed.update(w["metrics"].get("partition_records_consumed", {}))
            agg_partition_lag.update(w["metrics"].get("partition_lag", {}))

        return {
            "messages_consumed_per_sec": agg_consumed_rate,
            "messages_persisted_per_sec": agg_persisted_rate,
            "total_messages_consumed": total_consumed,
            "total_messages_persisted": total_persisted,
            "total_messages_failed": total_failed,
            "partition_records_consumed": agg_partition_consumed,
            "partition_lag": agg_partition_lag,
        }

    def get_status(self) -> Dict[str, Any]:
        """Provides aggregate status and detailed per-worker breakdown for observability."""
        workers_status = {w_id: w.get_status() for w_id, w in self.workers.items()}
        total_consumed = sum(w["messages_consumed"] for w in workers_status.values())
        total_persisted = sum(w["messages_ingested"] for w in workers_status.values())
        total_failed = sum(w["messages_failed"] for w in workers_status.values())
        active_workers = sum(1 for w in workers_status.values() if w["running"])

        # Determine most recent heartbeat
        heartbeats = [w["last_heartbeat"] for w in workers_status.values() if w["last_heartbeat"]]
        latest_hb = max(heartbeats) if heartbeats else None

        # Collect any worker errors
        errors = [f"{w_id}: {w['last_error']}" for w_id, w in workers_status.items() if w["last_error"]]
        last_error = "; ".join(errors) if errors else None

        return {
            "configured": self.is_configured,
            "running": self._running,
            "concurrency": len(self.workers),
            "active_workers": active_workers,
            "bootstrap_servers": self.bootstrap_servers,
            "topic": self.topic,
            "group_id": self.group_id,
            "messages_consumed": total_consumed,
            "messages_ingested": total_persisted,
            "messages_failed": total_failed,
            "last_heartbeat": latest_hb,
            "last_error": last_error,
            "batch_config": {
                "max_batch_size": self.max_batch_size,
                "timeout_ms": self.timeout_ms,
                "min_batch_threshold": self.min_batch_threshold,
            },
            "metrics": self.get_metrics(),
            "workers": workers_status,
        }

    async def start(self) -> bool:
        """Starts all concurrent consumer workers in parallel."""
        if not self.is_configured:
            logger.info("ConcurrentKafkaConsumer not started: bootstrap servers or topic unconfigured.")
            return False

        if self._running:
            logger.warning("ConcurrentKafkaConsumer already running.")
            return True

        self._running = True
        results = await asyncio.gather(*(w.start() for w in self.workers.values()), return_exceptions=True)
        success = all(r is True for r in results if not isinstance(r, Exception))
        logger.info("ConcurrentKafkaConsumer started (%d workers, success=%s).", len(self.workers), success)
        return success

    async def stop(self) -> bool:
        """Gracefully halts all concurrent consumer workers in parallel."""
        if not self._running:
            return False

        self._running = False
        await asyncio.gather(*(w.stop() for w in self.workers.values()), return_exceptions=True)
        logger.info("ConcurrentKafkaConsumer stopped all workers.")
        return True

    async def process_batch_direct(self, raw_messages: List[Any]) -> Dict[str, Any]:
        """Processes a list of raw messages directly across workers."""
        if not raw_messages:
            return {"consumed": 0, "valid": 0, "failed": 0}

        # Route by partition if available, otherwise pass to worker 0
        w0 = self.workers.get("worker-0")
        if not w0:
            return {"consumed": 0, "valid": 0, "failed": 0}

        valid_events: List[TelemetryEventInput] = []
        consumed = 0
        failed = 0

        for raw in raw_messages:
            consumed += 1
            val = getattr(raw, "value", raw)
            topic = getattr(raw, "topic", None)
            partition = getattr(raw, "partition", None)
            offset = getattr(raw, "offset", None)
            ev = normalize_condense_payload(val, dlq=self.dlq, topic=topic, partition=partition, offset=offset)
            if ev:
                valid_events.append(ev)
            else:
                failed += 1

        if valid_events and self.ingest_handler:
            res = self.ingest_handler(valid_events)
            if asyncio.iscoroutine(res):
                await res

        return {"consumed": consumed, "valid": len(valid_events), "failed": failed}


def create_concurrent_kafka_consumer(
    bootstrap_servers: Any = _UNSET,
    topic: Optional[str] = None,
    group_id: Optional[str] = None,
    ingest_handler: Optional[Callable[[List[TelemetryEventInput]], Any]] = None,
    dlq: Optional[DeadLetterQueue] = None,
    worker_concurrency: Optional[int] = None,
    max_batch_size: Optional[int] = None,
    timeout_ms: Optional[int] = None,
    min_batch_threshold: Optional[int] = None,
    pinned_partitions: Optional[Dict[str, List[int]]] = None,
    worker_factories: Optional[Dict[str, Callable[..., Any]]] = None,
) -> ConcurrentKafkaConsumer:
    """Factory creating a production-ready concurrent Kafka consumer."""
    return ConcurrentKafkaConsumer(
        bootstrap_servers=bootstrap_servers,
        topic=topic,
        group_id=group_id,
        ingest_handler=ingest_handler,
        dlq=dlq,
        worker_concurrency=worker_concurrency,
        max_batch_size=max_batch_size,
        timeout_ms=timeout_ms,
        min_batch_threshold=min_batch_threshold,
        pinned_partitions=pinned_partitions,
        worker_factories=worker_factories,
    )
