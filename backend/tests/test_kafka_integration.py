import json
import uuid
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.core.kafka_consumer import ResilientKafkaConsumer
from app.modules.telemetry.normalizer import (
    DeadLetterQueue,
    normalize_condense_payload,
)
from app.modules.telemetry.repository import InMemoryTelemetryRepository
from app.modules.telemetry.router import get_telemetry_repository
from app.modules.telemetry.service import TelemetryService
from app.modules.fleet.repository import InMemoryFleetRepository
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus

client = TestClient(app)


# Sample Condense simulator payload
SAMPLE_CONDENSE_PAYLOAD = {
    "asset_id": "TRUCK_005",
    "asset_type": "heavy_commercial",
    "timestamp": "2026-11-28T02:59:30.123456Z",
    "gps": {
        "latitude": 28.353633,
        "longitude": 79.424303,
        "altitude_m": 172.5,
    },
    "speed_kmh": 62.4,
    "heading_deg": 184.2,
    "fuel_level_pct": 68.5,
    "fuel_consumption_lph": 18.2,
    "odometer_km": 142850.3,
    "trip_distance_km": 342.1,
    "tyre_pressure_front_psi": 34.8,
    "tyre_pressure_rear_psi": 35.2,
    "engine_temp_c": 88.0,
    "coolant_temp_c": 85.5,
    "engine_rpm": 1650,
    "battery_voltage": 24.2,
}


def test_normalize_condense_payload_success():
    """Verify normalization of simulator schema into TelemetryEventInput."""
    ev = normalize_condense_payload(SAMPLE_CONDENSE_PAYLOAD)
    assert ev is not None
    # TRUCK_005 maps to FF-508
    assert ev.vehicle_id == "FF-508"
    assert ev.latitude == 28.353633
    assert ev.longitude == 79.424303
    assert ev.speed == 62.4
    assert ev.heading == 184.2
    assert ev.fuel_level == 68.5
    assert ev.fuel_consumption_lph == 18.2
    assert ev.odometer_km == 142850.3
    assert ev.tyre_pressure_front_psi == 34.8
    assert ev.tyre_pressure_rear_psi == 35.2
    assert ev.coolant_temp_c == 85.5
    assert ev.engine_rpm == 1650
    assert ev.battery_voltage == 24.2
    assert isinstance(ev.event_id, uuid.UUID)


def test_deterministic_event_id_derivation():
    """Ensure identical (asset_id, timestamp) produces identical UUIDv5."""
    ev1 = normalize_condense_payload(SAMPLE_CONDENSE_PAYLOAD)
    ev2 = normalize_condense_payload(SAMPLE_CONDENSE_PAYLOAD)
    assert ev1.event_id == ev2.event_id


def test_dual_corridor_wgs84_coordinates():
    """Ensure both India test stream and US Bay Area coordinates are valid."""
    india_payload = dict(SAMPLE_CONDENSE_PAYLOAD)
    india_payload["gps"] = {"latitude": 28.353633, "longitude": 79.424303}
    ev_india = normalize_condense_payload(india_payload)
    assert ev_india is not None
    assert ev_india.latitude == 28.353633

    sf_payload = dict(SAMPLE_CONDENSE_PAYLOAD)
    sf_payload["gps"] = {"latitude": 37.7749, "longitude": -122.4194}
    ev_sf = normalize_condense_payload(sf_payload)
    assert ev_sf is not None
    assert ev_sf.latitude == 37.7749
    assert ev_sf.longitude == -122.4194


def test_malformed_payload_routes_to_dlq():
    """Verify invalid payloads (missing coordinates) are recorded into DLQ."""
    custom_dlq = DeadLetterQueue(max_size=10)
    malformed = {"asset_id": "TRUCK_001", "timestamp": "2026-11-28T02:00:00Z"}  # Missing GPS
    res = normalize_condense_payload(malformed, dlq=custom_dlq)
    assert res is None
    recent = custom_dlq.get_recent()
    assert len(recent) == 1
    assert "missing latitude and longitude" in recent[0]["error_reason"]


def test_post_telemetry_condense_endpoint():
    """Verify POST /api/v1/telemetry/condense ingests raw simulator payload."""
    repo = InMemoryTelemetryRepository()
    # Register vehicle in repo so vehicle is recognized
    repo.vehicles["FF-508"] = Vehicle(
        vehicle_id="FF-508",
        registration_number="REG-508",
        vehicle_type="heavy_commercial",
        make="Freightliner",
        model="Cascadia",
        status=VehicleStatus.STOPPED,
        current_speed=0.0,
        latitude=0.0,
        longitude=0.0,
        heading=0.0,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    app.dependency_overrides[get_telemetry_repository] = lambda: repo
    try:
        response = client.post("/api/v1/telemetry/condense", json=SAMPLE_CONDENSE_PAYLOAD)
        assert response.status_code == 202
        data = response.json()
        assert data["status"] == "accepted"
        assert data["ingested_count"] == 1
        assert len(data["event_ids"]) == 1

        # Check vehicle updated in repo
        v = repo.vehicles["FF-508"]
        assert v.latitude == 28.353633
        assert v.current_speed == 62.4
        assert v.status == VehicleStatus.MOVING
    finally:
        app.dependency_overrides.pop(get_telemetry_repository, None)


def test_consumer_status_lifecycle():
    """Verify Kafka consumer reports correct unconfigured or idle status."""
    consumer = ResilientKafkaConsumer(bootstrap_servers=None)
    assert not consumer.is_configured
    status = consumer.get_status()
    assert status["configured"] is False
    assert status["running"] is False
