import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_optional_db
from app.modules.fuel.repository import (
    FuelRepositoryInterface,
    InMemoryFuelRepository,
    SQLAlchemyFuelRepository,
)
from app.modules.fuel.schemas import (
    FuelFleetSummaryResponse,
    FuelRecordRead,
    FuelTheftAlertRead,
    RefuellingEventRead,
    VehicleFuelStatusResponse,
)
from app.modules.fuel.service import FuelService

logger = logging.getLogger("fleetforge.fuel.router")

router = APIRouter(prefix="/fuel", tags=["Fuel Intelligence"])

_in_memory_repo = InMemoryFuelRepository()


def get_fuel_repository(
    db: Optional[AsyncSession] = Depends(get_optional_db),
) -> FuelRepositoryInterface:
    if db is not None:
        return SQLAlchemyFuelRepository(db)
    return _in_memory_repo


def get_fuel_service(
    repo: FuelRepositoryInterface = Depends(get_fuel_repository),
) -> FuelService:
    return FuelService(repository=repo)


@router.get(
    "/vehicles/{vehicle_id}/current",
    response_model=VehicleFuelStatusResponse,
    summary="Get Current Vehicle Fuel State and Range",
)
async def get_vehicle_current_fuel(
    vehicle_id: str,
    service: FuelService = Depends(get_fuel_service),
) -> VehicleFuelStatusResponse:
    """Returns real-time tank level %, remaining litres, estimated range, and status."""
    return await service.get_vehicle_fuel_status(vehicle_id)


@router.get(
    "/vehicles/{vehicle_id}/history",
    response_model=List[FuelRecordRead],
    summary="Get Vehicle Fuel Consumption History",
)
async def get_vehicle_fuel_history(
    vehicle_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    service: FuelService = Depends(get_fuel_service),
) -> List[FuelRecordRead]:
    """Retrieves time-series fuel level and burn rate records for a vehicle."""
    records = await service.list_vehicle_records(vehicle_id, limit=limit)
    return [FuelRecordRead.model_validate(r) for r in records]


@router.get(
    "/vehicles/{vehicle_id}/refuelling-events",
    response_model=List[RefuellingEventRead],
    summary="List Refuelling Events for a Vehicle",
)
async def get_vehicle_refuelling_events(
    vehicle_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    service: FuelService = Depends(get_fuel_service),
) -> List[RefuellingEventRead]:
    """Lists logged automated refuelling events with estimated litres added."""
    events = await service.list_refuelling_events(vehicle_id=vehicle_id, limit=limit)
    return [RefuellingEventRead.model_validate(e) for e in events]


@router.get(
    "/alerts",
    response_model=List[FuelTheftAlertRead],
    summary="List Active Fuel Anomalies and Theft Alerts",
)
async def list_active_fuel_alerts(
    service: FuelService = Depends(get_fuel_service),
) -> List[FuelTheftAlertRead]:
    """Lists unresolved fuel siphoning and rapid drop warnings."""
    alerts = await service.list_active_alerts()
    return [FuelTheftAlertRead.model_validate(a) for a in alerts]


@router.get(
    "/fleet-summary",
    response_model=FuelFleetSummaryResponse,
    summary="Get Fleet-Wide Fuel Intelligence Overview",
)
async def get_fleet_fuel_summary(
    service: FuelService = Depends(get_fuel_service),
) -> FuelFleetSummaryResponse:
    """Returns fleet-level fuel KPIs including average efficiency and active alerts."""
    return await service.get_fleet_summary()
