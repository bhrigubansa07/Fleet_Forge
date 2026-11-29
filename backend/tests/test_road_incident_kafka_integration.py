import json
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus
from app.modules.incidents.kafka_consumer import RoadIncidentKafkaConsumer
from app.modules.incidents.repository import InMemoryIncidentRepository
from app.modules.incidents.router import get_incident_repository, get_incident_service
from app.modules.incidents.schemas import RoadIncidentKafkaEvent
from app.modules.incidents.service import IncidentService
from app.modules.incidents.websocket import IncidentWebSocketManager

client = TestClient(app)

SAMPLE_ROAD_INCIDENT = {
    "event_id": "0b9d7e4e-94b8-472d-b887-c8e2f691e856",
    "event_type": "ROAD_INCIDENT",
    "incident_id": "3ebecdcd-d331-410c-8ea3-9b0acb9cc511",
    "incident_type": "ACCIDENT",
    "severity": "HIGH",
    "status": "ACTIVE",
    "location": {
        "latitude": 14.645547,
        "longitude": 79.112405,
        "radius_meters": 1000,
    },
    "affected_vehicles": [
        {
            "asset_id": "TRUCK_056",
            "distance_meters": 0,
            "latitude": 14.645547,
            "longitude": 79.112405,
            "speed": 0,
            "heading": 65.46,
        }
    ],
    "affected_vehicle_count": 1,
    "description": "Live Kafka verification test",
    "source": "MANUAL",
    "occurred_at": "2026-11-29T08:40:53.967Z",
    "published_at": "2026-11-29T08:40:53.967Z",
}

SAMPLE_ROAD_CLEARED = {
    "event_id": "557e06a5-b8e9-4a9b-905f-fb9653ec3e77",
    "event_type": "ROAD_CLEARED",
    "incident_id": "3ebecdcd-d331-410c-8ea3-9b0acb9cc511",
    "incident_type": "ACCIDENT",
    "severity": "HIGH",
    "status": "CLEARED",
    "location": {
        "latitude": 14.645547,
        "longitude": 79.112405,
        "radius_meters": 1000,
    },
    "affected_vehicles": [
        {
            "asset_id": "TRUCK_056",
            "distance_meters": 0,
            "latitude": 14.645547,
            "longitude": 79.112405,
            "speed": 0,
            "heading": 65.46,
        }
    ],
    "affected_vehicle_count": 1,
    "cleared_reason": "Verification complete",
    "cleared_by": "smoke-test",
    "occurred_at": "2026-11-29T08:40:53.967Z",
    "cleared_at": "2026-11-29T08:40:54.233Z",
    "published_at": "2026-11-29T08:40:54.233Z",
}


class FakeSessionContext:
    def __init__(self):
        self.committed = False
        self.rolled_back = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        pass

    async def commit(self):
        self.committed = True

    async def rollback(self):
        self.rolled_back = True


@pytest.fixture
def isolated_road_incident_env():
    # Live vehicle FF-656 (mapped from TRUCK_056) with updated live telemetry
    veh = Vehicle(
        id=uuid.uuid4(),
        vehicle_id="FF-656",
        vehicle_type="Heavy Truck",
        registration_number="AP-01-FF-656",
        make="Volvo",
        model="FH16",
        status=VehicleStatus.MOVING,
        current_speed=62.5,
        latitude=14.700000,
        longitude=79.150000,
        heading=120.0,
        last_telemetry_timestamp=datetime(2026, 11, 29, 8, 45, 0, tzinfo=timezone.utc),
    )
    repo = InMemoryIncidentRepository(vehicles={"FF-656": veh})
    service = IncidentService(repository=repo)
    ws_manager = IncidentWebSocketManager()

    app.dependency_overrides[get_incident_repository] = lambda: repo
    app.dependency_overrides[get_incident_service] = lambda: service

    yield {"repo": repo, "service": service, "ws_manager": ws_manager, "vehicle": veh}

    app.dependency_overrides.pop(get_incident_repository, None)
    app.dependency_overrides.pop(get_incident_service, None)


def test_parse_road_incident_and_cleared_schemas():
    ev_inc = RoadIncidentKafkaEvent.model_validate(SAMPLE_ROAD_INCIDENT)
    assert ev_inc.event_type == "ROAD_INCIDENT"
    assert str(ev_inc.incident_id) == "3ebecdcd-d331-410c-8ea3-9b0acb9cc511"
    assert ev_inc.location.radius_meters == 1000
    assert ev_inc.affected_vehicles[0].asset_id == "TRUCK_056"

    ev_clr = RoadIncidentKafkaEvent.model_validate(SAMPLE_ROAD_CLEARED)
    assert ev_clr.event_type == "ROAD_CLEARED"
    assert ev_clr.cleared_reason == "Verification complete"
    assert ev_clr.cleared_by == "smoke-test"


@pytest.mark.asyncio
async def test_incident_creation_clearing_and_duplicate_handling(isolated_road_incident_env):
    repo = isolated_road_incident_env["repo"]
    ws_manager = isolated_road_incident_env["ws_manager"]
    ws_manager.broadcast = AsyncMock()

    session_ctx = FakeSessionContext()
    consumer = RoadIncidentKafkaConsumer(
        bootstrap_servers="localhost:9092",
        session_maker=lambda: session_ctx,
        repo_factory=lambda _s: repo,
        ws_manager=ws_manager,
    )

    # 1. Process ROAD_INCIDENT
    ok1 = await consumer.process_raw_message(json.dumps(SAMPLE_ROAD_INCIDENT).encode("utf-8"))
    assert ok1 is True
    assert session_ctx.committed is True
    assert consumer._messages_processed == 1
    ws_manager.broadcast.assert_awaited_once()

    inc_id = uuid.UUID(SAMPLE_ROAD_INCIDENT["incident_id"])
    stored = await repo.get_by_id(inc_id)
    assert stored is not None
    assert stored.status == "ACTIVE"
    assert stored.severity == "HIGH"
    assert stored.affected_vehicle_count == 1
    assert stored.affected_vehicles[0]["asset_id"] == "TRUCK_056"

    # 2. Replay duplicate ROAD_INCIDENT (same event_id)
    ok_dup = await consumer.process_raw_message(json.dumps(SAMPLE_ROAD_INCIDENT).encode("utf-8"))
    assert ok_dup is True
    assert consumer._messages_duplicated == 1
    assert consumer._messages_processed == 1  # unchanged

    # 3. Process ROAD_CLEARED for same incident_id
    ws_manager.broadcast.reset_mock()
    ok_clr = await consumer.process_raw_message(json.dumps(SAMPLE_ROAD_CLEARED).encode("utf-8"))
    assert ok_clr is True
    assert consumer._messages_processed == 2
    ws_manager.broadcast.assert_awaited_once()
    broadcast_payload = ws_manager.broadcast.call_args[0][0]
    assert broadcast_payload["event_type"] == "ROAD_CLEARED"
    assert broadcast_payload["status"] == "CLEARED"

    cleared = await repo.get_by_id(inc_id)
    assert cleared.status == "CLEARED"
    assert cleared.cleared_reason == "Verification complete"
    assert cleared.cleared_by == "smoke-test"
    # Historical affected vehicle snapshot preserved
    assert len(cleared.affected_vehicles) == 1
    assert cleared.affected_vehicles[0]["speed"] == 0


@pytest.mark.asyncio
async def test_malformed_kafka_message_does_not_crash(isolated_road_incident_env):
    repo = isolated_road_incident_env["repo"]
    consumer = RoadIncidentKafkaConsumer(
        bootstrap_servers="localhost:9092",
        session_maker=lambda: FakeSessionContext(),
        repo_factory=lambda _s: repo,
    )

    ok_bad_json = await consumer.process_raw_message(b"{not-valid-json")
    ok_bad_schema = await consumer.process_raw_message(json.dumps({"event_type": "UNKNOWN"}).encode())
    assert ok_bad_json is True
    assert ok_bad_schema is True
    assert consumer._messages_failed == 2
    assert consumer._messages_processed == 0


def test_incident_apis_overview_active_and_vehicle_association(isolated_road_incident_env):
    repo = isolated_road_incident_env["repo"]
    consumer = RoadIncidentKafkaConsumer(
        bootstrap_servers="localhost:9092",
        session_maker=lambda: FakeSessionContext(),
        repo_factory=lambda _s: repo,
    )
    import asyncio
    asyncio.run(consumer.process_raw_message(json.dumps(SAMPLE_ROAD_INCIDENT)))

    # 1. GET /api/v1/incidents/overview
    ov_res = client.get("/api/v1/incidents/overview")
    assert ov_res.status_code == 200
    ov = ov_res.json()
    assert ov["total_incidents"] == 1
    assert ov["active_incidents"] == 1
    assert ov["cleared_incidents"] == 0
    assert ov["high_severity_incidents"] == 1
    assert ov["by_incident_type"]["ACCIDENT"] == 1

    # 2. GET /api/v1/incidents/active
    act_res = client.get("/api/v1/incidents/active")
    assert act_res.status_code == 200
    act_items = act_res.json()["items"]
    assert len(act_items) == 1
    item = act_items[0]

    # Historical snapshot preserved (speed=0, lat=14.645547)
    assert item["affected_vehicles"][0]["asset_id"] == "TRUCK_056"
    assert item["affected_vehicles"][0]["speed"] == 0

    # Live vehicle data exposed separately (FF-656 moving at 62.5 km/h)
    assert len(item["affected_vehicles_live"]) == 1
    live_v = item["affected_vehicles_live"][0]
    assert live_v["vehicle_id"] == "FF-656"
    assert live_v["registration_number"] == "AP-01-FF-656"
    assert live_v["current_status"] == "MOVING"
    assert live_v["current_speed"] == 62.5
    assert live_v["snapshot_distance_meters"] == 0
    assert live_v["current_distance_meters"] is not None
    assert 7000.0 < live_v["current_distance_meters"] < 7600.0
    assert live_v["incident_severity"] == "HIGH"

    # 3. GET /api/v1/incidents/{incident_id}
    det_res = client.get(f"/api/v1/incidents/{SAMPLE_ROAD_INCIDENT['incident_id']}")
    assert det_res.status_code == 200
    assert det_res.json()["location"]["radius_meters"] == 1000

    # 4. Clear incident and re-check overview & active
    asyncio.run(consumer.process_raw_message(json.dumps(SAMPLE_ROAD_CLEARED)))
    ov2 = client.get("/api/v1/incidents/overview").json()
    assert ov2["active_incidents"] == 0
    assert ov2["cleared_incidents"] == 1
    assert client.get("/api/v1/incidents/active").json()["total"] == 0
