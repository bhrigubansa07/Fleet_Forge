"""
Module 1: Fleet Management (app.modules.fleet)
Authoritative registry of assets, vehicle types, sensor profiles, and driver allocations.
"""
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import (
    VehicleStatus,
    VehicleBase,
    VehicleCreate,
    VehicleUpdate,
    VehicleResponse,
    PaginatedVehicleResponse,
    FleetOverviewResponse,
    VehicleTelemetrySnapshot,
)
from app.modules.fleet.repository import (
    FleetRepositoryInterface,
    SQLAlchemyFleetRepository,
)
from app.modules.fleet.service import FleetService
from app.modules.fleet.router import router

__all__ = [
    "Vehicle",
    "VehicleStatus",
    "VehicleBase",
    "VehicleCreate",
    "VehicleUpdate",
    "VehicleResponse",
    "PaginatedVehicleResponse",
    "FleetOverviewResponse",
    "VehicleTelemetrySnapshot",
    "FleetRepositoryInterface",
    "SQLAlchemyFleetRepository",
    "FleetService",
    "router",
]
