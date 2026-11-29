from typing import Optional
from fastapi import HTTPException, status
from app.modules.fleet.repository import FleetRepositoryInterface
from app.modules.fleet.schemas import (
    VehicleCreate,
    VehicleResponse,
    PaginatedVehicleResponse,
    FleetOverviewResponse,
    VehicleTelemetrySnapshot,
    VehicleStatus,
)


class FleetService:
    """
    Fleet domain service encapsulating business rules, validation,
    and operational metric calculations.
    """

    def __init__(self, repository: FleetRepositoryInterface):
        self.repository = repository

    async def list_vehicles(
        self,
        limit: int = 50,
        offset: int = 0,
        status_filter: Optional[VehicleStatus] = None,
    ) -> PaginatedVehicleResponse:
        """Retrieve paginated list of vehicles."""
        items, total = await self.repository.list_vehicles(
            limit=limit,
            offset=offset,
            status=status_filter,
        )
        return PaginatedVehicleResponse(
            items=[VehicleResponse.model_validate(item) for item in items],
            total=total,
            limit=limit,
            offset=offset,
        )

    _cached_overview: Optional[tuple] = None
    _CACHE_TTL: float = 2.0

    async def get_fleet_overview(self) -> FleetOverviewResponse:
        """Compute real-time operational status summary with short TTL cache."""
        import time
        now = time.time()
        if FleetService._cached_overview and (now - FleetService._cached_overview[0]) < FleetService._CACHE_TTL:
            return FleetService._cached_overview[1]
        counts = await self.repository.get_overview_counts()
        resp = FleetOverviewResponse(
            total_vehicles=counts.get("total_vehicles", 0),
            moving_vehicles=counts.get("moving_vehicles", 0),
            stopped_vehicles=counts.get("stopped_vehicles", 0),
            warning_vehicles=counts.get("warning_vehicles", 0),
            critical_vehicles=counts.get("critical_vehicles", 0),
        )
        FleetService._cached_overview = (now, resp)
        return resp

    async def get_vehicle_by_id(self, vehicle_id: str) -> VehicleResponse:
        """Retrieve detailed profile of a single vehicle."""
        vehicle = await self.repository.get_by_vehicle_id(vehicle_id)
        if not vehicle:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Vehicle with identifier '{vehicle_id}' not found.",
            )
        return VehicleResponse.model_validate(vehicle)

    async def get_vehicle_telemetry(self, vehicle_id: str) -> VehicleTelemetrySnapshot:
        """Fetch the latest spatial and operational telemetry snapshot."""
        vehicle = await self.repository.get_by_vehicle_id(vehicle_id)
        if not vehicle:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Vehicle with identifier '{vehicle_id}' not found.",
            )
        return VehicleTelemetrySnapshot(
            vehicle_id=vehicle.vehicle_id,
            timestamp=vehicle.updated_at,
            current_speed=vehicle.current_speed,
            latitude=vehicle.latitude,
            longitude=vehicle.longitude,
            heading=vehicle.heading,
            status=vehicle.status,
        )

    async def register_vehicle(self, data: VehicleCreate) -> VehicleResponse:
        """Validate uniqueness and register a new vehicle asset."""
        # Uniqueness check: vehicle_id
        existing_vehicle = await self.repository.get_by_vehicle_id(data.vehicle_id)
        if existing_vehicle:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Vehicle with code '{data.vehicle_id}' is already registered.",
            )

        # Uniqueness check: registration_number
        existing_reg = await self.repository.get_by_registration(data.registration_number)
        if existing_reg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Vehicle with registration number '{data.registration_number}' is already registered.",
            )

        new_vehicle = await self.repository.create(data)
        return VehicleResponse.model_validate(new_vehicle)
