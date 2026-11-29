import logging
from typing import Any, Optional
from app.modules.routing.providers.base import RoutingProvider
from app.modules.routing.tomtom_router import (
    RoutePoint,
    RouteCalculationResult,
    TomTomRoutingClient,
)

logger = logging.getLogger("fleetforge.routing.providers.tomtom")


class TomTomRoutingProvider(RoutingProvider):
    """
    TomTom Routing API v1 Adapter.
    Delegates to the verified connection-pooled TomTomRoutingClient.
    """

    def __init__(self, client: Optional[TomTomRoutingClient] = None):
        self._client = client or TomTomRoutingClient()

    @property
    def provider_name(self) -> str:
        return "tomtom"

    @property
    def is_configured(self) -> bool:
        return self._client.is_configured

    async def reverse_geocode(self, latitude: float, longitude: float) -> Any:
        return await self._client.reverse_geocode(latitude=latitude, longitude=longitude)

    async def calculate_route(
        self,
        origin: RoutePoint,
        destination: RoutePoint,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg: Optional[float] = None,
        vehicle_height_m: Optional[float] = None,
    ) -> RouteCalculationResult:
        return await self._client.calculate_route(
            origin=origin,
            destination=destination,
            max_alternatives=max_alternatives,
            vehicle_type=vehicle_type,
            vehicle_weight_kg=vehicle_weight_kg,
            vehicle_height_m=vehicle_height_m,
        )
