import fcntl
import json
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple, Union
from pydantic import ValidationError

from app.modules.telemetry.schemas import TelemetryEventInput

logger = logging.getLogger("fleetforge.telemetry.normalizer")

# Standard fleetforge deterministic UUIDv5 namespace
FLEETFORGE_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_DNS, "telemetry.fleetforge.io")

# Default asset mapping from Condense simulator assets to internal fleet codes
DEFAULT_ASSET_MAPPING: Dict[str, str] = {
    # Baseline 5 commercial vehicles (preserved exactly)
    "TRUCK_001": "FF-104",
    "TRUCK_002": "FF-219",
    "TRUCK_003": "FF-302",
    "TRUCK_004": "FF-415",
    "TRUCK_005": "FF-508",
    # Phase 1 80-vehicle expansion: TRUCK_006 -> FF-606 through TRUCK_080 -> FF-680
    **{f"TRUCK_{i:03d}": f"FF-{600 + i}" for i in range(6, 81)},
}


class DeadLetterEvent:
    """Represents an unparseable or rejected telemetry stream message."""

    def __init__(
        self,
        raw_payload: Any,
        error_reason: str,
        received_at: Optional[datetime] = None,
        dlq_id: Optional[str] = None,
        vehicle_id: Optional[str] = None,
        source: str = "condense-kafka",
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self.dlq_id = dlq_id or str(uuid.uuid4())
        self.raw_payload = raw_payload
        self.error_reason = error_reason
        self.vehicle_id = vehicle_id
        self.source = source
        self.metadata = metadata or {}
        self.received_at = received_at or datetime.now(timezone.utc)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "dlq_id": self.dlq_id,
            "vehicle_id": self.vehicle_id,
            "source": self.source,
            "error_reason": self.error_reason,
            "received_at": self.received_at.isoformat() if isinstance(self.received_at, datetime) else str(self.received_at),
            "metadata": self.metadata,
            "raw_payload": self.raw_payload if isinstance(self.raw_payload, (dict, list, str, int, float, bool)) else str(self.raw_payload)[:1000],
        }


class DeadLetterQueue:
    """Base in-memory ring-buffer dead-letter queue for telemetry observability."""

    def __init__(self, max_size: int = 500):
        self._max_size = max_size
        self._items: List[DeadLetterEvent] = []

    def record_failure(
        self,
        raw_payload: Any,
        error: str,
        vehicle_id: Optional[str] = None,
        source: str = "condense-kafka",
        topic: Optional[str] = None,
        partition: Optional[int] = None,
        offset: Optional[int] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> DeadLetterEvent:
        dlq_id = f"{topic}:{partition}:{offset}" if (topic is not None and partition is not None and offset is not None) else str(uuid.uuid4())
        dlq_event = DeadLetterEvent(
            raw_payload=raw_payload,
            error_reason=error,
            dlq_id=dlq_id,
            vehicle_id=vehicle_id,
            source=source,
            metadata=metadata,
        )
        self._items.append(dlq_event)
        if len(self._items) > self._max_size:
            self._items.pop(0)
        logger.warning("Telemetry packet pushed to DLQ: %s", error)
        return dlq_event

    def get_recent(self, limit: int = 50) -> List[Dict[str, Any]]:
        return [item.to_dict() for item in self._items[-limit:]]

    def clear(self) -> None:
        self._items.clear()


class PersistentDeadLetterQueue(DeadLetterQueue):
    """
    Production-grade durable Dead-Letter Queue providing:
    - Thread-safe & process-safe append-only Write-Ahead Log (WAL) on persistent storage.
    - POSIX advisory file locking (fcntl.flock) for safe concurrent multi-worker appends.
    - Synchronous flush and os.fsync() before returning.
    - Stable provenance keys (topic:partition:offset) with deduplication across Kafka retries.
    - Incomplete/truncated trailing line recovery on startup.
    - Preflight validation of storage path availability and write permissions.
    - In-memory ring buffer (up to max_size) for sub-millisecond dashboard queries.
    """

    def __init__(
        self,
        storage_path: Optional[str] = None,
        max_size: int = 500,
        min_free_bytes: int = 100 * 1024 * 1024,  # 100 MB minimum
    ):
        super().__init__(max_size=max_size)
        default_path = os.path.join(
            os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))),
            "data",
            "dlq",
            "telemetry_dlq.jsonl",
        )
        self.storage_path = storage_path or os.environ.get("DLQ_STORAGE_PATH", default_path)
        self.min_free_bytes = min_free_bytes
        self._seen_keys: Set[str] = set()
        self._verify_storage_path()
        self._hydrate_from_disk()

    def _verify_storage_path(self) -> None:
        """Preflight verification of persistent volume availability and write permissions."""
        target_dir = os.path.dirname(os.path.abspath(self.storage_path))
        os.makedirs(target_dir, exist_ok=True)

        if not os.access(target_dir, os.W_OK | os.R_OK):
            raise PermissionError(f"Persistent DLQ directory '{target_dir}' is not read/write accessible.")

        # Ensure the persistent WAL file exists and is writeable
        if not os.path.exists(self.storage_path):
            with open(self.storage_path, "a", encoding="utf-8"):
                pass

        if hasattr(os, "statvfs"):
            try:
                st = os.statvfs(target_dir)
                free_bytes = st.f_bavail * st.f_frsize
                if free_bytes < self.min_free_bytes:
                    logger.warning(
                        "Low disk space on DLQ storage volume: %.1f MB available (threshold: %.1f MB)",
                        free_bytes / (1024 * 1024),
                        self.min_free_bytes / (1024 * 1024),
                    )
            except Exception as e:
                logger.debug("statvfs check failed: %s", e)

    def _hydrate_from_disk(self) -> None:
        """
        Hydrates in-memory ring buffer and seen_keys index from persistent WAL file.
        Recovers gracefully from trailing incomplete lines caused by sudden host crashes.
        """
        if not os.path.exists(self.storage_path):
            return

        valid_entries: List[DeadLetterEvent] = []
        last_valid_offset = 0

        with open(self.storage_path, "r+", encoding="utf-8") as f:
            try:
                fcntl.flock(f.fileno(), fcntl.LOCK_SH)
                while True:
                    line_start = f.tell()
                    line = f.readline()
                    if not line:
                        break
                    line_stripped = line.strip()
                    if not line_stripped:
                        continue
                    try:
                        data = json.loads(line_stripped)
                        dlq_id = data.get("dlq_id")
                        if dlq_id:
                            self._seen_keys.add(dlq_id)

                        received_at = None
                        if "received_at" in data:
                            try:
                                received_at = datetime.fromisoformat(data["received_at"])
                            except Exception:
                                received_at = None

                        ev = DeadLetterEvent(
                            raw_payload=data.get("raw_payload"),
                            error_reason=data.get("error_reason", "Unknown DLQ failure"),
                            received_at=received_at,
                            dlq_id=dlq_id,
                            vehicle_id=data.get("vehicle_id"),
                            source=data.get("source", "condense-kafka"),
                            metadata=data.get("metadata", {}),
                        )
                        valid_entries.append(ev)
                        last_valid_offset = f.tell()
                    except json.JSONDecodeError:
                        logger.warning(
                            "Incomplete or damaged DLQ line detected at byte offset %d; recovering by truncating file.",
                            line_start,
                        )
                        f.seek(last_valid_offset)
                        f.truncate()
                        break
            finally:
                fcntl.flock(f.fileno(), fcntl.LOCK_UN)

        self._items = valid_entries[-self._max_size :]
        logger.info(
            "Hydrated %d DLQ records from persistent storage into memory (%d unique keys tracked).",
            len(self._items),
            len(self._seen_keys),
        )

    def record_failure(
        self,
        raw_payload: Any,
        error: str,
        vehicle_id: Optional[str] = None,
        source: str = "condense-kafka",
        topic: Optional[str] = None,
        partition: Optional[int] = None,
        offset: Optional[int] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> DeadLetterEvent:
        """
        Durably records a failure to disk with POSIX advisory lock and os.fsync.
        Prevents duplicate entries across Kafka replay cycles.
        """
        if topic is not None and partition is not None and offset is not None:
            dlq_id = f"{topic}:{partition}:{offset}"
        else:
            dlq_id = str(uuid.uuid4())

        # Duplicate DLQ entry prevention across Kafka replays
        if dlq_id in self._seen_keys:
            logger.info("DLQ entry '%s' already recorded durably; skipping duplicate append.", dlq_id)
            for item in self._items:
                if item.dlq_id == dlq_id:
                    return item
            return DeadLetterEvent(
                raw_payload=raw_payload,
                error_reason=error,
                dlq_id=dlq_id,
                vehicle_id=vehicle_id,
                source=source,
                metadata=metadata,
            )

        event = DeadLetterEvent(
            raw_payload=raw_payload,
            error_reason=error,
            dlq_id=dlq_id,
            vehicle_id=vehicle_id,
            source=source,
            metadata=metadata,
        )

        # 1. Update in-memory ring buffer
        self._items.append(event)
        if len(self._items) > self._max_size:
            self._items.pop(0)
        self._seen_keys.add(dlq_id)

        # 2. Append to persistent file with POSIX lock & fsync
        line = json.dumps(event.to_dict(), default=str) + "\n"
        try:
            with open(self.storage_path, "a", encoding="utf-8") as f:
                fcntl.flock(f.fileno(), fcntl.LOCK_EX)
                try:
                    f.write(line)
                    f.flush()
                    os.fsync(f.fileno())
                finally:
                    fcntl.flock(f.fileno(), fcntl.LOCK_UN)
        except Exception as exc:
            logger.critical("FATAL: Failed to write DLQ record to persistent storage '%s': %s", self.storage_path, exc)
            raise RuntimeError(f"DLQ persistent storage failure: {exc}") from exc

        logger.warning("Telemetry packet durably pushed to DLQ [%s]: %s", dlq_id, error)
        return event

    def clear(self) -> None:
        """Clears memory buffer and truncates persistent storage file."""
        self._items.clear()
        self._seen_keys.clear()
        if os.path.exists(self.storage_path):
            with open(self.storage_path, "w", encoding="utf-8") as f:
                fcntl.flock(f.fileno(), fcntl.LOCK_EX)
                try:
                    f.truncate(0)
                finally:
                    fcntl.flock(f.fileno(), fcntl.LOCK_UN)


default_dlq = PersistentDeadLetterQueue()


def normalize_condense_payload(
    raw_data: Union[str, bytes, Dict[str, Any]],
    asset_mapping: Optional[Dict[str, str]] = None,
    map_assets: bool = True,
    dlq: Optional[DeadLetterQueue] = None,
    topic: Optional[str] = None,
    partition: Optional[int] = None,
    offset: Optional[int] = None,
) -> Optional[TelemetryEventInput]:
    """
    Transforms a raw Condense Kafka streaming JSON payload into an authoritative
    TelemetryEventInput model with validation and deterministic identity derivation.

    Guarantees:
    - Derives a deterministic UUIDv5 event_id when none is supplied in the stream.
    - Flattens nested GPS structures (e.g. {"gps": {"latitude": ..., "longitude": ...}}).
    - Resolves simulator asset identifiers (TRUCK_001 -> FF-104) while accepting raw codes.
    - Captures multi-wheel tyre pressures, instantaneous fuel consumption, and powertrain metrics.
    - Pushes invalid or corrupted payloads to the Dead Letter Queue without halting consumer loops.
    """
    target_dlq = dlq or default_dlq
    active_mapping = asset_mapping if asset_mapping is not None else DEFAULT_ASSET_MAPPING

    # 1. Parse JSON if string or bytes
    payload: Dict[str, Any]
    if isinstance(raw_data, (bytes, bytearray)):
        try:
            payload = json.loads(raw_data.decode("utf-8"))
        except Exception as exc:
            target_dlq.record_failure(
                raw_data,
                f"UTF-8/JSON decode failed: {exc}",
                topic=topic,
                partition=partition,
                offset=offset,
            )
            return None
    elif isinstance(raw_data, str):
        try:
            payload = json.loads(raw_data)
        except Exception as exc:
            target_dlq.record_failure(
                raw_data,
                f"JSON parse failed: {exc}",
                topic=topic,
                partition=partition,
                offset=offset,
            )
            return None
    elif isinstance(raw_data, dict):
        payload = raw_data
    else:
        target_dlq.record_failure(
            raw_data,
            f"Unsupported payload type: {type(raw_data)}",
            topic=topic,
            partition=partition,
            offset=offset,
        )
        return None

    try:
        # 2. Extract and resolve vehicle/asset identifier
        raw_asset_id = payload.get("asset_id") or payload.get("vehicle_id")
        if not raw_asset_id:
            raise ValueError("Payload missing both 'asset_id' and 'vehicle_id'")

        vehicle_id = active_mapping.get(raw_asset_id, raw_asset_id) if map_assets else raw_asset_id

        # 3. Extract and normalize timestamp
        raw_ts = payload.get("timestamp")
        if not raw_ts:
            raise ValueError("Payload missing 'timestamp'")

        # 4. Extract GPS coordinates
        latitude: Optional[float] = None
        longitude: Optional[float] = None

        if "gps" in payload and isinstance(payload["gps"], dict):
            latitude = payload["gps"].get("latitude")
            longitude = payload["gps"].get("longitude")
        else:
            latitude = payload.get("latitude")
            longitude = payload.get("longitude")

        if latitude is None or longitude is None:
            raise ValueError("Payload missing latitude and longitude coordinates")

        # 5. Extract Kinematics
        speed = payload.get("speed_kmh")
        if speed is None:
            speed = payload.get("speed", 0.0)

        heading = payload.get("heading_deg")
        if heading is None:
            heading = payload.get("heading", 0.0)
        # Normalize heading into [0.0, 360.0)
        heading = float(heading) % 360.0

        # 6. Derive deterministic UUIDv5 event_id if not present
        event_id: uuid.UUID
        if "event_id" in payload and payload["event_id"]:
            try:
                event_id = uuid.UUID(str(payload["event_id"]))
            except ValueError:
                event_id = uuid.uuid5(FLEETFORGE_NAMESPACE, f"{raw_asset_id}:{raw_ts}")
        else:
            event_id = uuid.uuid5(FLEETFORGE_NAMESPACE, f"{raw_asset_id}:{raw_ts}")

        # 7. Extract Sensor Metrics
        fuel_level = payload.get("fuel_level_pct")
        if fuel_level is None:
            fuel_level = payload.get("fuel_level")

        fuel_consumption_lph = payload.get("fuel_consumption_lph")
        odometer_km = payload.get("odometer_km")
        trip_distance_km = payload.get("trip_distance_km")

        tyre_front_psi = payload.get("tyre_pressure_front_psi")
        tyre_rear_psi = payload.get("tyre_pressure_rear_psi")
        tire_pressure_psi = payload.get("tire_pressure_psi")
        if tire_pressure_psi is None and tyre_front_psi is not None:
            tire_pressure_psi = tyre_front_psi

        engine_temp = payload.get("engine_temp_c")
        if engine_temp is None:
            engine_temp = payload.get("engine_temperature_c") or payload.get("engine_temperature")

        coolant_temp = payload.get("coolant_temp_c")
        engine_rpm = payload.get("engine_rpm")
        battery_voltage = payload.get("battery_voltage")
        battery_soc = payload.get("battery_soc")

        # 8. Construct validated TelemetryEventInput
        event_input = TelemetryEventInput(
            event_id=event_id,
            vehicle_id=str(vehicle_id),
            timestamp=raw_ts,
            latitude=float(latitude),
            longitude=float(longitude),
            speed=float(speed),
            heading=float(heading),
            battery_soc=float(battery_soc) if battery_soc is not None else None,
            fuel_level=float(fuel_level) if fuel_level is not None else None,
            fuel_consumption_lph=float(fuel_consumption_lph) if fuel_consumption_lph is not None else None,
            odometer_km=float(odometer_km) if odometer_km is not None else None,
            trip_distance_km=float(trip_distance_km) if trip_distance_km is not None else None,
            engine_temperature=float(engine_temp) if engine_temp is not None else None,
            tire_pressure_psi=float(tire_pressure_psi) if tire_pressure_psi is not None else None,
            tyre_pressure_front_psi=float(tyre_front_psi) if tyre_front_psi is not None else None,
            tyre_pressure_rear_psi=float(tyre_rear_psi) if tyre_rear_psi is not None else None,
            coolant_temp_c=float(coolant_temp) if coolant_temp is not None else None,
            engine_rpm=int(engine_rpm) if engine_rpm is not None else None,
            battery_voltage=float(battery_voltage) if battery_voltage is not None else None,
            anomaly_score=float(payload.get("anomaly_score", 0.0)),
            raw_payload=payload,
        )
        return event_input

    except (ValueError, TypeError, ValidationError) as err:
        target_dlq.record_failure(
            payload,
            f"Normalization validation error: {err}",
            topic=topic,
            partition=partition,
            offset=offset,
        )
        return None
