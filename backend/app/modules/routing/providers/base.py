from abc import ABC, abstractmethod
from typing import Any, Dict, Optional
from app.modules.routing.tomtom_router import (
    RoutePoint,
    RouteCalculationResult,
)


class RoutingProvider(ABC):
    """Abstract interface for geospatial routing engines."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass

    @property
    @abstractmethod
    def is_configured(self) -> bool:
        pass

    @abstractmethod
    async def reverse_geocode(
        self, latitude: float, longitude: float
    ) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def calculate_route(
        self,
        origin: RoutePoint,
        destination: RoutePoint,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg: Optional[float] = None,
        vehicle_height_m: Optional[float] = None,
    ) -> RouteCalculationResult:
        pass
