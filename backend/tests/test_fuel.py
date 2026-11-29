import uuid
import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app
from app.modules.fuel.models import FuelRecord, FuelTheftAlert, RefuellingEvent
from app.modules.fuel.repository import InMemoryFuelRepository
from app.modules.fuel.router import get_fuel_repository
from app.modules.fuel.service import FuelService

client = TestClient(app)


@pytest.fixture
def isolated_fuel_stack():
    repo = InMemoryFuelRepository()
    service = FuelService(repository=repo, default_tank_capacity=400.0)

    app.dependency_overrides[get_fuel_repository] = lambda: repo

    yield {
        "repo": repo,
        "service": service,
    }

    app.dependency_overrides.pop(get_fuel_repository, None)


@pytest.mark.asyncio
async def test_normal_fuel_processing(isolated_fuel_stack):
    service = isolated_fuel_stack["service"]
    t0 = datetime.now(timezone.utc) - timedelta(minutes=10)

    record = await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t0,
        fuel_level_pct=95.0,
        fuel_consumption_lph=22.0,
        odometer_km=50000.0,
        speed_kmh=65.0,
    )
    assert record.vehicle_id == "FF-104"
    assert record.fuel_level_pct == 95.0
    assert record.fuel_remaining_litres == 380.0
    assert record.is_anomaly is False


@pytest.mark.asyncio
async def test_sudden_drop_theft_detection(isolated_fuel_stack):
    """Ensure sudden drop while stopped triggers FuelTheftAlert."""
    service = isolated_fuel_stack["service"]
    repo = isolated_fuel_stack["repo"]

    t0 = datetime.now(timezone.utc) - timedelta(minutes=5)
    t1 = t0 + timedelta(seconds=120)

    # Initial state: 80% fuel
    await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t0,
        fuel_level_pct=80.0,
        speed_kmh=0.0,
    )

    # 2 minutes later: sudden drop to 68% (-12%) while stopped
    rec2 = await service.process_telemetry(
        vehicle_id="FF-104",
        timestamp=t1,
        fuel_level_pct=68.0,
        speed_kmh=0.0,
    )

    assert rec2.is_anomaly is True
    alerts = await repo.list_active_theft_alerts()
    assert len(alerts) == 1
    assert alerts[0].vehicle_id == "FF-104"
    assert alerts[0].drop_percentage == 12.0
    assert alerts[0].severity == "WARNING"


@pytest.mark.asyncio
async def test_refuelling_event_detection(isolated_fuel_stack):
    """Ensure sharp rise while stopped logs RefuellingEvent."""
    service = isolated_fuel_stack["service"]
    repo = isolated_fuel_stack["repo"]

    t0 = datetime.now(timezone.utc) - timedelta(minutes=15)
    t1 = t0 + timedelta(minutes=5)

    # Initial low fuel state: 18%
    await service.process_telemetry(
        vehicle_id="FF-219",
        timestamp=t0,
        fuel_level_pct=18.0,
        speed_kmh=0.0,
    )

    # 5 minutes later: refuelled to 92% (+74%)
    await service.process_telemetry(
        vehicle_id="FF-219",
        timestamp=t1,
        fuel_level_pct=92.0,
        speed_kmh=0.0,
        latitude=37.77,
        longitude=-122.41,
    )

    refuels = await repo.list_refuelling_events("FF-219")
    assert len(refuels) == 1
    assert refuels[0].vehicle_id == "FF-219"
    assert refuels[0].start_level_pct == 18.0
    assert refuels[0].end_level_pct == 92.0
    assert refuels[0].litres_added == 296.0  # 74% of 400L


def test_fuel_api_current_and_history(isolated_fuel_stack):
    """Verify GET /api/v1/fuel/vehicles/{id}/current and /history."""
    repo = isolated_fuel_stack["repo"]
    t0 = datetime.now(timezone.utc)
    rec = FuelRecord(
        id=uuid.uuid4(),
        vehicle_id="FF-302",
        timestamp=t0,
        fuel_level_pct=15.0,
        fuel_consumption_lph=24.5,
        fuel_remaining_litres=60.0,
        odometer_km=120000.0,
        is_anomaly=False,
    )
    repo.records.append(rec)

    res = client.get("/api/v1/fuel/vehicles/FF-302/current")
    assert res.status_code == 200
    data = res.json()
    assert data["vehicle_id"] == "FF-302"
    assert data["current_fuel_pct"] == 15.0
    assert data["fuel_remaining_litres"] == 60.0
    assert data["status"] == "LOW_FUEL"

    res_hist = client.get("/api/v1/fuel/vehicles/FF-302/history")
    assert res_hist.status_code == 200
    assert len(res_hist.json()) == 1


def test_fuel_api_fleet_summary(isolated_fuel_stack):
    """Verify GET /api/v1/fuel/fleet-summary."""
    res = client.get("/api/v1/fuel/fleet-summary")
    assert res.status_code == 200
    data = res.json()
    assert "total_vehicles_tracked" in data
    assert "fleet_average_consumption_l_per_100km" in data
    assert "active_theft_alerts_count" in data
