import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_optional_db
from app.modules.tyres.repository import (
    InMemoryTyreRepository,
    SQLAlchemyTyreRepository,
    TyreRepositoryInterface,
)
from app.modules.tyres.schemas import (
    TyreAlertRead,
    TyreFleetSummaryResponse,
    TyreRecordRead,
    VehicleTyreStatusResponse,
)
from app.modules.tyres.service import TyreService

logger = logging.getLogger("fleetforge.tyres.router")

router = APIRouter(prefix="/tyres", tags=["Tyre Intelligence"])

_in_memory_repo = InMemoryTyreRepository()


def get_tyre_repository(
    db: Optional[AsyncSession] = Depends(get_optional_db),
) -> TyreRepositoryInterface:
    if db is not None:
        return SQLAlchemyTyreRepository(db)
    return _in_memory_repo


def get_tyre_service(
    repo: TyreRepositoryInterface = Depends(get_tyre_repository),
) -> TyreService:
    return TyreService(repository=repo)


@router.get(
    "/vehicles/{vehicle_id}/current",
    response_model=VehicleTyreStatusResponse,
    summary="Get Current Vehicle Tyre Pressures and Health",
)
async def get_vehicle_current_tyres(
    vehicle_id: str,
    service: TyreService = Depends(get_tyre_service),
) -> VehicleTyreStatusResponse:
    """Returns front/rear axle pressures, differential imbalance, temperature, and wear status."""
    return await service.get_vehicle_tyre_status(vehicle_id)


@router.get(
    "/vehicles/{vehicle_id}/history",
    response_model=List[TyreRecordRead],
    summary="Get Vehicle Tyre Pressure Time-Series",
)
async def get_vehicle_tyre_history(
    vehicle_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    service: TyreService = Depends(get_tyre_service),
) -> List[TyreRecordRead]:
    """Retrieves time-series pressure and thermal readings for a vehicle."""
    records = await service.list_vehicle_records(vehicle_id, limit=limit)
    return [TyreRecordRead.model_validate(r) for r in records]


@router.get(
    "/alerts",
    response_model=List[TyreAlertRead],
    summary="List Active Tyre Deflation and Imbalance Alerts",
)
async def list_active_tyre_alerts(
    limit: int = Query(default=50, ge=1, le=200),
    service: TyreService = Depends(get_tyre_service),
) -> List[TyreAlertRead]:
    """Lists unresolved puncture hazards, rapid deflation, and under-inflation alerts."""
    alerts = await service.list_active_alerts(limit=limit)
    return [TyreAlertRead.model_validate(a) for a in alerts]


@router.get(
    "/fleet-summary",
    response_model=TyreFleetSummaryResponse,
    summary="Get Fleet-Wide Tyre Intelligence Overview",
)
async def get_fleet_tyre_summary(
    service: TyreService = Depends(get_tyre_service),
) -> TyreFleetSummaryResponse:
    """Returns fleet-level tyre compliance KPIs, under-inflated assets, and puncture counts."""
    return await service.get_fleet_summary()
