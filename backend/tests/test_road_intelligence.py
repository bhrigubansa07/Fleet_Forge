import os
import uuid
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional
import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventPublisher,
    RoadIncidentEventType,
)
from app.modules.road_intelligence.monitor import (
    MonitorLeaderElection,
    RoadMonitorService,
)
from app.modules.road_intelligence.providers.tomtom import TomTomTrafficProvider
from app.modules.road_intelligence.repository import InMemoryRoadIncidentRepository
from app.modules.road_intelligence.router import (
    get_event_publisher,
    get_road_incident_repository,
    get_traffic_provider,
    get_road_intelligence_service,
    get_road_monitor,
    get_routing_client,
)
from app.modules.road_intelligence.schemas import (
    BoundingBox,
    FleetForgeIncidentType,
    GeoJSONGeometry,
    IncidentSeverity,
    ProviderAPIError,
    ProviderConfigurationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
    RawTrafficIncident,
    RoadIncidentStatus,
)
from app.modules.road_intelligence.service import RoadIntelligenceService
from app.modules.routing.tomtom_router import (
    RoutePoint,
    TomTomRoutingClient,
)

client = TestClient(app)


# ==============================================================================
# Fixtures & Mock Setup
# ==============================================================================


@pytest.fixture
def isolated_road_stack():
    """Provides isolated repository, publisher, service, and TomTom provider."""
    repo = InMemoryRoadIncidentRepository()
    publisher = RoadIncidentEventPublisher()
    service = RoadIntelligenceService(repository=repo, publisher=publisher, grace_cycles=2)
    provider = TomTomTrafficProvider(api_key="TEST_API_KEY", api_version="2")
    monitor = RoadMonitorService(provider=provider, service=service, interval_seconds=1)
    routing_client = TomTomRoutingClient(api_key="TEST_API_KEY")

    app.dependency_overrides[get_road_incident_repository] = lambda: repo
    app.dependency_overrides[get_traffic_provider] = lambda: provider
    app.dependency_overrides[get_road_intelligence_service] = lambda: service
    app.dependency_overrides[get_road_monitor] = lambda: monitor
    app.dependency_overrides[get_routing_client] = lambda: routing_client
    app.dependency_overrides[get_event_publisher] = lambda: publisher

    yield {
        "repo": repo,
        "publisher": publisher,
        "service": service,
        "provider": provider,
        "monitor": monitor,
        "routing_client": routing_client,
    }

    app.dependency_overrides.pop(get_road_incident_repository, None)
    app.dependency_overrides.pop(get_traffic_provider, None)
    app.dependency_overrides.pop(get_road_intelligence_service, None)
    app.dependency_overrides.pop(get_road_monitor, None)
    app.dependency_overrides.pop(get_routing_client, None)
    app.dependency_overrides.pop(get_event_publisher, None)


# Sample TomTom Orbis Payloads (with dynamic valid timestamps)
NOW = datetime.now(timezone.utc)
FUTURE_END = (NOW + timedelta(hours=4)).isoformat()

SAMPLE_ORBIS_CLOSURE = {
    "id": "orbis-closure-01",
    "type": "Feature",
    "geometry": {
        "type": "LineString",
        "coordinates": [
            [-122.4050, 37.7800],
            [-122.4100, 37.7850],
        ],
    },
    "properties": {
        "iconCategory": "roadClosed",
        "magnitudeOfDelay": 4,
        "events": [{"description": "I-80 Southbound closed due to structural hazard", "code": 101}],
        "startTime": (NOW - timedelta(hours=1)).isoformat(),
        "endTime": FUTURE_END,
        "length": 1200.0,
        "delay": 1800,
        "roadNumbers": ["I-80", "US-101"],
        "timeValidity": "present",
    },
}

SAMPLE_ORBIS_LANE_CLOSURE = {
    "id": "orbis-lane-02",
    "type": "Feature",
    "geometry": {
        "type": "LineString",
        "coordinates": [
            [-122.4200, 37.7600],
            [-122.4250, 37.7650],
        ],
    },
    "properties": {
        "iconCategory": "laneClosed",
        "magnitudeOfDelay": 2,
        "events": [{"description": "Left lane closed for utility maintenance", "code": 301}],
        "startTime": (NOW - timedelta(hours=1)).isoformat(),
        "endTime": FUTURE_END,
        "length": 600.0,
        "delay": 300,
        "roadNumbers": ["CA-1"],
        "timeValidity": "present",
    },
}

SAMPLE_ORBIS_ACCIDENT = {
    "id": "orbis-accident-03",
    "type": "Feature",
    "geometry": {
        "type": "Point",
        "coordinates": [-122.3950, 37.7720],
    },
    "properties": {
        "iconCategory": "accident",
        "magnitudeOfDelay": 3,
        "events": [{"description": "Collision blocking two lanes", "code": 201}],
        "startTime": (NOW - timedelta(minutes=30)).isoformat(),
        "endTime": FUTURE_END,
        "length": 400.0,
        "delay": 650,
        "roadNumbers": ["I-280"],
        "timeValidity": "present",
    },
}

SAMPLE_ORBIS_JAM = {
    "id": "orbis-jam-04",
    "type": "Feature",
    "geometry": {
        "type": "LineString",
        "coordinates": [
            [-122.3900, 37.7500],
            [-122.3950, 37.7550],
        ],
    },
    "properties": {
        "iconCategory": "jam",
        "magnitudeOfDelay": 2,
        "events": [{"description": "Heavy congestion on corridor", "code": 401}],
        "startTime": (NOW - timedelta(minutes=20)).isoformat(),
        "endTime": FUTURE_END,
        "length": 2500.0,
        "delay": 420,
        "roadNumbers": ["US-101"],
        "timeValidity": "present",
    },
}

SAMPLE_ORBIS_ROADWORKS = {
    "id": "orbis-roadworks-05",
    "type": "Feature",
    "geometry": {
        "type": "LineString",
        "coordinates": [
            [-122.4100, 37.7700],
            [-122.4150, 37.7750],
        ],
    },
    "properties": {
        "iconCategory": "roadWorks",
        "magnitudeOfDelay": 1,
        "events": [{"description": "Scheduled road resurfacing", "code": 501}],
        "startTime": (NOW - timedelta(minutes=40)).isoformat(),
        "endTime": FUTURE_END,
        "length": 800.0,
        "delay": 150,
        "roadNumbers": ["Mission St"],
        "timeValidity": "present",
    },
}


# ==============================================================================
# 1. Configuration & Security Tests
# ==============================================================================


def test_status_reports_unconfigured_when_key_is_missing():
    """GET /road-intelligence/status reports unconfigured without fabricating data."""
    unconfigured_provider = TomTomTrafficProvider(api_key=None)
    app.dependency_overrides[get_traffic_provider] = lambda: unconfigured_provider

    try:
        response = client.get("/api/v1/road-intelligence/status")
        assert response.status_code == 200
        data = response.json()
        assert data["traffic_provider"] == "tomtom"
        assert data["is_configured"] is False
    finally:
        app.dependency_overrides.pop(get_traffic_provider, None)


def test_poll_fails_with_503_when_api_key_missing():
    """POST /road-intelligence/monitor/poll returns 503 if API key is missing."""
    unconfigured_provider = TomTomTrafficProvider(api_key="")
    app.dependency_overrides[get_traffic_provider] = lambda: unconfigured_provider

    try:
        response = client.post("/api/v1/road-intelligence/monitor/poll")
        assert response.status_code == 503
        assert "not configured" in response.json()["detail"]
    finally:
        app.dependency_overrides.pop(get_traffic_provider, None)


def test_provider_raises_configuration_error_on_direct_call():
    """Direct provider call without key raises ProviderConfigurationError."""
    provider = TomTomTrafficProvider(api_key=None)
    bbox = BoundingBox(min_lon=-122.5, min_lat=37.7, max_lon=-122.4, max_lat=37.8)

    with pytest.raises(ProviderConfigurationError):
        import asyncio
        asyncio.run(provider.fetch_incidents(bbox))


# ==============================================================================
# 2. TomTom Orbis v2 Detection & Classification Tests
# ==============================================================================


def test_orbis_road_closure_detection(isolated_road_stack):
    """Road closures ('roadClosed' / 8) map to ROAD_OBSTRUCTION and CRITICAL."""
    provider = isolated_road_stack["provider"]
    payload = {"trafficModelId": "123", "incidents": [SAMPLE_ORBIS_CLOSURE]}

    incidents = provider._parse_tomtom_response(payload)
    assert len(incidents) == 1
    raw = incidents[0]
    assert raw.provider_incident_id == "orbis-closure-01"

    inc_type, severity = provider.classify_incident(raw)
    assert inc_type == FleetForgeIncidentType.ROAD_OBSTRUCTION
    assert severity == IncidentSeverity.CRITICAL


def test_orbis_lane_closure_detection(isolated_road_stack):
    """Lane closures ('laneClosed' / 7) map to ROAD_OBSTRUCTION and HIGH."""
    provider = isolated_road_stack["provider"]
    payload = {"trafficModelId": "123", "incidents": [SAMPLE_ORBIS_LANE_CLOSURE]}

    incidents = provider._parse_tomtom_response(payload)
    assert len(incidents) == 1
    raw = incidents[0]

    inc_type, severity = provider.classify_incident(raw)
    assert inc_type == FleetForgeIncidentType.ROAD_OBSTRUCTION
    assert severity == IncidentSeverity.HIGH


def test_orbis_accident_detection(isolated_road_stack):
    """Accidents ('accident' / 1) map to ACCIDENT and HIGH."""
    provider = isolated_road_stack["provider"]
    payload = {"trafficModelId": "123", "incidents": [SAMPLE_ORBIS_ACCIDENT]}

    incidents = provider._parse_tomtom_response(payload)
    assert len(incidents) == 1
    raw = incidents[0]

    inc_type, severity = provider.classify_incident(raw)
    assert inc_type == FleetForgeIncidentType.ACCIDENT
    assert severity == IncidentSeverity.HIGH


def test_orbis_traffic_congestion_never_classified_as_road_closure(isolated_road_stack):
    """
    Traffic jams ('jam' / 6) MUST be classified as TRAFFIC_CONGESTION.
    Ordinary congestion must NEVER be interpreted as a confirmed road closure!
    """
    provider = isolated_road_stack["provider"]
    payload = {"trafficModelId": "123", "incidents": [SAMPLE_ORBIS_JAM]}

    incidents = provider._parse_tomtom_response(payload)
    assert len(incidents) == 1
    raw = incidents[0]

    inc_type, severity = provider.classify_incident(raw)
    assert inc_type == FleetForgeIncidentType.TRAFFIC_CONGESTION
    assert inc_type != FleetForgeIncidentType.ROAD_OBSTRUCTION
    assert severity == IncidentSeverity.MEDIUM


def test_orbis_roadworks_detection(isolated_road_stack):
    """Roadworks ('roadWorks' / 9) map to ROADWORKS."""
    provider = isolated_road_stack["provider"]
    payload = {"trafficModelId": "123", "incidents": [SAMPLE_ORBIS_ROADWORKS]}

    incidents = provider._parse_tomtom_response(payload)
    assert len(incidents) == 1
    raw = incidents[0]

    inc_type, severity = provider.classify_incident(raw)
    assert inc_type == FleetForgeIncidentType.ROADWORKS


def test_orbis_weather_hazards_detection(isolated_road_stack):
    """Flooding, ice, fog, dangerous conditions, and wind map to WEATHER_HAZARD."""
    provider = isolated_road_stack["provider"]

    for cat in ("flooding", "ice", "fog", "dangerousConditions", "wind"):
        raw = RawTrafficIncident(
            provider_name="tomtom",
            provider_incident_id=f"weather-{cat}",
            original_category=cat,
            description=f"Severe {cat} along mountain pass",
            geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
        )
        inc_type, sev = provider.classify_incident(raw)
        assert inc_type == FleetForgeIncidentType.WEATHER_HAZARD
        assert sev in (IncidentSeverity.HIGH, IncidentSeverity.MEDIUM)


# ==============================================================================
# 3. Deduplication, Incident Updates & Grace-Period Clearing
# ==============================================================================


@pytest.mark.asyncio
async def test_duplicate_incident_deduplication(isolated_road_stack):
    """Subsequent cycles with identical incident update freshness without duplicate records."""
    service: RoadIntelligenceService = isolated_road_stack["service"]
    provider = isolated_road_stack["provider"]
    published: List[RoadIncidentEvent] = []

    service.publisher.subscribe(lambda ev: published.append(ev) or None)

    raw = RawTrafficIncident(
        provider_name="tomtom",
        provider_incident_id="dup-test-01",
        original_category="roadClosed",
        description="Main St Bridge Closed",
        geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
        affected_road_numbers=["Main St"],
        delay_seconds=600,
    )

    # 1. First ingestion -> detected
    res1 = await service.process_provider_incidents(provider, [raw])
    assert res1["detected"] == 1
    assert len(published) == 1
    assert published[0].event_type == RoadIncidentEventType.ROAD_INCIDENT_DETECTED

    # 2. Duplicate ingestion -> unchanged
    res2 = await service.process_provider_incidents(provider, [raw])
    assert res2["detected"] == 0
    assert res2["unchanged"] == 1
    assert len(published) == 1  # No duplicate event broadcasted
    assert await service.repository.count_total() == 1


@pytest.mark.asyncio
async def test_incident_updates_emitted(isolated_road_stack):
    """Modified delay or description updates record and emits ROAD_INCIDENT_UPDATED."""
    service: RoadIntelligenceService = isolated_road_stack["service"]
    provider = isolated_road_stack["provider"]
    published: List[RoadIncidentEvent] = []

    service.publisher.subscribe(lambda ev: published.append(ev) or None)

    raw_v1 = RawTrafficIncident(
        provider_name="tomtom",
        provider_incident_id="update-test-01",
        original_category="accident",
        description="Stall on right shoulder",
        geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
        delay_seconds=120,
    )
    await service.process_provider_incidents(provider, [raw_v1])

    raw_v2 = RawTrafficIncident(
        provider_name="tomtom",
        provider_incident_id="update-test-01",
        original_category="accident",
        description="Multi-car crash blocking 3 lanes",
        geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
        delay_seconds=1800,
    )
    res2 = await service.process_provider_incidents(provider, [raw_v2])
    assert res2["updated"] == 1
    assert len(published) == 2
    assert published[1].event_type == RoadIncidentEventType.ROAD_INCIDENT_UPDATED
    assert published[1].delay_seconds == 1800


@pytest.mark.asyncio
async def test_incident_clearance_after_grace_period(isolated_road_stack):
    """Disappeared incidents are cleared only after grace period (2 cycles)."""
    service: RoadIntelligenceService = isolated_road_stack["service"]
    provider = isolated_road_stack["provider"]
    published: List[RoadIncidentEvent] = []

    service.publisher.subscribe(lambda ev: published.append(ev) or None)

    raw = RawTrafficIncident(
        provider_name="tomtom",
        provider_incident_id="temp-incident-99",
        original_category="accident",
        description="Overturned vehicle",
        geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
    )
    await service.process_provider_incidents(provider, [raw])
    assert len(published) == 1

    # Cycle 1 missing: in grace period
    await service.process_provider_incidents(provider, [])
    assert len(published) == 1
    rec = await service.repository.get_by_provider_id("tomtom", "temp-incident-99")
    assert rec.status == RoadIncidentStatus.ACTIVE.value

    # Cycle 2 missing: grace period expired -> cleared
    await service.process_provider_incidents(provider, [])
    assert len(published) == 2
    assert published[1].event_type == RoadIncidentEventType.ROAD_INCIDENT_CLEARED
    rec_after = await service.repository.get_by_provider_id("tomtom", "temp-incident-99")
    assert rec_after.status == RoadIncidentStatus.RESOLVED.value


# ==============================================================================
# 4. Bounding-Box Validation & Splitting
# ==============================================================================


def test_bounding_box_validation():
    """Validates order of coordinates and rejection of inverted bounds."""
    # Valid
    bbox = BoundingBox(min_lon=-122.5, min_lat=37.7, max_lon=-122.3, max_lat=37.9)
    assert bbox.to_tomtom_bbox_str() == "-122.500000,37.700000,-122.300000,37.900000"

    # Inverted longitude raises ValueError
    with pytest.raises(ValueError):
        BoundingBox(min_lon=10.0, min_lat=20.0, max_lon=5.0, max_lat=25.0)

    # Inverted latitude raises ValueError
    with pytest.raises(ValueError):
        BoundingBox(min_lon=10.0, min_lat=30.0, max_lon=15.0, max_lat=25.0)


def test_large_bounding_box_splitting():
    """Large bounding boxes exceeding maximum dimension (>0.8 deg) are subdivided."""
    # 2.0 degrees wide by 1.6 degrees tall
    large_bbox = BoundingBox(min_lon=-123.0, min_lat=37.0, max_lon=-121.0, max_lat=38.6)
    sub_boxes = RoadMonitorService.split_bounding_box(large_bbox, max_dimension=0.8)

    assert len(sub_boxes) >= 4
    for box in sub_boxes:
        assert (box.max_lon - box.min_lon) <= 0.80001
        assert (box.max_lat - box.min_lat) <= 0.80001


# ==============================================================================
# 5. Provider Retry Behaviour & Failure Resilience
# ==============================================================================


@pytest.mark.asyncio
async def test_provider_exponential_backoff_retry_success(isolated_road_stack):
    """Provider retries transient 429/timeouts with exponential backoff and succeeds."""
    attempts = 0

    def mock_handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            # Simulate 2 transient 429 rate limit responses
            return httpx.Response(429, text="Rate limit exceeded")
        # 3rd attempt succeeds
        return httpx.Response(
            200,
            json={"trafficModelId": "test", "incidents": [SAMPLE_ORBIS_CLOSURE]},
        )

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(mock_handler))
    provider = TomTomTrafficProvider(api_key="TEST_KEY", http_client=mock_client)
    monitor = RoadMonitorService(provider=provider, service=isolated_road_stack["service"])

    bbox = BoundingBox(min_lon=-122.5, min_lat=37.7, max_lon=-122.4, max_lat=37.8)
    incidents = await monitor._fetch_with_backoff_retry(bbox, max_retries=3, base_delay=0.01)

    assert attempts == 3
    assert len(incidents) == 1
    assert incidents[0].provider_incident_id == "orbis-closure-01"


@pytest.mark.asyncio
async def test_provider_failure_does_not_clear_active_incidents(isolated_road_stack):
    """
    CRITICAL REQUIREMENT:
    Never interpret a provider timeout or failed request as proof that there are no incidents!
    Existing incidents MUST be retained upon provider errors.
    """
    service: RoadIntelligenceService = isolated_road_stack["service"]

    # Pre-seed an active incident
    existing = RawTrafficIncident(
        provider_name="tomtom",
        provider_incident_id="critical-corridor-closure",
        original_category="roadClosed",
        description="Major Bridge Blockade",
        geometry=GeoJSONGeometry(type="Point", coordinates=[-122.4, 37.7]),
    )
    await service.process_provider_incidents(isolated_road_stack["provider"], [existing])
    assert await service.repository.count_active() == 1

    # Now simulate provider timeout failure in monitor
    def failing_handler(request: httpx.Request):
        raise httpx.TimeoutException("TomTom Gateway Timeout")

    failing_client = httpx.AsyncClient(transport=httpx.MockTransport(failing_handler))
    failing_provider = TomTomTrafficProvider(api_key="TEST_KEY", http_client=failing_client)
    monitor = RoadMonitorService(provider=failing_provider, service=service)

    # Execute poll while provider fails
    poll_res = await monitor.poll_once()
    assert poll_res["status"] == "error"

    # Verify existing incident was NOT marked missing or cleared!
    assert await service.repository.count_active() == 1
    retained = await service.repository.get_by_provider_id("tomtom", "critical-corridor-closure")
    assert retained.status == RoadIncidentStatus.ACTIVE.value
    assert retained.missed_poll_cycles == 0


# ==============================================================================
# 6. Monitoring Lifecycle & Leader Election
# ==============================================================================


@pytest.mark.asyncio
async def test_monitoring_task_lifecycle_and_leader_election(isolated_road_stack):
    """Tests leader election, startup, prevention of duplicate tasks, and stop."""
    leader_lock = MonitorLeaderElection()
    monitor: RoadMonitorService = isolated_road_stack["monitor"]
    monitor.leader_election = leader_lock

    # 1. Start leader monitor
    started_1 = monitor.start()
    assert started_1 is True
    assert monitor.is_running is True

    # 2. Second start attempt in same process rejected
    started_2 = monitor.start()
    assert started_2 is False

    # 3. Simulate second worker attempting to start with locked file
    second_worker_lock = MonitorLeaderElection(lock_path=leader_lock.lock_path)
    second_monitor = RoadMonitorService(
        provider=isolated_road_stack["provider"],
        service=isolated_road_stack["service"],
        leader_lock=second_worker_lock,
    )
    started_second_worker = second_monitor.start()
    assert started_second_worker is False  # Second worker stands down
    assert second_monitor.is_running is False

    # 4. Clean shutdown of leader releases lock
    stopped = monitor.stop()
    assert stopped is True
    assert monitor.is_running is False


# ==============================================================================
# 7. Route Intelligence Preparation (TomTom Calculate Route)
# ==============================================================================


@pytest.mark.asyncio
async def test_route_calculation_primary_and_alternative(isolated_road_stack):
    """Calculates primary and alternative routes via TomTom Calculate Route service."""
    mock_routing_response = {
        "routes": [
            {
                "summary": {
                    "lengthInMeters": 14200.0,
                    "travelTimeInSeconds": 1150.0,
                    "trafficDelayInSeconds": 180.0,
                },
                "legs": [
                    {
                        "points": [
                            {"latitude": 37.7749, "longitude": -122.4194},
                            {"latitude": 37.7850, "longitude": -122.4050},
                        ]
                    }
                ],
            },
            {
                "summary": {
                    "lengthInMeters": 16500.0,
                    "travelTimeInSeconds": 1320.0,
                    "trafficDelayInSeconds": 30.0,
                },
                "legs": [
                    {
                        "points": [
                            {"latitude": 37.7749, "longitude": -122.4194},
                            {"latitude": 37.7900, "longitude": -122.4100},
                        ]
                    }
                ],
            },
        ]
    }

    mock_client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json=mock_routing_response))
    )
    routing_client = TomTomRoutingClient(api_key="TEST_KEY", http_client=mock_client)

    origin = RoutePoint(latitude=37.7749, longitude=-122.4194)
    dest = RoutePoint(latitude=37.7850, longitude=-122.4050)

    result = await routing_client.calculate_route(origin=origin, destination=dest, max_alternatives=1)
    assert result.primary_route.distance_meters == 14200.0
    assert result.primary_route.travel_time_seconds == 1150.0
    assert result.primary_route.traffic_delay_seconds == 180.0
    assert len(result.alternative_routes) == 1
    assert result.alternative_routes[0].distance_meters == 16500.0
    assert result.primary_route.geometry_geojson["type"] == "LineString"


@pytest.mark.asyncio
async def test_route_calculation_truck_restriction_fallback(isolated_road_stack):
    """When truck-specific parameters trigger HTTP 400, client safely falls back to standard mode."""
    attempts = 0

    def mock_routing_fallback(req: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if "travelMode=truck" in str(req.url):
            # Simulate tier rejecting truck parameters
            return httpx.Response(400, text="Truck restrictions not supported on subscription")
        return httpx.Response(
            200,
            json={
                "routes": [
                    {
                        "summary": {"lengthInMeters": 12000.0, "travelTimeInSeconds": 900.0, "trafficDelayInSeconds": 0.0},
                        "legs": [{"points": [{"latitude": 37.7, "longitude": -122.4}]}],
                    }
                ]
            },
        )

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(mock_routing_fallback))
    routing_client = TomTomRoutingClient(api_key="TEST_KEY", http_client=mock_client)

    origin = RoutePoint(latitude=37.7, longitude=-122.4)
    dest = RoutePoint(latitude=37.8, longitude=-122.3)

    result = await routing_client.calculate_route(
        origin=origin,
        destination=dest,
        vehicle_type="truck",
        vehicle_weight_kg=25000.0,
    )
    assert attempts == 2  # First failed with 400, second fallback succeeded
    assert result.primary_route.vehicle_restrictions_applied is False
    assert result.primary_route.distance_meters == 12000.0


# ==============================================================================
# 8. Frontend Integration Contract & Recent Events API
# ==============================================================================


@pytest.mark.asyncio
async def test_frontend_event_broadcasting_contracts(isolated_road_stack):
    """Verifies all Phase 6 event types serialize into the frontend contract."""
    publisher: RoadIncidentEventPublisher = isolated_road_stack["publisher"]

    test_id = uuid.uuid4()
    # 1. Emit Impact Ready
    await publisher.emit_impact_ready(
        incident_id=test_id,
        affected_vehicle_ids=["FF-104", "FF-219"],
        severity=IncidentSeverity.CRITICAL,
        description="Impact assessment for I-80 blockage",
        geometry={"type": "Point", "coordinates": [-122.4, 37.7]},
        affected_roads=["I-80"],
    )

    # 2. Emit Route Alternative Ready
    await publisher.emit_route_alternative_ready(
        incident_id=test_id,
        vehicle_id="FF-104",
        route_changes={"new_waypoints": [[-122.41, 37.78]], "eta_delta_minutes": 8.5},
    )

    # 3. Emit Action Recommendation
    await publisher.emit_action_recommendation(
        incident_id=test_id,
        vehicle_id="FF-104",
        recommended_actions=["REROUTE_VIA_BAY_BRIDGE"],
        reason="Approaching severe obstruction upstream",
    )

    # Verify through API endpoint GET /road-intelligence/events/recent
    response = client.get("/api/v1/road-intelligence/events/recent")
    assert response.status_code == 200
    events_data = response.json()
    assert len(events_data) >= 3

    event_types = [e["event_type"] for e in events_data]
    assert RoadIncidentEventType.FLEET_IMPACT_ANALYSIS_READY.value in event_types
    assert RoadIncidentEventType.ROUTE_ALTERNATIVE_READY.value in event_types
    assert RoadIncidentEventType.ACTION_RECOMMENDATION_CREATED.value in event_types

    # Validate frontend structure
    sample = events_data[0]
    assert "event_type" in sample
    assert "incident_id" in sample
    assert "severity" in sample
    assert "affected_vehicle_ids" in sample
    assert "last_updated_timestamp" in sample
    assert "data_source" in sample


from app.core.config import settings

# ==============================================================================
# 9. Optional Real API Integration Test
# ==============================================================================


@pytest.mark.skipif(
    not (os.getenv("TOMTOM_API_KEY") or (settings.TOMTOM_API_KEY and settings.TOMTOM_API_KEY != "TEST_API_KEY")),
    reason="Live TomTom integration requires a real TOMTOM_API_KEY configured.",
)
@pytest.mark.asyncio
async def test_live_tomtom_api_connection():
    """
    OPTIONAL LIVE TEST: Executes a real query against TomTom Orbis Traffic Incident Details API v2.
    Only runs when a genuine TOMTOM_API_KEY is present in the environment or .env.
    """
    api_key = os.environ.get("TOMTOM_API_KEY") or settings.TOMTOM_API_KEY
    provider = TomTomTrafficProvider(api_key=api_key, api_version="2")

    # San Francisco downtown bounding box
    bbox = BoundingBox(min_lon=-122.43, min_lat=37.76, max_lon=-122.39, max_lat=37.80)
    incidents = await provider.fetch_incidents(bbox)

    assert isinstance(incidents, list)
    await provider.close()


@pytest.mark.skipif(
    not (os.getenv("TOMTOM_API_KEY") or (settings.TOMTOM_API_KEY and settings.TOMTOM_API_KEY != "TEST_API_KEY")),
    reason="Live TomTom integration requires a real TOMTOM_API_KEY configured.",
)
@pytest.mark.asyncio
async def test_live_tomtom_routing_connection():
    """
    OPTIONAL LIVE TEST: Executes a real route calculation against TomTom Routing API.
    Only runs when a genuine TOMTOM_API_KEY is present in the environment or .env.
    """
    api_key = os.environ.get("TOMTOM_API_KEY") or settings.TOMTOM_API_KEY
    routing_client = TomTomRoutingClient(api_key=api_key)

    origin = RoutePoint(latitude=37.7749, longitude=-122.4194)
    dest = RoutePoint(latitude=37.7850, longitude=-122.4050)
    result = await routing_client.calculate_route(origin=origin, destination=dest)

    assert result.primary_route.distance_meters > 0
    assert result.primary_route.travel_time_seconds > 0
    assert len(result.primary_route.coordinates) > 0
    await routing_client.close()
