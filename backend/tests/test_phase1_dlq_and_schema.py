import json
import os
import shutil
import tempfile
import threading
from datetime import datetime, timezone
import pytest
from sqlalchemy import inspect

from app.modules.fleet.models import Vehicle
from app.modules.telemetry.normalizer import (
    DeadLetterEvent,
    PersistentDeadLetterQueue,
    normalize_condense_payload,
)


def test_vehicle_model_has_last_telemetry_timestamp():
    """Verify Vehicle SQLAlchemy model has last_telemetry_timestamp column defined properly."""
    mapper = inspect(Vehicle)
    assert "last_telemetry_timestamp" in mapper.columns
    col = mapper.columns["last_telemetry_timestamp"]
    assert col.nullable is True
    assert col.index is True


def test_dlq_storage_verification_and_persistence():
    """Verify PersistentDeadLetterQueue creates path, writes records and fsyncs."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "wal", "dlq.jsonl")
        dlq = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=10)

        assert os.path.exists(dlq_file)

        # Record a failure
        event = dlq.record_failure(
            raw_payload={"foo": "bar"},
            error="Malformed packet",
            vehicle_id="FF-104",
            topic="test-topic",
            partition=0,
            offset=101,
        )

        assert event.dlq_id == "test-topic:0:101"
        assert len(dlq.get_recent()) == 1

        # Verify on-disk file content
        with open(dlq_file, "r", encoding="utf-8") as f:
            lines = f.readlines()
            assert len(lines) == 1
            data = json.loads(lines[0])
            assert data["dlq_id"] == "test-topic:0:101"
            assert data["vehicle_id"] == "FF-104"
            assert data["error_reason"] == "Malformed packet"
            assert data["raw_payload"] == {"foo": "bar"}
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_dlq_deduplication_on_kafka_replay():
    """Verify replayed messages with identical topic:partition:offset do not duplicate in DLQ."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "dlq.jsonl")
        dlq = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=10)

        # Initial failure
        event1 = dlq.record_failure(
            raw_payload={"bad": 1},
            error="Bad field",
            topic="fleetforge_vehicle_telemetry",
            partition=1,
            offset=502,
        )

        # Replayed failure (identical topic:partition:offset)
        event2 = dlq.record_failure(
            raw_payload={"bad": 1},
            error="Bad field",
            topic="fleetforge_vehicle_telemetry",
            partition=1,
            offset=502,
        )

        assert event1.dlq_id == event2.dlq_id == "fleetforge_vehicle_telemetry:1:502"

        # Memory buffer must have 1 entry
        assert len(dlq.get_recent()) == 1

        # File must contain exactly 1 entry
        with open(dlq_file, "r", encoding="utf-8") as f:
            lines = f.readlines()
            assert len(lines) == 1
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_dlq_crash_recovery_and_hydration():
    """Verify in-memory buffer and seen_keys index hydrate accurately from disk after restart."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "dlq.jsonl")
        dlq1 = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=5)

        for i in range(10):
            dlq1.record_failure(
                raw_payload={"msg": i},
                error=f"Error {i}",
                topic="topicA",
                partition=0,
                offset=i,
            )

        # Buffer capped at max_size=5
        assert len(dlq1.get_recent()) == 5
        assert dlq1.get_recent()[-1]["error_reason"] == "Error 9"

        # Simulate backend restart by creating a new DLQ instance pointing to same file
        dlq2 = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=5)

        # Hydrated buffer must contain the latest 5 entries
        recent = dlq2.get_recent()
        assert len(recent) == 5
        assert recent[-1]["error_reason"] == "Error 9"
        assert recent[0]["error_reason"] == "Error 5"

        # Seen keys index must contain all 10 offsets to prevent replay duplicates
        for i in range(10):
            assert f"topicA:0:{i}" in dlq2._seen_keys
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_dlq_incomplete_line_recovery():
    """Verify graceful recovery and truncation when a trailing line is corrupted mid-write."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "dlq.jsonl")

        # Manually write two valid lines and one truncated/damaged trailing line
        valid_entry_1 = json.dumps({"dlq_id": "valid:0:1", "error_reason": "err1", "received_at": datetime.now(timezone.utc).isoformat()})
        valid_entry_2 = json.dumps({"dlq_id": "valid:0:2", "error_reason": "err2", "received_at": datetime.now(timezone.utc).isoformat()})
        truncated_line = '{"dlq_id": "valid:0:3", "error_reason": "partial json string without clo'

        with open(dlq_file, "w", encoding="utf-8") as f:
            f.write(valid_entry_1 + "\n")
            f.write(valid_entry_2 + "\n")
            f.write(truncated_line)  # Damaged line without closing brace or newline

        # Instantiate queue: must recover cleanly, hydrate 2 entries, and truncate damaged bytes
        dlq = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=10)

        assert len(dlq.get_recent()) == 2
        assert dlq.get_recent()[0]["dlq_id"] == "valid:0:1"
        assert dlq.get_recent()[1]["dlq_id"] == "valid:0:2"

        # Verify that appending a new line works cleanly and the file is uncorrupted
        dlq.record_failure(
            raw_payload={"foo": "new"},
            error="err3",
            topic="valid",
            partition=0,
            offset=3,
        )

        with open(dlq_file, "r", encoding="utf-8") as f:
            lines = f.readlines()
            assert len(lines) == 3
            for line in lines:
                json.loads(line)  # All lines must be valid JSON
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_dlq_concurrent_appends():
    """Verify POSIX advisory locking handles concurrent multi-threaded writes without corruption."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "dlq.jsonl")
        dlq = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=500)

        num_threads = 10
        records_per_thread = 20

        def worker(thread_idx: int):
            for i in range(records_per_thread):
                dlq.record_failure(
                    raw_payload={"thread": thread_idx, "i": i},
                    error=f"Thread {thread_idx} error {i}",
                    topic="concurrent-topic",
                    partition=thread_idx,
                    offset=i,
                )

        threads = [threading.Thread(target=worker, args=(t,)) for t in range(num_threads)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        # All records must be present and parseable
        with open(dlq_file, "r", encoding="utf-8") as f:
            lines = f.readlines()
            assert len(lines) == num_threads * records_per_thread
            for line in lines:
                data = json.loads(line)
                assert "dlq_id" in data
                assert "concurrent-topic:" in data["dlq_id"]
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def test_normalizer_integrates_with_persistent_dlq():
    """Verify normalize_condense_payload pushes invalid packets into PersistentDeadLetterQueue."""
    temp_dir = tempfile.mkdtemp()
    try:
        dlq_file = os.path.join(temp_dir, "dlq.jsonl")
        dlq = PersistentDeadLetterQueue(storage_path=dlq_file, max_size=10)

        # Malformed payload (missing coordinates and timestamp)
        bad_payload = {"asset_id": "TRUCK_001", "speed_kmh": 50.0}
        result = normalize_condense_payload(bad_payload, dlq=dlq)

        assert result is None
        assert len(dlq.get_recent()) == 1
        assert "missing 'timestamp'" in dlq.get_recent()[0]["error_reason"].lower()

        # Verify disk persistence
        with open(dlq_file, "r", encoding="utf-8") as f:
            lines = f.readlines()
            assert len(lines) == 1
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
