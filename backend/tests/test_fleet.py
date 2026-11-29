import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.modules.fleet.models import Vehicle
from app.modules.fleet.repository import FleetRepositoryInterface
from app.modules.fleet.router import get_fleet_repository
from app.modules.fleet.schemas import VehicleCreate, VehicleStatus

client = TestClient(app)


# ==============================================================================
# 1. Unconfigured Database Tests (Service Unavailable 503)
# ==============================================================================


def test_list_vehicles_unconfigured_db():
    """When DATABASE_URL is not configured, GET /fleet returns 503 Service Unavailable."""
    response = client.get("/api/v1/fleet")
    assert response.status_code == 503
    data = response.json()
    assert "detail" in data
    assert "Database service is unconfigured" in data["detail"]


def test_fleet_overview_unconfigured_db():
    """When DATABASE_URL is not configured, GET /fleet/overview returns 503."""
    response = client.get("/api/v1/fleet/overview")
    assert response.status_code == 503
    data = response.json()
    assert "detail" in data


def test_get_vehicle_detail_unconfigured_db():
    """When DATABASE_URL is not configured, GET /fleet/{id} returns 503."""
    response = client.get("/api/v1/fleet/FF-104")
    assert response.status_code == 503
    data = response.json()
    assert "detail" in data


def test_get_vehicle_telemetry_unconfigured_db():
    """When DATABASE_URL is not configured, GET /fleet/{id}/telemetry returns 503."""
    response = client.get("/api/v1/fleet/FF-104/telemetry")
    assert response.status_code == 503
    data = response.json()
    assert "detail" in data


def test_register_vehicle_unconfigured_db():
    """When DATABASE_URL is not configured, valid POST /fleet returns 503."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
        "status": "MOVING",
        "current_speed": 45.0,
        "latitude": 37.7749,
        "longitude": -122.4194,
        "heading": 180.0,
    }
    response = client.post("/api/v1/fleet", json=payload)
    assert response.status_code == 503
    data = response.json()
    assert "detail" in data


# ==============================================================================
# Mock Repository Fixture for Unit Testing
# ==============================================================================


class InMemoryTestFleetRepository(FleetRepositoryInterface):
    """
    In-memory mock repository used exclusively for unit testing
    fleet domain logic and HTTP responses independently of external databases.
    """

    def __init__(self):
        self.vehicles: Dict[str, Vehicle] = {}

    async def list_vehicles(
        self,
        limit: int = 50,
        offset: int = 0,
        status: Optional[VehicleStatus] = None,
    ) -> Tuple[List[Vehicle], int]:
        items = list(self.vehicles.values())
        if status:
            items = [v for v in items if v.status == status]
        total = len(items)
        return items[offset : offset + limit], total

    async def get_by_vehicle_id(self, vehicle_id: str) -> Optional[Vehicle]:
        return self.vehicles.get(vehicle_id)

    async def get_by_registration(self, registration_number: str) -> Optional[Vehicle]:
        for v in self.vehicles.values():
            if v.registration_number == registration_number:
                return v
        return None

    async def create(self, vehicle_data: VehicleCreate) -> Vehicle:
        now = datetime.now(timezone.utc)
        vehicle = Vehicle(
            id=uuid.uuid4(),
            vehicle_id=vehicle_data.vehicle_id,
            vehicle_type=vehicle_data.vehicle_type,
            registration_number=vehicle_data.registration_number,
            make=vehicle_data.make,
            model=vehicle_data.model,
            status=vehicle_data.status,
            current_speed=vehicle_data.current_speed,
            latitude=vehicle_data.latitude,
            longitude=vehicle_data.longitude,
            heading=vehicle_data.heading,
            assigned_driver=vehicle_data.assigned_driver,
            assigned_delivery=vehicle_data.assigned_delivery,
            created_at=now,
            updated_at=now,
        )
        self.vehicles[vehicle.vehicle_id] = vehicle
        return vehicle

    async def get_overview_counts(self) -> Dict[str, int]:
        total = len(self.vehicles)
        moving = sum(1 for v in self.vehicles.values() if v.status == VehicleStatus.MOVING)
        stopped = sum(1 for v in self.vehicles.values() if v.status == VehicleStatus.STOPPED)
        warning = sum(1 for v in self.vehicles.values() if v.status == VehicleStatus.WARNING)
        critical = sum(1 for v in self.vehicles.values() if v.status == VehicleStatus.CRITICAL)
        return {
            "total_vehicles": total,
            "moving_vehicles": moving,
            "stopped_vehicles": stopped,
            "warning_vehicles": warning,
            "critical_vehicles": critical,
        }


@pytest.fixture
def mock_fleet_repo():
    """Provides a fresh in-memory repository for isolated business logic tests."""
    repo = InMemoryTestFleetRepository()
    app.dependency_overrides[get_fleet_repository] = lambda: repo
    yield repo
    app.dependency_overrides.pop(get_fleet_repository, None)


# ==============================================================================
# 2. Pydantic Request Validation Tests (422 Unprocessable Entity)
# ==============================================================================


def test_register_vehicle_missing_required_fields(mock_fleet_repo):
    """POST /fleet with missing required fields fails validation before hitting DB."""
    response = client.post("/api/v1/fleet", json={})
    assert response.status_code == 422
    errors = response.json().get("detail", [])
    fields_with_errors = {err.get("loc")[-1] for err in errors}
    assert "vehicle_id" in fields_with_errors
    assert "vehicle_type" in fields_with_errors
    assert "registration_number" in fields_with_errors
    assert "make" in fields_with_errors
    assert "model" in fields_with_errors


def test_register_vehicle_invalid_status_enum(mock_fleet_repo):
    """POST /fleet with unrecognized status string fails validation."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
        "status": "FLYING_IN_SPACE",
    }
    response = client.post("/api/v1/fleet", json=payload)
    assert response.status_code == 422


def test_register_vehicle_negative_speed(mock_fleet_repo):
    """POST /fleet with negative speed violates constraint ge=0.0."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
        "current_speed": -15.5,
    }
    response = client.post("/api/v1/fleet", json=payload)
    assert response.status_code == 422


def test_register_vehicle_invalid_coordinates(mock_fleet_repo):
    """POST /fleet with out-of-range coordinates fails validation."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
        "latitude": 95.0,  # invalid latitude > 90.0
    }
    response = client.post("/api/v1/fleet", json=payload)
    assert response.status_code == 422


def test_list_vehicles_invalid_query_params(mock_fleet_repo):
    """GET /fleet with invalid limit or offset fails validation."""
    response = client.get("/api/v1/fleet?limit=-1")
    assert response.status_code == 422

    response = client.get("/api/v1/fleet?offset=-5")
    assert response.status_code == 422

    response = client.get("/api/v1/fleet?status=UNKNOWN_STATE")
    assert response.status_code == 422


# ==============================================================================
# 3. Business Logic & Repository Interface Tests (Using Dependency Override)
# ==============================================================================


def test_register_vehicle_success(mock_fleet_repo):
    """POST /fleet registers a vehicle with valid data and returns 201 Created."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
        "status": "MOVING",
        "current_speed": 62.4,
        "latitude": 37.7749,
        "longitude": -122.4194,
        "heading": 182.5,
        "assigned_driver": "DRV-509",
        "assigned_delivery": "DEL-9842",
    }
    response = client.post("/api/v1/fleet", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["vehicle_id"] == "FF-104"
    assert data["status"] == "MOVING"
    assert data["current_speed"] == 62.4
    assert "id" in data
    assert "created_at" in data
    assert "updated_at" in data


def test_register_vehicle_duplicate_conflict(mock_fleet_repo):
    """POST /fleet returns 409 Conflict if vehicle_id or registration already exists."""
    payload = {
        "vehicle_id": "FF-104",
        "vehicle_type": "Delivery Van",
        "registration_number": "CA-104-FF",
        "make": "Ford",
        "model": "E-Transit",
    }
    res1 = client.post("/api/v1/fleet", json=payload)
    assert res1.status_code == 201

    # Attempt to register with identical vehicle_id
    res2 = client.post("/api/v1/fleet", json=payload)
    assert res2.status_code == 409
    assert "already registered" in res2.json()["detail"]

    # Attempt to register different vehicle_id but identical registration_number
    payload_diff_id = {**payload, "vehicle_id": "FF-105"}
    res3 = client.post("/api/v1/fleet", json=payload_diff_id)
    assert res3.status_code == 409
    assert "registration number" in res3.json()["detail"]


def test_get_vehicle_detail_and_missing_404(mock_fleet_repo):
    """GET /fleet/{vehicle_id} returns 200 for existing vehicle and 404 for missing."""
    # 404 check
    res_404 = client.get("/api/v1/fleet/NON_EXISTENT")
    assert res_404.status_code == 404
    assert "not found" in res_404.json()["detail"]

    # Register vehicle
    payload = {
        "vehicle_id": "FF-219",
        "vehicle_type": "Semi-Truck",
        "registration_number": "CA-219-FF",
        "make": "Freightliner",
        "model": "eCascadia",
        "status": "STOPPED",
    }
    client.post("/api/v1/fleet", json=payload)

    # 200 check
    res_200 = client.get("/api/v1/fleet/FF-219")
    assert res_200.status_code == 200
    data = res_200.json()
    assert data["vehicle_id"] == "FF-219"
    assert data["make"] == "Freightliner"
    assert data["status"] == "STOPPED"


def test_get_vehicle_telemetry_snapshot(mock_fleet_repo):
    """GET /fleet/{vehicle_id}/telemetry returns spatial and kinematic snapshot."""
    payload = {
        "vehicle_id": "FF-302",
        "vehicle_type": "Box Truck",
        "registration_number": "CA-302-FF",
        "make": "Volvo",
        "model": "VNR Electric",
        "status": "MOVING",
        "current_speed": 55.0,
        "latitude": 37.7833,
        "longitude": -122.4167,
        "heading": 90.0,
    }
    client.post("/api/v1/fleet", json=payload)

    response = client.get("/api/v1/fleet/FF-302/telemetry")
    assert response.status_code == 200
    data = response.json()
    assert data["vehicle_id"] == "FF-302"
    assert data["current_speed"] == 55.0
    assert data["latitude"] == 37.7833
    assert data["longitude"] == -122.4167
    assert data["heading"] == 90.0
    assert data["status"] == "MOVING"
    assert "timestamp" in data


def test_list_and_filter_vehicles(mock_fleet_repo):
    """GET /fleet returns paginated items and supports status filtering."""
    v1 = {
        "vehicle_id": "FF-101",
        "vehicle_type": "Van",
        "registration_number": "CA-101-FF",
        "make": "Ford",
        "model": "Transit",
        "status": "MOVING",
    }
    v2 = {
        "vehicle_id": "FF-102",
        "vehicle_type": "Van",
        "registration_number": "CA-102-FF",
        "make": "Ford",
        "model": "Transit",
        "status": "STOPPED",
    }
    v3 = {
        "vehicle_id": "FF-103",
        "vehicle_type": "Van",
        "registration_number": "CA-103-FF",
        "make": "Ford",
        "model": "Transit",
        "status": "MOVING",
    }
    client.post("/api/v1/fleet", json=v1)
    client.post("/api/v1/fleet", json=v2)
    client.post("/api/v1/fleet", json=v3)

    # All vehicles
    res_all = client.get("/api/v1/fleet?limit=10&offset=0")
    assert res_all.status_code == 200
    data_all = res_all.json()
    assert data_all["total"] == 3
    assert len(data_all["items"]) == 3

    # Filtered by MOVING status
    res_moving = client.get("/api/v1/fleet?status=MOVING")
    assert res_moving.status_code == 200
    data_moving = res_moving.json()
    assert data_moving["total"] == 2
    assert all(item["status"] == "MOVING" for item in data_moving["items"])


def test_fleet_overview_metrics(mock_fleet_repo):
    """GET /fleet/overview computes accurate status distribution counts."""
    vehicles = [
        {"vehicle_id": "V-1", "vehicle_type": "Van", "registration_number": "R-1", "make": "M", "model": "MD", "status": "MOVING"},
        {"vehicle_id": "V-2", "vehicle_type": "Van", "registration_number": "R-2", "make": "M", "model": "MD", "status": "MOVING"},
        {"vehicle_id": "V-3", "vehicle_type": "Van", "registration_number": "R-3", "make": "M", "model": "MD", "status": "STOPPED"},
        {"vehicle_id": "V-4", "vehicle_type": "Van", "registration_number": "R-4", "make": "M", "model": "MD", "status": "WARNING"},
        {"vehicle_id": "V-5", "vehicle_type": "Van", "registration_number": "R-5", "make": "M", "model": "MD", "status": "CRITICAL"},
        {"vehicle_id": "V-6", "vehicle_type": "Van", "registration_number": "R-6", "make": "M", "model": "MD", "status": "IDLE"},
    ]
    for v in vehicles:
        client.post("/api/v1/fleet", json=v)

    response = client.get("/api/v1/fleet/overview")
    assert response.status_code == 200
    overview = response.json()
    assert overview["total_vehicles"] == 6
    assert overview["moving_vehicles"] == 2
    assert overview["stopped_vehicles"] == 1
    assert overview["warning_vehicles"] == 1
    assert overview["critical_vehicles"] == 1
