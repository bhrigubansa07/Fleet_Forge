import asyncio
import logging
from abc import ABC, abstractmethod
from typing import Dict, List, Optional
from app.modules.fleet_impact.schemas import VehicleRoutePlan

logger = logging.getLogger("fleetforge.fleet_impact.route_registry")


class VehicleRouteRegistryInterface(ABC):
    """Abstract interface for managing active vehicle planned route polylines."""

    @abstractmethod
    async def get_active_route(self, vehicle_id: str) -> Optional[VehicleRoutePlan]:
        pass

    @abstractmethod
    async def set_active_route(self, route: VehicleRoutePlan) -> None:
        pass

    @abstractmethod
    async def remove_active_route(self, vehicle_id: str) -> None:
        pass

    @abstractmethod
    async def list_active_routes(self) -> List[VehicleRoutePlan]:
        pass


class InMemoryVehicleRouteRegistry(VehicleRouteRegistryInterface):
    """
    Thread-safe in-memory registry for vehicle planned routes.
    Maintains authoritative route coordinates for active missions and deliveries.
    """

    def __init__(self):
        self._routes: Dict[str, VehicleRoutePlan] = {}
        self._lock = asyncio.Lock()

    async def get_active_route(self, vehicle_id: str) -> Optional[VehicleRoutePlan]:
        async with self._lock:
            return self._routes.get(vehicle_id)

    async def set_active_route(self, route: VehicleRoutePlan) -> None:
        async with self._lock:
            self._routes[route.vehicle_id] = route
            logger.debug(
                "Registered active route for vehicle %s (%d coordinates)",
                route.vehicle_id,
                len(route.route_coordinates),
            )

    async def remove_active_route(self, vehicle_id: str) -> None:
        async with self._lock:
            self._routes.pop(vehicle_id, None)

    async def list_active_routes(self) -> List[VehicleRoutePlan]:
        async with self._lock:
            return list(self._routes.values())


class PersistentVehicleRouteRegistry(VehicleRouteRegistryInterface):
    """
    Persistent PostgreSQL-backed vehicle route registry.
    Adapts the authoritative RouteRepositoryInterface to the VehicleRouteRegistryInterface.
    """

    def __init__(self, route_repo):
        self.repo = route_repo

    async def get_active_route(self, vehicle_id: str) -> Optional[VehicleRoutePlan]:
        db_route = await self.repo.get_active_route(vehicle_id)
        if not db_route:
            return None
        return VehicleRoutePlan(
            vehicle_id=db_route.vehicle_id,
            delivery_id=db_route.shipment_id,
            origin=tuple(db_route.origin.get("coordinates", [0.0, 0.0])),
            destination=tuple(db_route.destination.get("coordinates", [0.0, 0.0])),
            route_coordinates=db_route.route_coordinates,
            scheduled_eta=db_route.scheduled_eta,
            sla_deadline=db_route.sla_deadline,
            estimated_duration_seconds=db_route.estimated_duration_seconds,
            total_distance_meters=db_route.distance_meters,
        )

    async def set_active_route(self, route: VehicleRoutePlan) -> None:
        import uuid
        from datetime import datetime, timezone
        from app.modules.routing.models import PlannedRoute

        existing = await self.repo.get_active_route(route.vehicle_id)
        version = (existing.version + 1) if existing else 1

        db_route = PlannedRoute(
            id=uuid.uuid4(),
            vehicle_id=route.vehicle_id,
            shipment_id=route.delivery_id,
            origin={"coordinates": list(route.origin), "description": "Origin"},
            destination={"coordinates": list(route.destination), "description": "Destination"},
            route_coordinates=route.route_coordinates,
            scheduled_eta=route.scheduled_eta,
            sla_deadline=route.sla_deadline,
            distance_meters=route.total_distance_meters,
            estimated_duration_seconds=route.estimated_duration_seconds,
            source="fleet-impact",
            status="ACTIVE",
            version=version,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        await self.repo.save_route(db_route)
        await self.repo.activate_route(db_route.id)

    async def remove_active_route(self, vehicle_id: str) -> None:
        await self.repo.deactivate_route(vehicle_id)

    async def list_active_routes(self) -> List[VehicleRoutePlan]:
        active_db_routes = await self.repo.list_active_routes()
        return [
            VehicleRoutePlan(
                vehicle_id=r.vehicle_id,
                delivery_id=r.shipment_id,
                origin=tuple(r.origin.get("coordinates", [0.0, 0.0])),
                destination=tuple(r.destination.get("coordinates", [0.0, 0.0])),
                route_coordinates=r.route_coordinates,
                scheduled_eta=r.scheduled_eta,
                sla_deadline=r.sla_deadline,
                estimated_duration_seconds=r.estimated_duration_seconds,
                total_distance_meters=r.distance_meters,
            )
            for r in active_db_routes
        ]
