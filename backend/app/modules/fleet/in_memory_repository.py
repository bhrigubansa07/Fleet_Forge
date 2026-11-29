"""In-memory Fleet Repository seeded with authoritative fleet vehicle data for development."""
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from app.modules.fleet.models import Vehicle
from app.modules.fleet.repository import FleetRepositoryInterface
from app.modules.fleet.schemas import VehicleCreate, VehicleStatus


class InMemoryFleetRepository(FleetRepositoryInterface):
    """In-memory fleet repository used when external PostgreSQL is unconfigured."""

    def __init__(self):
        self.vehicles: Dict[str, Vehicle] = {}
        self._seed_default_fleet()

    def _seed_default_fleet(self):
        now = datetime.now(timezone.utc)
        defaults = [
            {
                "vehicle_id": "V-204",
                "vehicle_type": "Class 8 Semi-Truck",
                "registration_number": "CA-204-FF",
                "make": "Mercedes-Benz",
                "model": "Actros 2653",
                "status": VehicleStatus.WARNING,
                "current_speed": 38.0,
                "latitude": 38.0750,
                "longitude": -122.2280,
                "heading": 45.0,
                "assigned_driver": "Marcus Johnson",
                "assigned_delivery": "SF-48291",
            },
            {
                "vehicle_id": "V-118",
                "vehicle_type": "Medium Duty Box Truck",
                "registration_number": "CA-118-FF",
                "make": "Freightliner",
                "model": "M2 106",
                "status": VehicleStatus.CRITICAL,
                "current_speed": 0.0,
                "latitude": 37.7397,
                "longitude": -121.4252,
                "heading": 90.0,
                "assigned_driver": "Emily Rodriguez",
                "assigned_delivery": "SF-49281",
            },
            {
                "vehicle_id": "V-212",
                "vehicle_type": "Autonomous Intercity Semi",
                "registration_number": "CA-212-FF",
                "make": "Volvo",
                "model": "VNL 860",
                "status": VehicleStatus.MOVING,
                "current_speed": 61.0,
                "latitude": 37.9577,
                "longitude": -121.2908,
                "heading": 220.0,
                "assigned_driver": "Luis Hernandez",
                "assigned_delivery": None,  # Available / unassigned
            },
            {
                "vehicle_id": "V-162",
                "vehicle_type": "Last-Mile EV Carrier",
                "registration_number": "CA-162-FF",
                "make": "Ford",
                "model": "E-Transit",
                "status": VehicleStatus.MOVING,
                "current_speed": 54.0,
                "latitude": 37.6688,
                "longitude": -122.0808,
                "heading": 140.0,
                "assigned_driver": "Daniel Carter",
                "assigned_delivery": "SF-49120",
            },
            {
                "vehicle_id": "V-231",
                "vehicle_type": "Heavy Distribution Semi",
                "registration_number": "CA-231-FF",
                "make": "Kenworth",
                "model": "T680",
                "status": VehicleStatus.MOVING,
                "current_speed": 22.0,
                "latitude": 38.5805,
                "longitude": -121.5302,
                "heading": 60.0,
                "assigned_driver": "Andre Williams",
                "assigned_delivery": "SF-48977",
            },
            {
                "vehicle_id": "V-077",
                "vehicle_type": "Regional Hauler",
                "registration_number": "CA-077-FF",
                "make": "Peterbilt",
                "model": "579",
                "status": VehicleStatus.WARNING,
                "current_speed": 48.0,
                "latitude": 38.5449,
                "longitude": -121.7405,
                "heading": 70.0,
                "assigned_driver": "Kevin O'Brien",
                "assigned_delivery": "SF-49033",
            },
        ]

        for d in defaults:
            v = Vehicle(
                id=uuid.uuid4(),
                vehicle_id=d["vehicle_id"],
                vehicle_type=d["vehicle_type"],
                registration_number=d["registration_number"],
                make=d["make"],
                model=d["model"],
                status=d["status"],
                current_speed=d["current_speed"],
                latitude=d["latitude"],
                longitude=d["longitude"],
                heading=d["heading"],
                assigned_driver=d["assigned_driver"],
                assigned_delivery=d["assigned_delivery"],
                created_at=now,
                updated_at=now,
            )
            self.vehicles[v.vehicle_id] = v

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
