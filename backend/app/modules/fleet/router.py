from typing import Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.fleet.repository import FleetRepositoryInterface, SQLAlchemyFleetRepository
from app.modules.fleet.service import FleetService

async def get_fleet_repository(
    session: AsyncSession = Depends(get_db),
) -> FleetRepositoryInterface:
    """Dependency provider yielding the fleet repository."""
    return SQLAlchemyFleetRepository(session)
from app.modules.fleet.schemas import (
    VehicleCreate,
    VehicleResponse,
    PaginatedVehicleResponse,
    FleetOverviewResponse,
    VehicleTelemetrySnapshot,
    VehicleStatus,
)

router = APIRouter(prefix="/fleet", tags=["Fleet Management"])





def get_fleet_service(
    repo: FleetRepositoryInterface = Depends(get_fleet_repository),
) -> FleetService:
    """Dependency provider yielding the fleet domain service."""
    return FleetService(repo)


@router.get(
    "",
    response_model=PaginatedVehicleResponse,
    summary="List all vehicles",
    description="Retrieve a paginated list of registered vehicles with optional status filtering.",
)
@router.get(
    "/vehicles",
    response_model=PaginatedVehicleResponse,
    summary="List all vehicles",
    description="Retrieve a paginated list of registered vehicles with optional status filtering.",
)
async def list_vehicles(
    limit: int = Query(50, ge=1, le=200, description="Maximum number of records to return"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    status: Optional[VehicleStatus] = Query(None, description="Filter by operational status"),
    service: FleetService = Depends(get_fleet_service),
) -> PaginatedVehicleResponse:
    """Return paginated list of fleet vehicles."""
    return await service.list_vehicles(limit=limit, offset=offset, status_filter=status)


@router.get(
    "/overview",
    response_model=FleetOverviewResponse,
    summary="Get fleet overview summary",
    description="High-level dashboard summary of vehicle states and operational counts.",
)
async def get_fleet_overview(
    service: FleetService = Depends(get_fleet_service),
) -> FleetOverviewResponse:
    """Return aggregate count metrics across the fleet."""
    return await service.get_fleet_overview()


@router.get(
    "/{vehicle_id}",
    response_model=VehicleResponse,
    summary="Get vehicle detail",
    description="Retrieve detailed specifications, assigned personnel, and coordinates for a vehicle.",
)
async def get_vehicle(
    vehicle_id: str,
    service: FleetService = Depends(get_fleet_service),
) -> VehicleResponse:
    """Return detailed vehicle profile by its vehicle_id."""
    return await service.get_vehicle_by_id(vehicle_id)


@router.get(
    "/{vehicle_id}/telemetry",
    response_model=VehicleTelemetrySnapshot,
    summary="Get vehicle current telemetry snapshot",
    description="Fetch the latest operational and spatial telemetry snapshot cached on the vehicle registry. "
    "Note: This reflects current asset state and does not store or return historical time-series events. "
    "Historical telemetry time-series logging is managed by the Telemetry Management module.",
)
async def get_vehicle_telemetry(
    vehicle_id: str,
    service: FleetService = Depends(get_fleet_service),
) -> VehicleTelemetrySnapshot:
    """Return current telemetry snapshot for a vehicle."""
    return await service.get_vehicle_telemetry(vehicle_id)


@router.post(
    "",
    response_model=VehicleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new vehicle",
    description="Register a new vehicle asset with validated specifications.",
)
async def register_vehicle(
    data: VehicleCreate,
    service: FleetService = Depends(get_fleet_service),
) -> VehicleResponse:
    """Register and persist a new vehicle record."""
    return await service.register_vehicle(data)
