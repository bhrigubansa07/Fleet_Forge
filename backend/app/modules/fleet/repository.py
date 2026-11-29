import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import List, Optional, Tuple, Dict
from fastapi import HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus, VehicleCreate


class FleetRepositoryInterface(ABC):
    """Abstract interface defining the fleet data access contract."""

    @abstractmethod
    async def list_vehicles(
        self,
        limit: int = 50,
        offset: int = 0,
        status: Optional[VehicleStatus] = None,
    ) -> Tuple[List[Vehicle], int]:
        """Fetch a paginated list of vehicles and total matching count."""
        pass

    @abstractmethod
    async def get_by_vehicle_id(self, vehicle_id: str) -> Optional[Vehicle]:
        """Fetch a single vehicle by its natural identifier (e.g. FF-104)."""
        pass

    @abstractmethod
    async def get_by_registration(self, registration_number: str) -> Optional[Vehicle]:
        """Fetch a single vehicle by its registration plate number."""
        pass

    @abstractmethod
    async def create(self, vehicle_data: VehicleCreate) -> Vehicle:
        """Persist a new vehicle in the authoritative database."""
        pass

    @abstractmethod
    async def get_overview_counts(self) -> Dict[str, int]:
        """Aggregate operational status counts across the fleet."""
        pass


class SQLAlchemyFleetRepository(FleetRepositoryInterface):
    """SQLAlchemy 2.0 implementation of FleetRepositoryInterface."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_vehicles(
        self,
        limit: int = 50,
        offset: int = 0,
        status: Optional[VehicleStatus] = None,
    ) -> Tuple[List[Vehicle], int]:
        query = select(Vehicle)
        count_query = select(func.count(Vehicle.id))

        if status:
            query = query.where(Vehicle.status == status)
            count_query = count_query.where(Vehicle.status == status)

        query = query.order_by(Vehicle.created_at.desc()).limit(limit).offset(offset)

        total_result = await self.session.execute(count_query)
        total = total_result.scalar_one()

        items_result = await self.session.execute(query)
        items = list(items_result.scalars().all())

        return items, total

    async def get_by_vehicle_id(self, vehicle_id: str) -> Optional[Vehicle]:
        query = select(Vehicle).where(Vehicle.vehicle_id == vehicle_id)
        result = await self.session.execute(query)
        return result.scalar_one_or_none()

    async def get_by_registration(self, registration_number: str) -> Optional[Vehicle]:
        query = select(Vehicle).where(Vehicle.registration_number == registration_number)
        result = await self.session.execute(query)
        return result.scalar_one_or_none()

    async def create(self, vehicle_data: VehicleCreate) -> Vehicle:
        vehicle = Vehicle(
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
        )
        self.session.add(vehicle)
        try:
            await self.session.flush()
            await self.session.refresh(vehicle)
            return vehicle
        except IntegrityError as exc:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Vehicle with this identifier or registration number already exists in database.",
            ) from exc

    async def get_overview_counts(self) -> Dict[str, int]:
        stmt = select(
            func.count(Vehicle.id).label("total"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.MOVING).label("moving"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.STOPPED).label("stopped"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.IDLE).label("idle"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.WARNING).label("warning"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.CRITICAL).label("critical"),
            func.count(Vehicle.id).filter(Vehicle.status == VehicleStatus.MAINTENANCE).label("maintenance"),
        )
        row = (await self.session.execute(stmt)).one()
        return {
            "total_vehicles": int(row.total or 0),
            "moving_vehicles": int(row.moving or 0),
            "stopped_vehicles": int(row.stopped or 0),
            "idle_vehicles": int(row.idle or 0),
            "warning_vehicles": int(row.warning or 0),
            "critical_vehicles": int(row.critical or 0),
            "maintenance_vehicles": int(row.maintenance or 0),
        }


class InMemoryFleetRepository(FleetRepositoryInterface):
    """
    In-memory mock repository used for testing and decoupled development
    independently of external databases.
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
        for v in self.vehicles.values():
            if (
                v.vehicle_id == vehicle_data.vehicle_id
                or v.registration_number == vehicle_data.registration_number
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Vehicle with this identifier or registration number already exists in database.",
                )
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

    async def create_vehicle(self, vehicle: Vehicle) -> Vehicle:
        """Directly persists an instantiated Vehicle entity for test seeding."""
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
