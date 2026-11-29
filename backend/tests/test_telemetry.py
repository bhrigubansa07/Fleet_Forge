import uuid
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Optional, Tuple
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.repository import TelemetryRepositoryInterface
from app.modules.telemetry.router import get_telemetry_repository
from app.modules.telemetry.schemas import TelemetryEventInput
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus

client = TestClient(app)


# ==============================================================================
# Mock Telemetry Repository for Isolated Testing
# ==============================================================================


class InMemoryTestTelemetryRepository(TelemetryRepositoryInterface):
    """
    In-memory mock telemetry repository for unit testing business logic,
    validation, duplicate rejection, and time-series queries.
    """

    def __init__(self, registered_vehicles: Optional[List[str]] = None):
        self.vehicles: Dict[str, Vehicle] = {}
        self.events: List[TelemetryEvent] = []

        # Pre-seed registered fleet vehicles
        now = datetime.now(timezone.utc)
        for v_id in registered_vehicles or ["FF-104", "FF-219", "FF-302"]:
            self.vehicles[v_id] = Vehicle(
                id=uuid.uuid4(),
                vehicle_id=v_id,
                vehicle_type="Delivery Van",
                registration_number=f"CA-{v_id}",
                make="Ford",
                model="E-Transit",
                status=VehicleStatus.IDLE,
                current_speed=0.0,
                latitude=37.7749,
                longitude=-122.4194,
                heading=0.0,
                created_at=now,
                updated_at=now,
            )

    async def is_vehicle_registered(self, vehicle_id: str) -> bool:
        return vehicle_id in self.vehicles

    async def get_registered_vehicle_ids(self, vehicle_ids) -> set:
        if not vehicle_ids:
            return set()
        return {vid for vid in set(vehicle_ids) if vid in self.vehicles}

    async def get_vehicle(self, vehicle_id: str) -> Optional[Vehicle]:
        return self.vehicles.get(vehicle_id)

    PROTECTED_STATUSES = {
        VehicleStatus.WARNING,
        VehicleStatus.CRITICAL,
        VehicleStatus.MAINTENANCE,
    }

    async def update_vehicle_latest_state(
        self,
        vehicle_id: str,
        current_speed: float,
        latitude: float,
        longitude: float,
        heading: float,
        timestamp: datetime,
    ) -> Optional[Vehicle]:
        vehicle = self.vehicles.get(vehicle_id)
        if vehicle:
            # Ensure UTC normalized comparison
            event_ts = timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=timezone.utc)
            curr_ts = vehicle.last_telemetry_timestamp
            if curr_ts is not None and curr_ts.tzinfo is None:
                curr_ts = curr_ts.replace(tzinfo=timezone.utc)

            # Out-of-order protection: only update latest state if event_ts >= last_telemetry_timestamp
            if curr_ts is None or event_ts >= curr_ts:
                vehicle.current_speed = current_speed
                vehicle.latitude = latitude
                vehicle.longitude = longitude
                vehicle.heading = heading
                vehicle.last_telemetry_timestamp = event_ts
                vehicle.updated_at = event_ts

                # Status protection: ordinary telemetry MUST NOT overwrite
                # WARNING, CRITICAL, or MAINTENANCE states!
                if vehicle.status not in self.PROTECTED_STATUSES:
                    if current_speed > 1.0:
                        vehicle.status = VehicleStatus.MOVING
                    elif current_speed == 0.0:
                        vehicle.status = VehicleStatus.STOPPED
        return vehicle

    async def event_exists(
        self,
        event_id: uuid.UUID,
        vehicle_id: str,
        timestamp: datetime,
    ) -> bool:
        for ev in self.events:
            if ev.event_id == event_id or (
                ev.vehicle_id == vehicle_id and ev.timestamp == timestamp
            ):
                return True
        return False

    async def save_telemetry_events_batch(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
    ) -> Tuple[List[TelemetryEvent], int]:
        persisted = []
        dup_count = 0
        now = datetime.now(timezone.utc)

        seen_event_ids = set()
        seen_vehicle_timestamps = set()
        latest_per_vehicle = {}

        for ev in events:
            # In-batch deduplication
            if ev.event_id in seen_event_ids or (ev.vehicle_id, ev.timestamp) in seen_vehicle_timestamps:
                dup_count += 1
                continue

            if await self.event_exists(ev.event_id, ev.vehicle_id, ev.timestamp):
                dup_count += 1
                continue

            seen_event_ids.add(ev.event_id)
            seen_vehicle_timestamps.add((ev.vehicle_id, ev.timestamp))

            model = TelemetryEvent(
                id=uuid.uuid4(),
                event_id=ev.event_id,
                vehicle_id=ev.vehicle_id,
                timestamp=ev.timestamp,
                latitude=ev.latitude,
                longitude=ev.longitude,
                speed_kmh=ev.speed,
                heading=ev.heading,
                battery_soc=ev.battery_soc,
                fuel_level=ev.fuel_level,
                engine_temperature_c=ev.engine_temperature,
                tire_pressure_psi=ev.tire_pressure_psi,
                anomaly_score=ev.anomaly_score,
                raw_payload=ev.raw_payload,
                source=source,
                created_at=now,
            )
            self.events.append(model)
            persisted.append(model)

            if (
                ev.vehicle_id not in latest_per_vehicle
                or ev.timestamp > latest_per_vehicle[ev.vehicle_id].timestamp
            ):
                latest_per_vehicle[ev.vehicle_id] = ev

        for veh_id, latest_ev in latest_per_vehicle.items():
            await self.update_vehicle_latest_state(
                vehicle_id=veh_id,
                current_speed=latest_ev.speed,
                latitude=latest_ev.latitude,
                longitude=latest_ev.longitude,
                heading=latest_ev.heading,
                timestamp=latest_ev.timestamp,
            )

        return persisted, dup_count

    async def bulk_save_telemetry_events(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
        dlq: Optional[Any] = None,
    ) -> Tuple[List[TelemetryEvent], int]:
        return await self.save_telemetry_events_batch(events, source=source)

    async def get_latest_telemetry(self, vehicle_id: str) -> Optional[TelemetryEvent]:
        matching = [e for e in self.events if e.vehicle_id == vehicle_id]
        if not matching:
            return None
        return max(matching, key=lambda x: x.timestamp)

    async def get_historical_telemetry(
        self,
        vehicle_id: str,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[TelemetryEvent], int]:
        matching = [e for e in self.events if e.vehicle_id == vehicle_id]
        if start_time:
            matching = [e for e in matching if e.timestamp >= start_time]
        if end_time:
            matching = [e for e in matching if e.timestamp <= end_time]

        matching.sort(key=lambda x: x.timestamp, reverse=True)
        total = len(matching)
        return matching[offset : offset + limit], total


@pytest.fixture
def mock_telemetry_repo():
    """Provides a fresh in-memory telemetry repository for test isolation."""
    repo = InMemoryTestTelemetryRepository()
    app.dependency_overrides[get_telemetry_repository] = lambda: repo
    yield repo
    app.dependency_overrides.pop(get_telemetry_repository, None)


# ==============================================================================
# 1. Unconfigured Database Tests (Service Unavailable 503)
# ==============================================================================


def test_ingest_telemetry_unconfigured_db():
    """POST /telemetry/events returns 503 when DATABASE_URL is unconfigured."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7312,
                "longitude": -122.3921,
                "speed": 45.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 503
    assert "Database service is unconfigured" in response.json()["detail"]


def test_get_latest_telemetry_unconfigured_db():
    """GET /telemetry/latest/{id} returns 503 when DATABASE_URL is unconfigured."""
    response = client.get("/api/v1/telemetry/latest/FF-104")
    assert response.status_code == 503


def test_get_telemetry_history_unconfigured_db():
    """GET /telemetry/history/{id} returns 503 when DATABASE_URL is unconfigured."""
    response = client.get("/api/v1/telemetry/history/FF-104")
    assert response.status_code == 503


# ==============================================================================
# 2. Pydantic Request Validation Tests (422 Unprocessable Entity)
# ==============================================================================


def test_ingest_telemetry_empty_events_list(mock_telemetry_repo):
    """POST /telemetry/events with empty events array fails validation."""
    response = client.post("/api/v1/telemetry/events", json={"events": []})
    assert response.status_code == 422


def test_ingest_telemetry_negative_speed(mock_telemetry_repo):
    """POST /telemetry/events with negative speed fails validation."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7312,
                "longitude": -122.3921,
                "speed": -10.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 422


def test_ingest_telemetry_invalid_coordinates(mock_telemetry_repo):
    """POST /telemetry/events with invalid latitude (>90.0) fails validation."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 105.0,
                "longitude": -122.3921,
                "speed": 40.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 422


def test_ingest_telemetry_invalid_heading(mock_telemetry_repo):
    """POST /telemetry/events with heading >= 360.0 fails validation."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7312,
                "longitude": -122.3921,
                "speed": 40.0,
                "heading": 360.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 422


def test_ingest_telemetry_invalid_battery_soc(mock_telemetry_repo):
    """POST /telemetry/events with battery_soc > 100.0 fails validation."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7312,
                "longitude": -122.3921,
                "speed": 40.0,
                "heading": 180.0,
                "battery_soc": 115.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 422


def test_history_invalid_limit(mock_telemetry_repo):
    """GET /telemetry/history/{id} with limit < 1 fails validation."""
    response = client.get("/api/v1/telemetry/history/FF-104?limit=0")
    assert response.status_code == 422


# ==============================================================================
# 3. Business Logic & Ingestion Tests
# ==============================================================================


def test_reject_telemetry_for_unregistered_vehicle(mock_telemetry_repo):
    """Telemetry for an unregistered vehicle must be rejected with 404."""
    payload = {
        "events": [
            {
                "vehicle_id": "UNREGISTERED-999",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7312,
                "longitude": -122.3921,
                "speed": 45.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 404
    assert "not registered" in response.json()["detail"]


def test_ingest_telemetry_success_and_updates_vehicle_state(mock_telemetry_repo):
    """Successful ingestion returns 202 and updates vehicle's latest operational state."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:05:00Z",
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 62.5,
                "heading": 190.0,
                "fuel_level": 75.0,
                "engine_temperature": 52.0,
                "battery_soc": 80.0,
                "tire_pressure_psi": 90.0,
                "anomaly_score": 0.02,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202
    data = response.json()
    assert data["status"] == "accepted"
    assert data["ingested_count"] == 1
    assert data["duplicate_count"] == 0
    assert len(data["event_ids"]) == 1

    # Verify vehicle state updated
    vehicle = mock_telemetry_repo.vehicles["FF-104"]
    assert vehicle.current_speed == 62.5
    assert vehicle.latitude == 37.7400
    assert vehicle.longitude == -122.4000
    assert vehicle.heading == 190.0
    assert vehicle.status == VehicleStatus.MOVING


def test_ingest_duplicate_telemetry_event(mock_telemetry_repo):
    """Duplicate events are recognized and not double-persisted."""
    event_id = str(uuid.uuid4())
    event_payload = {
        "event_id": event_id,
        "vehicle_id": "FF-104",
        "timestamp": "2026-11-28T12:10:00Z",
        "latitude": 37.7450,
        "longitude": -122.4050,
        "speed": 50.0,
        "heading": 180.0,
    }

    # First ingestion
    res1 = client.post("/api/v1/telemetry/events", json={"events": [event_payload]})
    assert res1.status_code == 202
    assert res1.json()["ingested_count"] == 1

    # Second ingestion with identical event_id and timestamp
    res2 = client.post("/api/v1/telemetry/events", json={"events": [event_payload]})
    assert res2.status_code == 202
    assert res2.json()["ingested_count"] == 0
    assert res2.json()["duplicate_count"] == 1
    assert len(mock_telemetry_repo.events) == 1


def test_get_latest_telemetry_endpoint(mock_telemetry_repo):
    """GET /telemetry/latest/{id} retrieves the newest event."""
    # Unregistered vehicle
    res_unreg = client.get("/api/v1/telemetry/latest/GHOST-VEHICLE")
    assert res_unreg.status_code == 404

    # Registered vehicle with no pings yet
    res_none = client.get("/api/v1/telemetry/latest/FF-219")
    assert res_none.status_code == 404

    # Ingest two chronological pings for FF-104
    pings = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00Z",
                "latitude": 37.7100,
                "longitude": -122.3800,
                "speed": 30.0,
                "heading": 90.0,
            },
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:01:00Z",
                "latitude": 37.7200,
                "longitude": -122.3900,
                "speed": 45.0,
                "heading": 100.0,
            },
        ]
    }
    client.post("/api/v1/telemetry/events", json=pings)

    # Query latest
    response = client.get("/api/v1/telemetry/latest/FF-104")
    assert response.status_code == 200
    latest = response.json()
    assert latest["vehicle_id"] == "FF-104"
    assert latest["speed_kmh"] == 45.0
    assert latest["latitude"] == 37.7200


def test_get_historical_telemetry_endpoint(mock_telemetry_repo):
    """GET /telemetry/history/{id} queries time-series with filtering and validation."""
    # Unregistered vehicle -> 404
    assert client.get("/api/v1/telemetry/history/UNKNOWN").status_code == 404

    # Invalid time range (start > end) -> 400
    start = "2026-11-28T15:00:00Z"
    end = "2026-11-28T12:00:00Z"
    res_invalid_time = client.get(f"/api/v1/telemetry/history/FF-104?start_time={start}&end_time={end}")
    assert res_invalid_time.status_code == 400
    assert "start_time must be earlier" in res_invalid_time.json()["detail"]

    # Ingest 3 events
    base_time = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    events = [
        {
            "vehicle_id": "FF-104",
            "timestamp": (base_time + timedelta(minutes=i)).isoformat(),
            "latitude": 37.7000 + (i * 0.01),
            "longitude": -122.3000,
            "speed": 20.0 + (i * 10),
            "heading": 180.0,
        }
        for i in range(3)
    ]
    client.post("/api/v1/telemetry/events", json={"events": events})

    # Retrieve all history
    res_history = client.get("/api/v1/telemetry/history/FF-104")
    assert res_history.status_code == 200
    history_data = res_history.json()
    assert history_data["total"] == 3
    assert len(history_data["items"]) == 3
    # Ordered descending by timestamp
    assert history_data["items"][0]["speed_kmh"] == 40.0
    assert history_data["items"][2]["speed_kmh"] == 20.0


# ==============================================================================
# 4. Reliability & Audit Tests (Deduplication, Out-of-Order, Status, Timezones)
# ==============================================================================


def test_timezone_naive_timestamp_rejected_with_422(mock_telemetry_repo):
    """Timezone-naive timestamps without UTC offset must be rejected with 422."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:00:00",  # Missing 'Z' or offset
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 50.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 422
    errors = response.json()["detail"]
    assert any("timezone-aware" in str(err) for err in errors)


def test_timezone_offset_converted_to_utc(mock_telemetry_repo):
    """Non-UTC timezone-aware timestamps (e.g. +05:30) must be converted to UTC."""
    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T17:30:00+05:30",  # Equivalent to 12:00:00 UTC
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 50.0,
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202

    stored_event = mock_telemetry_repo.events[0]
    assert stored_event.timestamp.tzinfo == timezone.utc
    assert stored_event.timestamp.hour == 12
    assert stored_event.timestamp.minute == 0


def test_out_of_order_telemetry_does_not_regress_vehicle_state(mock_telemetry_repo):
    """
    Older telemetry events must not overwrite newer vehicle state.
    Historical events are retained, but current state reflects newest timestamp.
    """
    # 1. Ingest newer ping at 12:10:00Z (speed=70, moving)
    newer_ping = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:10:00Z",
                "latitude": 37.7500,
                "longitude": -122.4100,
                "speed": 70.0,
                "heading": 180.0,
            }
        ]
    }
    res1 = client.post("/api/v1/telemetry/events", json=newer_ping)
    assert res1.status_code == 202

    veh = mock_telemetry_repo.vehicles["FF-104"]
    assert veh.current_speed == 70.0
    assert veh.latitude == 37.7500
    assert veh.status == VehicleStatus.MOVING
    assert veh.updated_at == datetime(2026, 11, 28, 12, 10, 0, tzinfo=timezone.utc)

    # 2. Ingest older, delayed ping at 12:05:00Z (speed=0, stopped)
    older_ping = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T12:05:00Z",
                "latitude": 37.7000,
                "longitude": -122.3900,
                "speed": 0.0,
                "heading": 90.0,
            }
        ]
    }
    res2 = client.post("/api/v1/telemetry/events", json=older_ping)
    assert res2.status_code == 202

    # 3. Verify vehicle state did NOT regress to the older 12:05:00 state
    veh = mock_telemetry_repo.vehicles["FF-104"]
    assert veh.current_speed == 70.0
    assert veh.latitude == 37.7500
    assert veh.status == VehicleStatus.MOVING
    assert veh.updated_at == datetime(2026, 11, 28, 12, 10, 0, tzinfo=timezone.utc)

    # 4. Verify historical telemetry stored both events
    assert len(mock_telemetry_repo.events) == 2


def test_historical_event_stored_without_changing_latest_vehicle_state(mock_telemetry_repo):
    """Historical telemetry is persisted even when arriving after newer data."""
    # Current state at 12:30:00Z
    client.post(
        "/api/v1/telemetry/events",
        json={
            "events": [
                {
                    "vehicle_id": "FF-104",
                    "timestamp": "2026-11-28T12:30:00Z",
                    "latitude": 37.7800,
                    "longitude": -122.4200,
                    "speed": 55.0,
                    "heading": 270.0,
                }
            ]
        },
    )

    # Delayed backfill at 12:00:00Z
    client.post(
        "/api/v1/telemetry/events",
        json={
            "events": [
                {
                    "vehicle_id": "FF-104",
                    "timestamp": "2026-11-28T12:00:00Z",
                    "latitude": 37.7100,
                    "longitude": -122.3800,
                    "speed": 20.0,
                    "heading": 90.0,
                }
            ]
        },
    )

    # Query latest endpoint - must return the 12:30:00Z event
    latest_res = client.get("/api/v1/telemetry/latest/FF-104")
    assert latest_res.status_code == 200
    assert latest_res.json()["speed_kmh"] == 55.0

    # Query history - must contain both
    history_res = client.get("/api/v1/telemetry/history/FF-104")
    assert history_res.status_code == 200
    assert history_res.json()["total"] == 2


def test_critical_status_preserved_on_telemetry_update(mock_telemetry_repo):
    """Ordinary telemetry updates must never overwrite CRITICAL vehicle status."""
    veh = mock_telemetry_repo.vehicles["FF-104"]
    veh.status = VehicleStatus.CRITICAL

    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T14:00:00Z",
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 65.0,  # Would normally set MOVING
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202

    # Speed updated, but status remains CRITICAL
    assert veh.current_speed == 65.0
    assert veh.status == VehicleStatus.CRITICAL


def test_warning_status_preserved_on_telemetry_update(mock_telemetry_repo):
    """Ordinary telemetry updates must never overwrite WARNING vehicle status."""
    veh = mock_telemetry_repo.vehicles["FF-104"]
    veh.status = VehicleStatus.WARNING

    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T14:00:00Z",
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 0.0,  # Would normally set STOPPED
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202

    # Speed updated, but status remains WARNING
    assert veh.current_speed == 0.0
    assert veh.status == VehicleStatus.WARNING


def test_maintenance_status_preserved_on_telemetry_update(mock_telemetry_repo):
    """Ordinary telemetry updates must never overwrite MAINTENANCE vehicle status."""
    veh = mock_telemetry_repo.vehicles["FF-104"]
    veh.status = VehicleStatus.MAINTENANCE

    payload = {
        "events": [
            {
                "vehicle_id": "FF-104",
                "timestamp": "2026-11-28T14:00:00Z",
                "latitude": 37.7400,
                "longitude": -122.4000,
                "speed": 15.0,  # Moving around depot
                "heading": 180.0,
            }
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202

    # Speed updated, but status remains MAINTENANCE
    assert veh.current_speed == 15.0
    assert veh.status == VehicleStatus.MAINTENANCE


def test_in_batch_duplicates_counted_correctly(mock_telemetry_repo):
    """Duplicates within a single ingestion batch must be detected and counted accurately."""
    fixed_event_id = str(uuid.uuid4())
    ts1 = "2026-11-28T15:00:00Z"
    ts2 = "2026-11-28T15:01:00Z"
    ts3 = "2026-11-28T15:02:00Z"

    payload = {
        "events": [
            # Event 1: Valid
            {
                "event_id": fixed_event_id,
                "vehicle_id": "FF-104",
                "timestamp": ts1,
                "latitude": 37.7100,
                "longitude": -122.3800,
                "speed": 30.0,
                "heading": 90.0,
            },
            # Event 2: Duplicate event_id in same batch (different ts)
            {
                "event_id": fixed_event_id,
                "vehicle_id": "FF-104",
                "timestamp": ts2,
                "latitude": 37.7200,
                "longitude": -122.3900,
                "speed": 35.0,
                "heading": 90.0,
            },
            # Event 3: Duplicate (vehicle_id, timestamp) in same batch (different event_id)
            {
                "event_id": str(uuid.uuid4()),
                "vehicle_id": "FF-104",
                "timestamp": ts1,
                "latitude": 37.7150,
                "longitude": -122.3850,
                "speed": 32.0,
                "heading": 90.0,
            },
            # Event 4: Valid distinct event
            {
                "event_id": str(uuid.uuid4()),
                "vehicle_id": "FF-104",
                "timestamp": ts3,
                "latitude": 37.7300,
                "longitude": -122.4000,
                "speed": 40.0,
                "heading": 90.0,
            },
        ]
    }
    response = client.post("/api/v1/telemetry/events", json=payload)
    assert response.status_code == 202
    data = response.json()
    assert data["ingested_count"] == 2
    assert data["duplicate_count"] == 2
    assert len(mock_telemetry_repo.events) == 2


def test_duplicate_event_id_across_batches(mock_telemetry_repo):
    """An event_id that already exists in persistent storage must be rejected as duplicate."""
    shared_event_id = str(uuid.uuid4())
    event_1 = {
        "event_id": shared_event_id,
        "vehicle_id": "FF-104",
        "timestamp": "2026-11-28T16:00:00Z",
        "latitude": 37.7100,
        "longitude": -122.3800,
        "speed": 30.0,
        "heading": 90.0,
    }
    # Ingest first event
    res1 = client.post("/api/v1/telemetry/events", json={"events": [event_1]})
    assert res1.status_code == 202
    assert res1.json()["ingested_count"] == 1

    # Ingest second event with same event_id but different vehicle and timestamp
    event_2 = {
        "event_id": shared_event_id,
        "vehicle_id": "FF-219",
        "timestamp": "2026-11-28T16:05:00Z",
        "latitude": 37.7200,
        "longitude": -122.3900,
        "speed": 45.0,
        "heading": 180.0,
    }
    res2 = client.post("/api/v1/telemetry/events", json={"events": [event_2]})
    assert res2.status_code == 202
    assert res2.json()["ingested_count"] == 0
    assert res2.json()["duplicate_count"] == 1


def test_duplicate_vehicle_timestamp_across_batches(mock_telemetry_repo):
    """Same vehicle_id and timestamp with different event_id must be rejected as duplicate."""
    ts = "2026-11-28T16:00:00Z"
    event_1 = {
        "event_id": str(uuid.uuid4()),
        "vehicle_id": "FF-104",
        "timestamp": ts,
        "latitude": 37.7100,
        "longitude": -122.3800,
        "speed": 30.0,
        "heading": 90.0,
    }
    res1 = client.post("/api/v1/telemetry/events", json={"events": [event_1]})
    assert res1.status_code == 202
    assert res1.json()["ingested_count"] == 1

    event_2 = {
        "event_id": str(uuid.uuid4()),
        "vehicle_id": "FF-104",
        "timestamp": ts,
        "latitude": 37.7150,
        "longitude": -122.3850,
        "speed": 35.0,
        "heading": 95.0,
    }
    res2 = client.post("/api/v1/telemetry/events", json={"events": [event_2]})
    assert res2.status_code == 202
    assert res2.json()["ingested_count"] == 0
    assert res2.json()["duplicate_count"] == 1
