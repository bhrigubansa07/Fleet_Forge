import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.tyres.models import TyreAlert, TyreRecord, TyreWearEstimate
from app.modules.tyres.repository import InMemoryTyreRepository
from app.modules.tyres.router import get_tyre_repository
from app.modules.tyres.service import TyreService

client = TestClient(app)


@pytest.fixture
def isolated_tyre_stack():
    repo = InMemoryTyreRepository()
    service = TyreService(repository=repo, target_psi=35.0)

    app.dependency_overrides[get_tyre_repository] = lambda: repo

    yield {
        "repo": repo,
        "service": service,
    }

    app.dependency_overrides.pop(get_tyre_repository, None)


@pytest.mark.asyncio
async def test_normal_tyre_processing(isolated_tyre_stack):
    service = isolated_tyre_stack["service"]
    t0 = datetime.now(timezone.utc) - timedelta(minutes=5)

    record = await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t0,
        pressure_front_psi=35.2,
        pressure_rear_psi=35.0,
        temperature_c=28.0,
        odometer_km=40000.0,
        speed_kmh=60.0,
    )
    assert record.vehicle_id == "FF-104"
    assert record.pressure_front_psi == 35.2
    assert record.pressure_rear_psi == 35.0
    assert record.is_anomaly is False


@pytest.mark.asyncio
async def test_rapid_puncture_detection(isolated_tyre_stack):
    """Ensure sudden drop >= 3 PSI within 60s triggers RAPID_DEFLATION alert."""
    service = isolated_tyre_stack["service"]
    repo = isolated_tyre_stack["repo"]

    t0 = datetime.now(timezone.utc) - timedelta(seconds=90)
    t1 = t0 + timedelta(seconds=45)

    # Initial state
    await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t0,
        pressure_front_psi=35.0,
        pressure_rear_psi=35.0,
        speed_kmh=55.0,
    )

    # 45 seconds later: front tyre drops to 31.0 (-4.0 PSI)
    rec2 = await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t1,
        pressure_front_psi=31.0,
        pressure_rear_psi=34.8,
        speed_kmh=50.0,
    )

    assert rec2.is_anomaly is True
    alerts = await repo.list_active_tyre_alerts()
    assert len(alerts) == 1
    assert alerts[0].vehicle_id == "FF-104"
    assert alerts[0].alert_type == "RAPID_DEFLATION"
    assert alerts[0].axle == "FRONT"
    assert alerts[0].severity == "CRITICAL"


@pytest.mark.asyncio
async def test_axle_imbalance_detection(isolated_tyre_stack):
    """Ensure imbalance >= 6.0 PSI at speed triggers PRESSURE_IMBALANCE alert."""
    service = isolated_tyre_stack["service"]
    repo = isolated_tyre_stack["repo"]

    t0 = datetime.now(timezone.utc)
    rec = await service.process_telemetry(
        vehicle_id="FF-219",
        timestamp=t0,
        pressure_front_psi=36.0,
        pressure_rear_psi=29.0,  # Delta = 7.0 PSI
        speed_kmh=65.0,
    )
    assert rec.is_anomaly is True
    alerts = await repo.list_active_tyre_alerts()
    assert any(a.alert_type == "PRESSURE_IMBALANCE" for a in alerts)


@pytest.mark.asyncio
async def test_tread_wear_estimation(isolated_tyre_stack):
    """Ensure odometer updates predictive tread depth and wear percentage."""
    service = isolated_tyre_stack["service"]
    repo = isolated_tyre_stack["repo"]

    t0 = datetime.now(timezone.utc)
    # At 40,000 km (half of 80,000km lifespan), wear is ~50%
    await service.process_telemetry(
        vehicle_id="FF-302",
        timestamp=t0,
        pressure_front_psi=35.0,
        pressure_rear_psi=35.0,
        odometer_km=40000.0,
    )
    wear = await repo.get_wear_estimate("FF-302")
    assert wear is not None
    assert wear.wear_percentage == 50.0
    assert wear.estimated_tread_depth_mm == 4.8  # 8.0 - (0.5 * 6.4) = 4.8mm


def test_tyres_api_current_and_history(isolated_tyre_stack):
    """Verify GET /api/v1/tyres/vehicles/{id}/current and /history."""
    repo = isolated_tyre_stack["repo"]
    t0 = datetime.now(timezone.utc)
    rec = TyreRecord(
        id=uuid.uuid4(),
        vehicle_id="FF-104",
        timestamp=t0,
        pressure_front_psi=34.5,
        pressure_rear_psi=35.0,
        temperature_c=31.2,
        odometer_km=25000.0,
        is_anomaly=False,
    )
    repo.records.append(rec)

    res = client.get("/api/v1/tyres/vehicles/FF-104/current")
    assert res.status_code == 200
    data = res.json()
    assert data["vehicle_id"] == "FF-104"
    assert data["pressure_front_psi"] == 34.5
    assert data["pressure_rear_psi"] == 35.0
    assert data["status"] == "OPTIMAL"

    res_hist = client.get("/api/v1/tyres/vehicles/FF-104/history")
    assert res_hist.status_code == 200
    assert len(res_hist.json()) == 1


def test_tyres_api_fleet_summary(isolated_tyre_stack):
    """Verify GET /api/v1/tyres/fleet-summary."""
    res = client.get("/api/v1/tyres/fleet-summary")
    assert res.status_code == 200
    data = res.json()
    assert "total_vehicles_tracked" in data
    assert "compliant_tyres_percentage" in data
    assert "under_inflated_vehicles_count" in data
    assert "active_puncture_alerts_count" in data
