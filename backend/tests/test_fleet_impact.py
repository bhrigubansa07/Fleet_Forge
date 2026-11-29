import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.fleet_impact.kinematics import (
    evaluate_incident_on_route,
    haversine_distance,
    project_point_onto_polyline,
)
from app.modules.fleet_impact.route_registry import InMemoryVehicleRouteRegistry
from app.modules.fleet_impact.router import (
    get_fleet_impact_service,
    get_route_registry,
)
from app.modules.fleet_impact.schemas import (
    ThreatTier,
    VehicleRoutePlan,
)
from app.modules.fleet_impact.service import (
    FleetImpactService,
    VehicleSnapshot,
)
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventType,
    RoadIncidentEventPublisher,
)

client = TestClient(app)


# Sample linear east-west corridor in San Francisco along Market St
# [-122.4200, 37.7700] -> [-122.4100, 37.7800] -> [-122.4000, 37.7900]
SAMPLE_ROUTE_COORDS = [
    [-122.4200, 37.7700],  # Km 0: Origin (Mission/Van Ness)
    [-122.4150, 37.7750],  # Km ~0.7
    [-122.4100, 37.7800],  # Km ~1.4 (Civic Center)
    [-122.4050, 37.7850],  # Km ~2.1 (Powell)
    [-122.4000, 37.7900],  # Km ~2.8: Destination (Embarcadero)
]


@pytest.fixture
def isolated_impact_stack():
    """Provides an isolated route registry, event publisher, and service."""
    registry = InMemoryVehicleRouteRegistry()
    publisher = RoadIncidentEventPublisher()
    service = FleetImpactService(route_registry=registry, publisher=publisher)

    app.dependency_overrides[get_route_registry] = lambda: registry
    app.dependency_overrides[get_fleet_impact_service] = lambda: service

    yield {
        "registry": registry,
        "publisher": publisher,
        "service": service,
    }

    app.dependency_overrides.pop(get_route_registry, None)
    app.dependency_overrides.pop(get_fleet_impact_service, None)


# ==============================================================================
# 1. Topological & Kinematic Analysis Tests (Ahead vs. Behind vs. Proximity)
# ==============================================================================


def test_vehicle_near_incident_but_unaffected_route():
    """
    Critical requirement: Vehicles near an incident with unaffected routes are NOT classified as affected.
    Tests a vehicle located only 200m away from the hazard, but whose route polyline runs on a different street.
    """
    # Incident is at [-122.4050, 37.7850]
    incident_geom = {"type": "Point", "coordinates": [-122.4050, 37.7850]}

    # Vehicle route runs far to the north along Columbus Ave / Bay St
    unaffected_route = [
        [-122.4250, 37.8050],
        [-122.4150, 37.8050],
        [-122.4050, 37.8050],  # ~2.2 km north of hazard
    ]

    # Vehicle is temporarily near the incident on a cross-street before turning north
    vehicle_lon = -122.4060
    vehicle_lat = 37.7860  # ~140m away geographically

    kinematics = evaluate_incident_on_route(
        vehicle_lon=vehicle_lon,
        vehicle_lat=vehicle_lat,
        vehicle_speed_kmh=40.0,
        vehicle_heading=0.0,
        incident_geometry=incident_geom,
        route_polyline=unaffected_route,
        buffer_meters=150.0,
    )

    # Lateral distance to planned route is over 2,000 meters!
    assert kinematics.distance_off_route_m > 1500.0
    assert kinematics.route_intersection_point is None


def test_incident_behind_vehicle_already_passed():
    """
    A vehicle that has already traversed past the hazard must be classified as UNAFFECTED,
    even if it is within close geographic proximity.
    """
    incident_geom = {"type": "Point", "coordinates": [-122.4150, 37.7750]}  # Near Km 0.7

    # Vehicle has already traveled to Km 2.1 [-122.4050, 37.7850] heading towards Embarcadero
    kinematics = evaluate_incident_on_route(
        vehicle_lon=-122.4050,
        vehicle_lat=37.7850,
        vehicle_speed_kmh=50.0,
        vehicle_heading=45.0,
        incident_geometry=incident_geom,
        route_polyline=SAMPLE_ROUTE_COORDS,
        buffer_meters=150.0,
    )

    # Incident is BEHIND the vehicle
    assert kinematics.is_ahead is False
    assert kinematics.distance_along_route_m < 0.0


def test_approaching_obstruction_tier_1_immediate_threat():
    """
    Tier 1 APPROACHING_OBSTRUCTION: Vehicle is <= 1000m away and time-to-impact <= 60s.
    """
    # Incident at Km ~1.4 [-122.4100, 37.7800]
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    # Vehicle is at Km ~0.9 [-122.4135, 37.7765], distance ~500m ahead, traveling at 60 km/h (16.7 m/s)
    kinematics = evaluate_incident_on_route(
        vehicle_lon=-122.4135,
        vehicle_lat=37.7765,
        vehicle_speed_kmh=60.0,
        vehicle_heading=45.0,
        incident_geometry=incident_geom,
        route_polyline=SAMPLE_ROUTE_COORDS,
        buffer_meters=150.0,
    )

    assert kinematics.is_ahead is True
    assert 400.0 <= kinematics.distance_along_route_m <= 600.0
    assert kinematics.estimated_time_to_impact_s is not None
    assert kinematics.estimated_time_to_impact_s <= 45.0  # Under 60s!
    assert kinematics.distance_off_route_m <= 10.0


# ==============================================================================
# 2. Multi-Vehicle and Multi-Incident Impact Analysis Tests
# ==============================================================================


@pytest.mark.asyncio
async def test_one_incident_affecting_multiple_vehicles(isolated_impact_stack):
    """
    Single road incident evaluated against multiple fleet vehicles:
    - Vehicle 1: Obstruction directly ahead on route -> Affected (Tier 1/2)
    - Vehicle 2: Obstruction directly ahead on route -> Affected (Tier 2)
    - Vehicle 3: On completely different corridor -> Unaffected (Tier 4)
    - Vehicle 4: Has already passed the hazard -> Unaffected (Tier 4)
    """
    registry = isolated_impact_stack["registry"]
    service = isolated_impact_stack["service"]

    # Register routes
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-101",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-102",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-103",
            origin=(-122.4500, 37.7500),
            destination=(-122.4600, 37.7600),
            route_coordinates=[[-122.4500, 37.7500], [-122.4600, 37.7600]],  # Sunset district
        )
    )
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-104",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )

    # Incident at [-122.4100, 37.7800] (Km 1.4 on Market St)
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}
    inc_id = uuid.uuid4()

    fleet_vehicles = [
        # FF-101 is at origin (Km 0), incident is 1.4km ahead -> Affected Tier 2
        VehicleSnapshot("FF-101", latitude=37.7700, longitude=-122.4200, speed_kmh=40.0),
        # FF-102 is at Km 1.1, incident is 300m ahead -> Affected Tier 1
        VehicleSnapshot("FF-102", latitude=37.7775, longitude=-122.4125, speed_kmh=50.0),
        # FF-103 is miles away in Sunset district -> Unaffected
        VehicleSnapshot("FF-103", latitude=37.7500, longitude=-122.4500, speed_kmh=40.0),
        # FF-104 is at Km 2.1, already passed the incident at Km 1.4 -> Unaffected
        VehicleSnapshot("FF-104", latitude=37.7850, longitude=-122.4050, speed_kmh=50.0),
    ]

    result = await service.assess_fleet_impact_for_incident(
        incident_id=inc_id,
        geometry=incident_geom,
        delay_seconds=900,
        fleet_vehicles=fleet_vehicles,
    )

    assert result.total_fleet_evaluated == 4
    assert result.affected_vehicles_count == 2
    assert result.tier_1_approaching_count == 1  # FF-102
    assert result.tier_2_obstructed_count == 1   # FF-101
    assert result.tier_4_unaffected_count == 2   # FF-103 (off corridor) + FF-104 (downstream)

    affected_ids = [a.vehicle_id for a in result.affected_vehicles]
    assert "FF-101" in affected_ids
    assert "FF-102" in affected_ids
    assert "FF-103" not in affected_ids
    assert "FF-104" not in affected_ids


@pytest.mark.asyncio
async def test_multiple_incidents_affecting_single_vehicle(isolated_impact_stack):
    """
    Two distinct road incidents along the same vehicle route are both correctly identified.
    """
    registry = isolated_impact_stack["registry"]
    service = isolated_impact_stack["service"]

    # Register vehicle route
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-201",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )

    vehicle = [VehicleSnapshot("FF-201", latitude=37.7700, longitude=-122.4200, speed_kmh=50.0)]

    # Incident 1 at Km 0.7
    inc1_geom = {"type": "Point", "coordinates": [-122.4150, 37.7750]}
    inc1_id = uuid.uuid4()
    res1 = await service.assess_fleet_impact_for_incident(
        incident_id=inc1_id, geometry=inc1_geom, fleet_vehicles=vehicle
    )
    assert res1.affected_vehicles_count == 1
    assert res1.affected_vehicles[0].vehicle_id == "FF-201"

    # Incident 2 at Km 2.1
    inc2_geom = {"type": "Point", "coordinates": [-122.4050, 37.7850]}
    inc2_id = uuid.uuid4()
    res2 = await service.assess_fleet_impact_for_incident(
        incident_id=inc2_id, geometry=inc2_geom, fleet_vehicles=vehicle
    )
    assert res2.affected_vehicles_count == 1
    assert res2.affected_vehicles[0].vehicle_id == "FF-201"


# ==============================================================================
# 3. Delivery Delay and SLA Risk Assessment Tests
# ==============================================================================


@pytest.mark.asyncio
async def test_delivery_sla_violation_risk_calculation(isolated_impact_stack):
    """
    Evaluates delivery delay estimation and SLA violation risk calculation.
    """
    registry = isolated_impact_stack["registry"]
    service = isolated_impact_stack["service"]

    now = datetime.now(timezone.utc)
    scheduled_eta = now + timedelta(minutes=10)
    sla_deadline = now + timedelta(minutes=20)  # 10 min SLA buffer

    # Vehicle with tight SLA
    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-301",
            delivery_id="DEL-9901",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
            scheduled_eta=scheduled_eta,
            sla_deadline=sla_deadline,
        )
    )

    vehicle = [
        VehicleSnapshot(
            "FF-301",
            latitude=37.7700,
            longitude=-122.4200,
            speed_kmh=50.0,
            assigned_delivery="DEL-9901",
        )
    ]

    # Incident with 30-minute delay (1800s) -> Will blow through 10-minute SLA buffer!
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}
    res = await service.assess_fleet_impact_for_incident(
        incident_id=uuid.uuid4(),
        geometry=incident_geom,
        delay_seconds=1800,
        fleet_vehicles=vehicle,
    )

    assert res.affected_vehicles_count == 1
    assessment = res.affected_vehicles[0]
    assert assessment.sla_violation_risk == "HIGH"
    assert assessment.delivery_id == "DEL-9901"
    assert assessment.new_estimated_arrival is not None
    assert assessment.new_estimated_arrival > sla_deadline


@pytest.mark.asyncio
async def test_missing_or_invalid_route_geometry_handled_as_unassessed(isolated_impact_stack):
    """
    Vehicles without routes or with invalid single-point coordinates are strictly classified
    as UNASSESSED_NO_ROUTE (not safe or unaffected), with no invented routes.
    """
    service = isolated_impact_stack["service"]

    # Vehicle with no registered route plan
    vehicles = [VehicleSnapshot("FF-UNROUTED", latitude=37.7700, longitude=-122.4200)]
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    res = await service.assess_fleet_impact_for_incident(
        incident_id=uuid.uuid4(),
        geometry=incident_geom,
        fleet_vehicles=vehicles,
    )

    assert res.total_fleet_evaluated == 1
    assert res.affected_vehicles_count == 0
    assert res.unassessed_vehicles_count == 1
    assert res.unassessed_vehicles[0].threat_tier == ThreatTier.UNASSESSED_NO_ROUTE
    assert res.unassessed_vehicles[0].delay_confidence == "UNAVAILABLE"
    assert "No usable planned route available" in res.unassessed_vehicles[0].reason


@pytest.mark.asyncio
async def test_missing_delay_estimate_handled_conservatively(isolated_impact_stack):
    """
    A confirmed obstruction with missing delay estimate must NOT be treated as zero delay.
    It receives an ESTIMATED_DEFAULT confidence and non-zero conservative delay.
    """
    registry = isolated_impact_stack["registry"]
    service = isolated_impact_stack["service"]

    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-CONSERVATIVE",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )

    vehicles = [VehicleSnapshot("FF-CONSERVATIVE", latitude=37.7700, longitude=-122.4200, speed_kmh=50.0)]
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}

    # Pass delay_seconds=None
    res = await service.assess_fleet_impact_for_incident(
        incident_id=uuid.uuid4(),
        geometry=incident_geom,
        delay_seconds=None,
        fleet_vehicles=vehicles,
    )

    assert res.affected_vehicles_count == 1
    assessment = res.affected_vehicles[0]
    assert assessment.estimated_delay_seconds > 0  # Not zero!
    assert assessment.delay_confidence == "ESTIMATED_DEFAULT"


# ==============================================================================
# 4. Event Broadcasting and REST Endpoint Tests
# ==============================================================================


@pytest.mark.asyncio
async def test_fleet_impact_analysis_ready_event_broadcast(isolated_impact_stack):
    """
    Verifies that FLEET_IMPACT_ANALYSIS_READY event is emitted conforming to Phase 4 contract.
    """
    registry = isolated_impact_stack["registry"]
    publisher = isolated_impact_stack["publisher"]
    service = isolated_impact_stack["service"]

    received_events = []

    async def listener(ev: RoadIncidentEvent):
        received_events.append(ev)

    publisher.subscribe(listener)

    await registry.set_active_route(
        VehicleRoutePlan(
            vehicle_id="FF-EVT",
            origin=(-122.4200, 37.7700),
            destination=(-122.4000, 37.7900),
            route_coordinates=SAMPLE_ROUTE_COORDS,
        )
    )

    inc_id = uuid.uuid4()
    incident_geom = {"type": "Point", "coordinates": [-122.4100, 37.7800]}
    vehicles = [VehicleSnapshot("FF-EVT", latitude=37.7700, longitude=-122.4200, speed_kmh=50.0)]

    await service.assess_fleet_impact_for_incident(
        incident_id=inc_id,
        geometry=incident_geom,
        delay_seconds=600,
        fleet_vehicles=vehicles,
    )

    # Verify event was broadcast
    assert len(received_events) == 1
    event = received_events[0]
    assert event.event_type == RoadIncidentEventType.FLEET_IMPACT_ANALYSIS_READY
    assert event.incident_id == inc_id
    assert event.affected_vehicle_ids == ["FF-EVT"]
    assert event.timestamp is not None

    frontend_dict = event.to_frontend_dict()
    assert frontend_dict["event_type"] == "FLEET_IMPACT_ANALYSIS_READY"
    assert frontend_dict["affected_vehicle_ids"] == ["FF-EVT"]
    assert frontend_dict["incident_id"] == str(inc_id)


def test_fleet_impact_api_routes_lifecycle(isolated_impact_stack):
    """
    Tests REST routes under /api/v1/fleet-impact:
    - POST /routes (register)
    - GET /routes (list)
    - GET /routes/{vehicle_id} (detail)
    - POST /assess (evaluate)
    - DELETE /routes/{vehicle_id} (clear)
    """
    # 1. Register route
    route_payload = {
        "vehicle_id": "FF-API-01",
        "delivery_id": "DEL-API",
        "origin": [-122.4200, 37.7700],
        "destination": [-122.4000, 37.7900],
        "route_coordinates": SAMPLE_ROUTE_COORDS,
        "total_distance_meters": 2800.0,
    }
    reg_res = client.post("/api/v1/fleet-impact/routes", json=route_payload)
    assert reg_res.status_code == 201

    # 2. List routes
    list_res = client.get("/api/v1/fleet-impact/routes")
    assert list_res.status_code == 200
    assert len(list_res.json()) >= 1

    # 3. Assess impact via API
    assess_payload = {
        "incident_id": str(uuid.uuid4()),
        "geometry": {"type": "Point", "coordinates": [-122.4100, 37.7800]},
        "delay_seconds": 900,
        "vehicles": [
            {
                "vehicle_id": "FF-API-01",
                "latitude": 37.7700,
                "longitude": -122.4200,
                "speed_kmh": 45.0,
            }
        ],
    }
    assess_res = client.post("/api/v1/fleet-impact/assess", json=assess_payload)
    assert assess_res.status_code == 200
    res_data = assess_res.json()
    assert res_data["total_fleet_evaluated"] == 1
    assert res_data["affected_vehicles_count"] == 1
    assert res_data["affected_vehicles"][0]["vehicle_id"] == "FF-API-01"

    # 4. Delete route
    del_res = client.delete("/api/v1/fleet-impact/routes/FF-API-01")
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "cleared"
