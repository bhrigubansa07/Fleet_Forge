import uuid
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.incidents.models import Incident, IncidentTimeline
from app.modules.incidents.repository import (
    InMemoryIncidentRepository,
    IncidentRepositoryInterface,
)
from app.modules.incidents.router import (
    get_incident_repository,
    get_incident_service,
)
from app.modules.incidents.schemas import (
    IncidentAcknowledgeRequest,
    IncidentCreate,
    IncidentResolveRequest,
    IncidentSeverity,
    IncidentStatus,
    IncidentType,
    IncidentUpdate,
)
from app.modules.incidents.service import IncidentService

client = TestClient(app)


@pytest.fixture
def isolated_incident_stack():
    """Provides an isolated in-memory repository and service for testing."""
    repo = InMemoryIncidentRepository()
    service = IncidentService(repository=repo)

    app.dependency_overrides[get_incident_repository] = lambda: repo
    app.dependency_overrides[get_incident_service] = lambda: service

    yield {"repo": repo, "service": service}

    app.dependency_overrides.pop(get_incident_repository, None)
    app.dependency_overrides.pop(get_incident_service, None)


# ==============================================================================
# 1. Incident Creation, Listing, and Retrieval Tests
# ==============================================================================


def test_create_incident_success(isolated_incident_stack):
    """POST /incidents creates a new incident and logs initial timeline event."""
    payload = {
        "incident_type": "ROAD_OBSTRUCTION",
        "severity": "CRITICAL",
        "title": "I-80 Southbound Multi-Vehicle Collision",
        "description": "All lanes blocked at Exit 4B. Emergency services on scene.",
        "latitude": 37.7850,
        "longitude": -122.4080,
        "radius_meters": 150.0,
        "affected_roads": ["I-80", "Bay Bridge"],
        "source": "manual",
        "delay_seconds": 1800,
    }

    response = client.post("/api/v1/incidents", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == payload["title"]
    assert data["severity"] == "CRITICAL"
    assert data["status"] == "ACTIVE"
    assert data["latitude"] == 37.7850
    assert data["longitude"] == -122.4080
    assert data["affected_roads"] == ["I-80", "Bay Bridge"]
    incident_id = data["id"]

    # Verify timeline entry was created
    timeline_res = client.get(f"/api/v1/incidents/{incident_id}/timeline")
    assert timeline_res.status_code == 200
    timeline = timeline_res.json()
    assert len(timeline) == 1
    assert timeline[0]["event_type"] == "CREATED"
    assert "created with severity CRITICAL" in timeline[0]["message"]


def test_list_incidents_with_pagination_and_filters(isolated_incident_stack):
    """GET /incidents supports pagination and filtering by severity, status, and type."""
    service = isolated_incident_stack["service"]
    import asyncio

    # Seed 3 distinct incidents
    async def seed():
        await service.create_incident(
            IncidentCreate(
                incident_type=IncidentType.ROAD_OBSTRUCTION,
                severity=IncidentSeverity.CRITICAL,
                title="Obstruction A",
                description="Desc A",
                latitude=37.78,
                longitude=-122.41,
            )
        )
        await service.create_incident(
            IncidentCreate(
                incident_type=IncidentType.ACCIDENT,
                severity=IncidentSeverity.HIGH,
                title="Accident B",
                description="Desc B",
                latitude=37.79,
                longitude=-122.42,
            )
        )
        await service.create_incident(
            IncidentCreate(
                incident_type=IncidentType.ROADWORKS,
                severity=IncidentSeverity.LOW,
                title="Roadworks C",
                description="Desc C",
                latitude=37.80,
                longitude=-122.43,
            )
        )

    asyncio.run(seed())

    # Filter by severity
    res_crit = client.get("/api/v1/incidents?severity=CRITICAL")
    assert res_crit.status_code == 200
    data_crit = res_crit.json()
    assert data_crit["total"] == 1
    assert data_crit["items"][0]["title"] == "Obstruction A"

    # Filter by type
    res_acc = client.get("/api/v1/incidents?incident_type=ACCIDENT")
    assert res_acc.status_code == 200
    assert res_acc.json()["total"] == 1

    # Pagination
    res_page = client.get("/api/v1/incidents?limit=2&offset=0")
    assert res_page.status_code == 200
    assert len(res_page.json()["items"]) == 2
    assert res_page.json()["total"] == 3


def test_get_incident_detail_and_404(isolated_incident_stack):
    """GET /incidents/{incident_id} retrieves details or returns 404 for unknown ID."""
    res_404 = client.get(f"/api/v1/incidents/{uuid.uuid4()}")
    assert res_404.status_code == 404

    # Create and fetch
    post_res = client.post(
        "/api/v1/incidents",
        json={
            "incident_type": "WEATHER_HAZARD",
            "severity": "MEDIUM",
            "title": "Dense Fog on Golden Gate",
            "description": "Visibility below 100 feet.",
            "latitude": 37.8199,
            "longitude": -122.4783,
        },
    )
    inc_id = post_res.json()["id"]

    get_res = client.get(f"/api/v1/incidents/{inc_id}")
    assert get_res.status_code == 200
    assert get_res.json()["title"] == "Dense Fog on Golden Gate"


# ==============================================================================
# 2. Incident Acknowledgement, Resolution, and Timeline Tests
# ==============================================================================


def test_acknowledge_and_resolve_incident_lifecycle(isolated_incident_stack):
    """Verifies acknowledge and resolve endpoints update status and add timeline entries."""
    post_res = client.post(
        "/api/v1/incidents",
        json={
            "incident_type": "ACCIDENT",
            "severity": "CRITICAL",
            "title": "Overturned Truck on US-101",
            "description": "Hazmat response team dispatched.",
            "latitude": 37.7500,
            "longitude": -122.4000,
        },
    )
    inc_id = post_res.json()["id"]

    # 1. Acknowledge
    ack_res = client.post(
        f"/api/v1/incidents/{inc_id}/acknowledge",
        json={"acknowledged_by": "dispatcher_sarah", "notes": "Notified CHP unit 42"},
    )
    assert ack_res.status_code == 200
    ack_data = ack_res.json()
    assert ack_data["status"] == "INVESTIGATING"
    assert ack_data["acknowledged_by"] == "dispatcher_sarah"
    assert ack_data["acknowledged_at"] is not None

    # 2. Add an operator note
    note_res = client.post(
        f"/api/v1/incidents/{inc_id}/notes",
        json={"actor": "dispatcher_sarah", "note": "Tow trucks arrived at scene."},
    )
    assert note_res.status_code == 200
    assert note_res.json()["event_type"] == "NOTE_ADDED"

    # 3. Resolve
    resolve_res = client.post(
        f"/api/v1/incidents/{inc_id}/resolve",
        json={"resolved_by": "supervisor_dan", "resolution_notes": "All lanes cleared and inspected."},
    )
    assert resolve_res.status_code == 200
    res_data = resolve_res.json()
    assert res_data["status"] == "RESOLVED"
    assert res_data["resolved_by"] == "supervisor_dan"
    assert res_data["resolution_notes"] == "All lanes cleared and inspected."

    # 4. Timeline chronological order
    timeline_res = client.get(f"/api/v1/incidents/{inc_id}/timeline")
    assert timeline_res.status_code == 200
    timeline = timeline_res.json()
    assert len(timeline) == 4

    event_sequence = [e["event_type"] for e in timeline]
    assert event_sequence == ["CREATED", "ACKNOWLEDGED", "NOTE_ADDED", "RESOLVED"]

    # Check timestamps strictly non-decreasing
    for i in range(len(timeline) - 1):
        assert timeline[i]["created_at"] <= timeline[i + 1]["created_at"]


def test_update_incident_properties(isolated_incident_stack):
    """PATCH /incidents/{incident_id} updates properties and adds UPDATED timeline event."""
    post_res = client.post(
        "/api/v1/incidents",
        json={
            "incident_type": "ROADWORKS",
            "severity": "LOW",
            "title": "Pothole repair",
            "description": "Right shoulder closed",
            "latitude": 37.7600,
            "longitude": -122.4200,
            "delay_seconds": 60,
        },
    )
    inc_id = post_res.json()["id"]

    patch_res = client.patch(
        f"/api/v1/incidents/{inc_id}",
        json={"severity": "MEDIUM", "delay_seconds": 300, "radius_meters": 200.0},
    )
    assert patch_res.status_code == 200
    updated_data = patch_res.json()
    assert updated_data["severity"] == "MEDIUM"
    assert updated_data["delay_seconds"] == 300
    assert updated_data["radius_meters"] == 200.0

    timeline = client.get(f"/api/v1/incidents/{inc_id}/timeline").json()
    assert len(timeline) == 2
    assert timeline[1]["event_type"] == "UPDATED"


# ==============================================================================
# 3. Provider Synchronization and Deduplication Tests
# ==============================================================================


@pytest.mark.asyncio
async def test_create_and_update_from_tomtom_event(isolated_incident_stack):
    """External provider incident upsert creates new incident, then updates existing without duplicating."""
    service = isolated_incident_stack["service"]
    repo = isolated_incident_stack["repo"]

    payload1 = IncidentCreate(
        incident_type=IncidentType.ROAD_OBSTRUCTION,
        severity=IncidentSeverity.CRITICAL,
        title="TomTom Hazard: Road Closed on CA-1",
        description="Road closed due to mudslide",
        latitude=37.7500,
        longitude=-122.4900,
        affected_roads=["CA-1"],
        source="tomtom",
        provider_incident_id="TTI-sf-101",
        delay_seconds=1200,
    )

    # 1. Initial creation
    inc1, is_new1 = await service.upsert_from_provider(payload1, actor="tomtom-monitor")
    assert is_new1 is True
    assert inc1.provider_incident_id == "TTI-sf-101"
    assert inc1.source == "tomtom"

    # Verify total incident count is 1
    items, total = await repo.list()
    assert total == 1

    # 2. Second external update for same provider_incident_id with changed delay
    payload2 = IncidentCreate(
        incident_type=IncidentType.ROAD_OBSTRUCTION,
        severity=IncidentSeverity.HIGH,
        title="TomTom Hazard: Road Closed on CA-1 (Updated)",
        description="Mudslide cleared, one lane reopened",
        latitude=37.7500,
        longitude=-122.4900,
        affected_roads=["CA-1"],
        source="tomtom",
        provider_incident_id="TTI-sf-101",
        delay_seconds=400,
    )

    inc2, is_new2 = await service.upsert_from_provider(payload2, actor="tomtom-monitor")
    assert is_new2 is False
    assert inc2.id == inc1.id  # Same incident ID!

    # Verify total incident count remains EXACTLY 1 (no duplicates!)
    items, total = await repo.list()
    assert total == 1
    assert items[0].delay_seconds == 400
    assert items[0].severity == "HIGH"

    # Verify timeline recorded EXTERNAL_UPDATE
    timeline = await repo.get_timeline(inc1.id)
    assert len(timeline) == 2
    assert timeline[0].event_type == "CREATED"
    assert timeline[1].event_type == "EXTERNAL_UPDATE"
    assert "External update from tomtom" in timeline[1].message


def test_list_incidents_unconfigured_db():
    """GET /incidents without repository override returns 503 when DATABASE_URL is unconfigured."""
    # Ensure no override is active
    app.dependency_overrides.pop(get_incident_repository, None)
    app.dependency_overrides.pop(get_incident_service, None)

    response = client.get("/api/v1/incidents")
    assert response.status_code == 503
    assert "Database service is unconfigured or unavailable" in response.json()["detail"]


@pytest.mark.asyncio
async def test_provider_incident_clearance_and_reactivation(isolated_incident_stack):
    """
    Tests that a resolved incident can be automatically re-activated if
    reported again by an external provider, with full audit trail.
    """
    service = isolated_incident_stack["service"]

    # 1. Create provider incident
    payload = IncidentCreate(
        incident_type=IncidentType.ROADWORKS,
        severity=IncidentSeverity.LOW,
        title="Nightly maintenance",
        description="Scheduled resurfacing",
        latitude=37.7700,
        longitude=-122.4100,
        source="tomtom",
        provider_incident_id="TTI-maint-01",
    )
    inc, _ = await service.upsert_from_provider(payload)
    assert inc.status == "ACTIVE"

    # 2. Resolve incident
    await service.resolve_incident(
        inc.id, IncidentResolveRequest(resolved_by="system_auto_clearance", resolution_notes="Cleared from provider feed")
    )
    resolved_inc = await service.get_incident(inc.id)
    assert resolved_inc.status == "RESOLVED"

    # 3. Provider sends update again -> Must re-activate!
    re_inc, is_new = await service.upsert_from_provider(payload)
    assert is_new is False
    assert re_inc.id == inc.id
    assert re_inc.status == "ACTIVE"
    assert re_inc.resolved_at is None

    timeline = await service.get_timeline(inc.id)
    events = [e.event_type for e in timeline]
    assert "RESOLVED" in events
    assert events[-1] == "EXTERNAL_UPDATE"
    assert "re-activated" in timeline[-1].message

