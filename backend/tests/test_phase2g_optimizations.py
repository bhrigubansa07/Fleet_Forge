import asyncio
import os
import uuid
import pytest
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, AsyncMock

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, DataError

from app.modules.telemetry.schemas import TelemetryEventInput, TelemetryBatchIngestRequest
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import (
    SQLAlchemyTelemetryRepository,
    InMemoryTelemetryRepository,
)
from app.modules.telemetry.service import TelemetryService, VehicleRegistryCache
from app.modules.telemetry.normalizer import DeadLetterQueue, PersistentDeadLetterQueue
from app.modules.telemetry.kafka_handler import KafkaIngestionHandler
from app.modules.fuel.models import FuelRecord, FuelTheftAlert, RefuellingEvent
from app.modules.fuel.repository import InMemoryFuelRepository, SQLAlchemyFuelRepository
from app.modules.fuel.service import FuelService, FuelBaselineCache
from app.modules.tyres.models import TyreRecord, TyreAlert, TyreWearEstimate
from app.modules.tyres.repository import InMemoryTyreRepository, SQLAlchemyTyreRepository
from app.modules.tyres.service import TyreService, TyreBaselineCache
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus


def make_event(
    vehicle_id: str,
    timestamp: datetime,
    speed: float = 60.0,
    heading: float = 90.0,
    fuel_level: float = 85.0,
    front_psi: float = 35.0,
    rear_psi: float = 35.0,
    odometer_km: float = 10000.0,
    event_id: Optional[uuid.UUID] = None,
) -> TelemetryEventInput:
    return TelemetryEventInput(
        event_id=event_id or uuid.uuid4(),
        vehicle_id=vehicle_id,
        timestamp=timestamp,
        latitude=37.7749,
        longitude=-122.4194,
        speed=speed,
        heading=heading,
        fuel_level=fuel_level,
        fuel_consumption_lph=28.0,
        odometer_km=odometer_km,
        tire_pressure_psi=front_psi,
        tyre_pressure_front_psi=front_psi,
        tyre_pressure_rear_psi=rear_psi,
        raw_payload={"test": True},
    )


# -------------------------------------------------------------------------
# 1. Bulk Tyre Wear UPSERT Tests
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_bulk_tyre_wear_upsert_logic():
    """Verify that bulk_save_wear_estimates deduplicates in-batch and saves latest estimate per vehicle."""
    repo = InMemoryTyreRepository()
    now = datetime.now(timezone.utc)

    e1 = TyreWearEstimate(
        vehicle_id="FF-104",
        estimated_tread_depth_mm=7.0,
        wear_percentage=15.0,
        last_service_odometer_km=10000.0,
        updated_at=now - timedelta(seconds=10),
    )
    e2 = TyreWearEstimate(
        vehicle_id="FF-104",
        estimated_tread_depth_mm=6.8,
        wear_percentage=18.0,
        last_service_odometer_km=12000.0,
        updated_at=now,
    )
    e3 = TyreWearEstimate(
        vehicle_id="FF-219",
        estimated_tread_depth_mm=7.5,
        wear_percentage=10.0,
        last_service_odometer_km=5000.0,
        updated_at=now,
    )

    saved = await repo.bulk_save_wear_estimates([e1, e2, e3])
    assert len(saved) == 2  # Deduplicated down to 2 distinct vehicles

    saved_104 = await repo.get_wear_estimate("FF-104")
    assert saved_104 is not None
    assert saved_104.estimated_tread_depth_mm == 6.8
    assert saved_104.wear_percentage == 18.0

    saved_219 = await repo.get_wear_estimate("FF-219")
    assert saved_219 is not None
    assert saved_219.estimated_tread_depth_mm == 7.5


# -------------------------------------------------------------------------
# 2. Bulk Vehicle State Update & Monotonicity & Protected Status Tests
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_vehicle_state_status_transitions():
    """Verify state transitions: speed > 1.0 -> MOVING, speed == 0.0 -> STOPPED."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104"])
    now = datetime.now(timezone.utc)

    # Initial STOPPED
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-104",
        current_speed=0.0,
        latitude=37.77,
        longitude=-122.41,
        heading=0.0,
        timestamp=now,
    )
    veh = await repo.get_vehicle("FF-104")
    assert veh.status == VehicleStatus.STOPPED
    assert veh.current_speed == 0.0

    # Transition to MOVING
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-104",
        current_speed=45.0,
        latitude=37.78,
        longitude=-122.42,
        heading=90.0,
        timestamp=now + timedelta(seconds=1),
    )
    veh = await repo.get_vehicle("FF-104")
    assert veh.status == VehicleStatus.MOVING
    assert veh.current_speed == 45.0


@pytest.mark.asyncio
async def test_protected_vehicle_status_immunity():
    """CRITICAL: Telemetry must NEVER overwrite WARNING, CRITICAL, or MAINTENANCE status."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104", "FF-219", "FF-302"])
    now = datetime.now(timezone.utc)

    # Set vehicles to protected statuses
    v1 = await repo.get_vehicle("FF-104")
    v1.status = VehicleStatus.WARNING

    v2 = await repo.get_vehicle("FF-219")
    v2.status = VehicleStatus.CRITICAL

    v3 = await repo.get_vehicle("FF-302")
    v3.status = VehicleStatus.MAINTENANCE

    # Ingest telemetry with high speed (> 1.0 km/h)
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-104",
        current_speed=80.0,
        latitude=37.77,
        longitude=-122.41,
        heading=90.0,
        timestamp=now,
    )
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-219",
        current_speed=0.0,
        latitude=37.77,
        longitude=-122.41,
        heading=90.0,
        timestamp=now,
    )
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-302",
        current_speed=65.0,
        latitude=37.77,
        longitude=-122.41,
        heading=90.0,
        timestamp=now,
    )

    # Verify protected statuses were IMMUNE to change
    assert (await repo.get_vehicle("FF-104")).status == VehicleStatus.WARNING
    assert (await repo.get_vehicle("FF-219")).status == VehicleStatus.CRITICAL
    assert (await repo.get_vehicle("FF-302")).status == VehicleStatus.MAINTENANCE


@pytest.mark.asyncio
async def test_out_of_order_event_monotonicity():
    """Verify that older historical events do NOT overwrite newer vehicle state."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104"])
    t_new = datetime(2026, 11, 29, 2, 0, 0, tzinfo=timezone.utc)
    t_old = datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc)

    # Newer event establishes state
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-104",
        current_speed=70.0,
        latitude=37.80,
        longitude=-122.40,
        heading=180.0,
        timestamp=t_new,
    )
    veh = await repo.get_vehicle("FF-104")
    assert veh.current_speed == 70.0
    assert veh.last_telemetry_timestamp == t_new

    # Out-of-order older event arrives
    await repo.update_vehicle_latest_state(
        vehicle_id="FF-104",
        current_speed=10.0,
        latitude=37.00,
        longitude=-122.00,
        heading=0.0,
        timestamp=t_old,
    )

    # State must remain at t_new
    veh = await repo.get_vehicle("FF-104")
    assert veh.current_speed == 70.0
    assert veh.latitude == 37.80
    assert veh.last_telemetry_timestamp == t_new


# -------------------------------------------------------------------------
# 3. Duplicate and Replay Handling
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_duplicate_and_replay_suppression():
    """Verify that identical event_id or (vehicle_id, timestamp) are suppressed as duplicates."""
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104"])
    service = TelemetryService(repository=repo)
    t0 = datetime.now(timezone.utc)
    eid = uuid.uuid4()

    ev1 = make_event("FF-104", timestamp=t0, event_id=eid)
    ev2 = make_event("FF-104", timestamp=t0, event_id=eid)  # Duplicate in same batch

    req = TelemetryBatchIngestRequest(schema_version="2.0", source="test", events=[ev1, ev2])
    res = await service.ingest_batch(req, allow_partial=True)

    assert res.ingested_count == 1
    assert res.duplicate_count == 1

    # Replay in second batch
    res2 = await service.ingest_batch(req, allow_partial=True)
    assert res2.ingested_count == 0
    assert res2.duplicate_count == 2


# -------------------------------------------------------------------------
# 4. Safe Baseline Caching & Rollback Consistency
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_fuel_baseline_cache_two_phase_commit():
    """Verify that baseline caches are only updated upon commit_pending_baselines."""
    cache = FuelBaselineCache()
    repo = InMemoryFuelRepository()
    service = FuelService(repository=repo, baseline_cache=cache)
    t0 = datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 11, 29, 1, 1, 0, tzinfo=timezone.utc)

    # Initially cache is empty
    assert cache.get("FF-104") is None

    ev1 = make_event("FF-104", timestamp=t0, fuel_level=80.0)
    await service.process_batch([ev1])

    # Cache must still be uncommitted until commit_pending_baselines is called
    assert cache.get("FF-104") is None

    # Simulate successful DB commit
    service.commit_pending_baselines()
    cached = cache.get("FF-104")
    assert cached is not None
    assert cached.fuel_level_pct == 80.0
    assert cached.timestamp == t0

    # Second batch with error / rollback simulation
    ev2 = make_event("FF-104", timestamp=t1, fuel_level=78.0)
    await service.process_batch([ev2])

    # Simulate error -> discard pending baselines
    service.discard_pending_baselines()

    # Authoritative cache must retain t0 state, NOT uncommitted t1 state
    cached_after_discard = cache.get("FF-104")
    assert cached_after_discard.timestamp == t0
    assert cached_after_discard.fuel_level_pct == 80.0


@pytest.mark.asyncio
async def test_tyre_baseline_cache_two_phase_commit():
    """Verify that tyre baseline cache is only updated upon commit_pending_baselines."""
    cache = TyreBaselineCache()
    repo = InMemoryTyreRepository()
    service = TyreService(repository=repo, baseline_cache=cache)
    t0 = datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc)

    assert cache.get("FF-104") is None
    ev = make_event("FF-104", timestamp=t0, front_psi=34.0, rear_psi=34.0)
    await service.process_batch([ev])

    # Uncommitted
    assert cache.get("FF-104") is None

    # Commit
    service.commit_pending_baselines()
    assert cache.get("FF-104") is not None
    assert cache.get("FF-104").pressure_front_psi == 34.0


# -------------------------------------------------------------------------
# 5. Chronological Class A / Class B Calculations
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_fuel_class_a_historical_isolation():
    """Verify Class A (historical out-of-order) events do not trigger false theft alerts or baseline regression."""
    cache = FuelBaselineCache()
    repo = InMemoryFuelRepository()
    service = FuelService(repository=repo, baseline_cache=cache)

    t_base = datetime(2026, 11, 29, 2, 0, 0, tzinfo=timezone.utc)
    t_hist = datetime(2026, 11, 29, 1, 50, 0, tzinfo=timezone.utc)

    # Establish baseline at 85%
    base_rec = FuelRecord(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        timestamp=t_base,
        fuel_level_pct=85.0,
        fuel_remaining_litres=340.0,
    )
    cache.put_many({"FF-104": base_rec})

    # Historical event arrives at 70% (15% drop compared to baseline, but timestamp is EARLIER)
    hist_ev = make_event("FF-104", timestamp=t_hist, fuel_level=70.0, speed=0.0)
    res = await service.process_batch([hist_ev])

    # Must be categorized as Class A: saved without alerts, no baseline regression
    assert len(res["records"]) == 1
    assert len(res["theft_alerts"]) == 0
    service.commit_pending_baselines()

    # Cached baseline must still be 85% at t_base (no regression!)
    assert cache.get("FF-104").timestamp == t_base
    assert cache.get("FF-104").fuel_level_pct == 85.0


@pytest.mark.asyncio
async def test_fuel_class_b_theft_alert():
    """Verify Class B (forward) event with sudden fuel drop triggers FuelTheftAlert."""
    cache = FuelBaselineCache()
    repo = InMemoryFuelRepository()
    service = FuelService(repository=repo, baseline_cache=cache)

    t_base = datetime(2026, 11, 29, 2, 0, 0, tzinfo=timezone.utc)
    t_forward = t_base + timedelta(seconds=60)

    base_rec = FuelRecord(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        timestamp=t_base,
        fuel_level_pct=85.0,
        fuel_remaining_litres=340.0,
    )
    cache.put_many({"FF-104": base_rec})

    # Forward event: 10% drop in 60s while stopped (< 5 km/h) -> Sudden Drop / Theft
    fwd_ev = make_event("FF-104", timestamp=t_forward, fuel_level=75.0, speed=0.0)
    res = await service.process_batch([fwd_ev])

    assert len(res["records"]) == 1
    assert len(res["theft_alerts"]) == 1
    assert res["theft_alerts"][0].vehicle_id == "FF-104"
    assert res["theft_alerts"][0].drop_percentage == 10.0


# -------------------------------------------------------------------------
# 6. DLQ Durability and Recovery Tests
# -------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_dlq_recording_for_unregistered_vehicle(tmp_path):
    """Verify that unregistered vehicle events are routed to DLQ with fsync."""
    wal_file = str(tmp_path / "dlq_test.wal")
    dlq = PersistentDeadLetterQueue(storage_path=wal_file)
    repo = InMemoryTelemetryRepository(registered_vehicles=["FF-104"])
    service = TelemetryService(repository=repo)

    now = datetime.now(timezone.utc)
    valid_ev = make_event("FF-104", timestamp=now)
    unreg_ev = make_event("UNKNOWN_BUS_999", timestamp=now)

    req = TelemetryBatchIngestRequest(
        schema_version="2.0",
        source="test",
        events=[valid_ev, unreg_ev],
    )
    res = await service.ingest_batch(req, allow_partial=True, dlq=dlq)

    assert res.ingested_count == 1
    recent = dlq.get_recent(limit=10)
    assert len(recent) == 1
    assert recent[0]["vehicle_id"] == "UNKNOWN_BUS_999"
    assert "rejected" in recent[0]["error_reason"]

    # Verify durability across hydration
    dlq2 = PersistentDeadLetterQueue(storage_path=wal_file)
    assert len(dlq2.get_recent(limit=10)) == 1
