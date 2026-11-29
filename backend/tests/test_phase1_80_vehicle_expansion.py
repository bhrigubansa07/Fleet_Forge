"""
FleetForge — Phase 1: 80-Vehicle Registry Expansion Test Suite.
Validates mapping definitions, asset normalization, uniqueness constraints,
and seed idempotency.
"""
import uuid
from datetime import datetime, timezone
import pytest
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from app.core.database import Base
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus
from app.modules.fleet.seed import (
    EXPANSION_FLEET_MODELS,
    generate_expansion_vehicle_definitions,
    seed_expansion_vehicles,
)
from app.modules.telemetry.normalizer import (
    DEFAULT_ASSET_MAPPING,
    normalize_condense_payload,
)


def test_asset_mapping_counts_and_uniqueness():
    """Verify exactly 80 mappings exist, with unique keys and values."""
    # 1. Total count is exactly 80
    assert len(DEFAULT_ASSET_MAPPING) == 80

    # 2. All keys (TRUCK_001..TRUCK_080) are unique
    assert len(set(DEFAULT_ASSET_MAPPING.keys())) == 80

    # 3. All values (FF-104..FF-508, FF-606..FF-680) are unique
    assert len(set(DEFAULT_ASSET_MAPPING.values())) == 80


def test_baseline_five_mappings_preserved():
    """Verify existing five vehicle mappings remain exactly as defined."""
    expected_baseline = {
        "TRUCK_001": "FF-104",
        "TRUCK_002": "FF-219",
        "TRUCK_003": "FF-302",
        "TRUCK_004": "FF-415",
        "TRUCK_005": "FF-508",
    }
    for asset_id, expected_vid in expected_baseline.items():
        assert DEFAULT_ASSET_MAPPING[asset_id] == expected_vid


def test_expansion_75_mappings_sequential_and_accurate():
    """Verify TRUCK_006 through TRUCK_080 map sequentially to FF-606 through FF-680."""
    for i in range(6, 81):
        asset_id = f"TRUCK_{i:03d}"
        expected_vid = f"FF-{600 + i}"
        assert asset_id in DEFAULT_ASSET_MAPPING
        assert DEFAULT_ASSET_MAPPING[asset_id] == expected_vid


def test_expansion_vehicle_definitions_uniqueness_and_composition():
    """Verify the 75 generated vehicle definitions satisfy all constraints."""
    defs = generate_expansion_vehicle_definitions()
    assert len(defs) == 75

    vehicle_ids = [d["vehicle_id"] for d in defs]
    reg_nums = [d["registration_number"] for d in defs]
    asset_ids = [d["simulator_asset_id"] for d in defs]

    # Uniqueness
    assert len(set(vehicle_ids)) == 75
    assert len(set(reg_nums)) == 75
    assert len(set(asset_ids)) == 75

    # Check first and last item
    assert defs[0]["vehicle_id"] == "FF-606"
    assert defs[0]["registration_number"] == "CA-606-FF"
    assert defs[0]["simulator_asset_id"] == "TRUCK_006"

    assert defs[-1]["vehicle_id"] == "FF-680"
    assert defs[-1]["registration_number"] == "CA-680-FF"
    assert defs[-1]["simulator_asset_id"] == "TRUCK_080"

    # Status, kinematics, and timestamps
    for d in defs:
        assert d["status"] == VehicleStatus.IDLE
        assert d["current_speed"] == 0.0
        assert d["last_telemetry_timestamp"] is None
        assert d["latitude"] is not None
        assert d["longitude"] is not None
        assert d["make"] in [m["make"] for m in EXPANSION_FLEET_MODELS]
        assert d["model"] in [m["model"] for m in EXPANSION_FLEET_MODELS]


def test_normalizer_resolves_all_mappings():
    """Verify normalizer resolves all 80 asset codes correctly."""
    # Test baseline vehicle
    payload_baseline = {
        "asset_id": "TRUCK_001",
        "timestamp": "2026-11-28T14:00:00Z",
        "gps": {"latitude": 12.08, "longitude": 76.12},
        "speed_kmh": 45.0,
    }
    event_1 = normalize_condense_payload(payload_baseline)
    assert event_1 is not None
    assert event_1.vehicle_id == "FF-104"

    # Test expansion vehicle (e.g. TRUCK_042 -> FF-642)
    payload_exp = {
        "asset_id": "TRUCK_042",
        "timestamp": "2026-11-28T14:00:00Z",
        "gps": {"latitude": 17.38, "longitude": 78.48},
        "speed_kmh": 60.0,
    }
    event_42 = normalize_condense_payload(payload_exp)
    assert event_42 is not None
    assert event_42.vehicle_id == "FF-642"

    # Test boundary expansion vehicle TRUCK_080 -> FF-680
    payload_80 = {
        "asset_id": "TRUCK_080",
        "timestamp": "2026-11-28T14:00:00Z",
        "gps": {"latitude": 28.36, "longitude": 79.42},
        "speed_kmh": 0.0,
    }
    event_80 = normalize_condense_payload(payload_80)
    assert event_80 is not None
    assert event_80.vehicle_id == "FF-680"


def test_normalizer_unknown_asset_fallback():
    """Verify unknown assets fall back to raw asset ID without failure."""
    payload_unknown = {
        "asset_id": "TRUCK_999",
        "timestamp": "2026-11-28T14:00:00Z",
        "gps": {"latitude": 12.08, "longitude": 76.12},
        "speed_kmh": 20.0,
    }
    event = normalize_condense_payload(payload_unknown)
    assert event is not None
    assert event.vehicle_id == "TRUCK_999"


class MockAsyncSession:
    """Mock SQLAlchemy AsyncSession for isolated fleet seed testing."""

    def __init__(self, initial_vehicles: Optional[List[Vehicle]] = None):
        self.vehicles: Dict[str, Vehicle] = {}
        if initial_vehicles:
            for v in initial_vehicles:
                self.vehicles[v.vehicle_id] = v
        self.flushed = False

    async def execute(self, stmt):
        class MockResult:
            def __init__(self, rows):
                self._rows = rows

            def fetchall(self):
                return self._rows

            def scalar_one(self):
                return len(self._rows)

        rows = [(v.vehicle_id, v.registration_number) for v in self.vehicles.values()]
        return MockResult(rows)

    def add(self, entity: Vehicle):
        self.vehicles[entity.vehicle_id] = entity

    async def flush(self):
        self.flushed = True


@pytest.mark.asyncio
async def test_seed_expansion_vehicles_idempotency_and_preservation():
    """
    Simulate database seed with existing baseline vehicles, verifying:
    1. Baseline vehicles are never overwritten.
    2. Exactly 75 new vehicles are created.
    3. Re-executing seed skips existing vehicles with zero duplicates.
    4. Vehicle attributes are properly assigned (IDLE status, NULL timestamp).
    """
    now = datetime.now(timezone.utc)

    # 1. Pre-seed 5 baseline vehicles
    baseline_vehicles = [
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-104",
            vehicle_type="Delivery Van",
            registration_number="CA-104-FF",
            make="Ford",
            model="E-Transit",
            status=VehicleStatus.MOVING,
            current_speed=45.0,
            latitude=12.08,
            longitude=76.12,
            last_telemetry_timestamp=now,
        ),
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-219",
            vehicle_type="Heavy Commercial",
            registration_number="CA-219-FF",
            make="Volvo",
            model="VNL 860",
            status=VehicleStatus.STOPPED,
            current_speed=0.0,
            latitude=12.81,
            longitude=74.65,
            last_telemetry_timestamp=now,
        ),
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-302",
            vehicle_type="Cargo Van",
            registration_number="CA-302-FF",
            make="Mercedes-Benz",
            model="Sprinter",
            status=VehicleStatus.MOVING,
            current_speed=20.0,
            latitude=17.95,
            longitude=78.14,
            last_telemetry_timestamp=now,
        ),
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-415",
            vehicle_type="Heavy Commercial",
            registration_number="CA-415-FF",
            make="Kenworth",
            model="T680",
            status=VehicleStatus.MOVING,
            current_speed=35.0,
            latitude=18.30,
            longitude=73.99,
            last_telemetry_timestamp=now,
        ),
        Vehicle(
            id=uuid.uuid4(),
            vehicle_id="FF-508",
            vehicle_type="Heavy Commercial",
            registration_number="CA-508-FF",
            make="Freightliner",
            model="Cascadia",
            status=VehicleStatus.STOPPED,
            current_speed=0.0,
            latitude=28.36,
            longitude=79.78,
            last_telemetry_timestamp=now,
        ),
    ]

    session = MockAsyncSession(baseline_vehicles)
    assert len(session.vehicles) == 5

    # 2. Run first seed
    res1 = await seed_expansion_vehicles(session)
    assert res1["definitions_count"] == 75
    assert res1["created_count"] == 75
    assert res1["skipped_count"] == 0
    assert res1["total_vehicles_registered"] == 80
    assert len(session.vehicles) == 80

    # Verify baseline vehicle state was preserved
    v104 = session.vehicles["FF-104"]
    assert v104.current_speed == 45.0
    assert v104.status == VehicleStatus.MOVING
    assert v104.last_telemetry_timestamp == now

    # Verify new vehicle has IDLE and NULL last_telemetry_timestamp
    v606 = session.vehicles["FF-606"]
    assert v606.status == VehicleStatus.IDLE
    assert v606.current_speed == 0.0
    assert v606.last_telemetry_timestamp is None
    assert v606.registration_number == "CA-606-FF"

    # 3. Test IDEMPOTENCY: Run seed second time
    res2 = await seed_expansion_vehicles(session)
    assert res2["created_count"] == 0
    assert res2["skipped_count"] == 75
    assert res2["total_vehicles_registered"] == 80
    assert len(session.vehicles) == 80


@pytest.mark.asyncio
async def test_seed_detects_registration_conflict():
    """Verify seed raises ValueError if a registration number is occupied by a different vehicle."""
    conflict_vehicle = Vehicle(
        id=uuid.uuid4(),
        vehicle_id="FF-CONFLICT",
        vehicle_type="Heavy Commercial",
        registration_number="CA-606-FF",  # Conflicts with FF-606
        make="Volvo",
        model="VNL 860",
        status=VehicleStatus.IDLE,
    )
    session = MockAsyncSession([conflict_vehicle])

    with pytest.raises(ValueError, match="already assigned to vehicle"):
        await seed_expansion_vehicles(session)


@pytest.mark.asyncio
async def test_seed_detects_vehicle_id_conflict():
    """Verify seed raises ValueError if vehicle_id exists with a different registration number."""
    conflict_vehicle = Vehicle(
        id=uuid.uuid4(),
        vehicle_id="FF-606",
        vehicle_type="Heavy Commercial",
        registration_number="CA-WRONG-REG",  # Expected CA-606-FF
        make="Volvo",
        model="VNL 860",
        status=VehicleStatus.IDLE,
    )
    session = MockAsyncSession([conflict_vehicle])

    with pytest.raises(ValueError, match="already exists with registration"):
        await seed_expansion_vehicles(session)
