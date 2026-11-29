import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple, Union
import httpx
from pydantic import BaseModel, Field

from app.core.config import settings

logger = logging.getLogger("fleetforge.routing.tomtom")

_SENTINEL = object()


class RoutePoint(BaseModel):
    """Geographic waypoint (longitude, latitude)."""
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)

    def to_colon_str(self) -> str:
        """Returns 'lat,lon' format for TomTom coordinate strings."""
        return f"{self.latitude:.6f},{self.longitude:.6f}"


class CalculatedRouteOption(BaseModel):
    """Individual route path candidate (primary or alternative)."""
    route_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    is_primary: bool = True
    distance_meters: float
    travel_time_seconds: float
    traffic_delay_seconds: float = 0.0
    geometry_geojson: Dict[str, Any]
    coordinates: List[List[float]]  # List of [lon, lat]
    vehicle_restrictions_applied: bool = False
    summary: Dict[str, Any] = Field(default_factory=dict)


class RouteCalculationResult(BaseModel):
    """Consolidated route calculation response with primary and alternatives."""
    origin: RoutePoint
    destination: RoutePoint
    primary_route: CalculatedRouteOption
    alternative_routes: List[CalculatedRouteOption] = Field(default_factory=list)
    provider: str = "tomtom"
    vehicle_type: str = "standard"
    traffic_aware: bool = True


class TomTomRoutingClient:
    """
    Client for TomTom Routing and Calculate Route service.
    Supports primary route calculation, alternative generation, and
    graceful fallback when commercial vehicle / truck restrictions are unsupported.
    """

    BASE_URL = "https://api.tomtom.com"
    ROUTING_PATH = "/routing/1/calculateRoute"
    _reverse_geocode_cache: Dict[Tuple[float, float], Dict[str, Any]] = {}

    def __init__(
        self,
        api_key: Optional[Union[str, Any]] = _SENTINEL,
        base_url: Optional[str] = None,
        timeout_seconds: float = 12.0,
        http_client: Optional[httpx.AsyncClient] = None,
    ):
        if api_key is _SENTINEL:
            self._api_key = settings.TOMTOM_API_KEY
        else:
            self._api_key = api_key or ""
        self._base_url = (base_url or self.BASE_URL).rstrip("/")
        self._timeout_seconds = timeout_seconds
        self._client: Optional[httpx.AsyncClient] = http_client
        self._owns_client = http_client is None

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key and self._api_key.strip())

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=httpx.Timeout(self._timeout_seconds))
            self._owns_client = True
        return self._client

    async def close(self) -> None:
        if self._client and not self._client.is_closed and self._owns_client:
            await self._client.aclose()
            self._client = None

    async def reverse_geocode(self, latitude: float, longitude: float) -> Dict[str, Any]:
        """
        Reverse geocodes coordinates into a readable location name.
        Uses in-memory cache rounded to 3 decimal places (~110m resolution)
        to prevent excessive external API calls.
        """
        cache_key = (round(latitude, 3), round(longitude, 3))
        if cache_key in self._reverse_geocode_cache:
            return self._reverse_geocode_cache[cache_key]

        if not self.is_configured:
            return {
                "formatted_address": f"{latitude:.4f}, {longitude:.4f}",
                "city": "In Transit",
                "subdivision": "",
                "street": "",
                "postal_code": "",
                "latitude": latitude,
                "longitude": longitude,
            }

        client = await self._get_client()
        url = f"{self._base_url}/search/2/reverseGeocode/{latitude},{longitude}.json"
        params = {"key": self._api_key}

        try:
            res = await client.get(url, params=params)
            res.raise_for_status()
            data = res.json()
            addresses = data.get("addresses", [])
            if addresses:
                addr = addresses[0].get("address", {})
                freeform = addr.get("freeformAddress") or f"{latitude:.4f}, {longitude:.4f}"
                city = addr.get("municipality") or addr.get("countrySubdivision") or "In Transit"
                subdivision = addr.get("municipalitySubdivision") or ""
                street = addr.get("streetName") or addr.get("street") or ""
                postal_code = addr.get("postalCode") or ""
                result = {
                    "formatted_address": freeform,
                    "city": city,
                    "subdivision": subdivision,
                    "street": street,
                    "postal_code": postal_code,
                    "latitude": latitude,
                    "longitude": longitude,
                }
            else:
                result = {
                    "formatted_address": f"{latitude:.4f}, {longitude:.4f}",
                    "city": "In Transit",
                    "subdivision": "",
                    "street": "",
                    "postal_code": "",
                    "latitude": latitude,
                    "longitude": longitude,
                }
            self._reverse_geocode_cache[cache_key] = result
            return result
        except Exception as exc:
            logger.warning("TomTom reverse geocode failed for (%f, %f): %s", latitude, longitude, exc)
            return {
                "formatted_address": f"{latitude:.4f}, {longitude:.4f}",
                "city": "In Transit",
                "subdivision": "",
                "street": "",
                "postal_code": "",
                "latitude": latitude,
                "longitude": longitude,
            }

    async def calculate_route(
        self,
        origin: RoutePoint,
        destination: RoutePoint,
        max_alternatives: int = 1,
        vehicle_type: str = "car",
        vehicle_weight_kg: Optional[float] = None,
        vehicle_height_m: Optional[float] = None,
        avoid_unpaved_roads: bool = True,
    ) -> RouteCalculationResult:
        """
        Calculates optimal primary and alternative routes between origin and destination.

        Parameters:
            origin: Starting RoutePoint
            destination: Terminus RoutePoint
            max_alternatives: Number of alternative paths to request (0 to 3)
            vehicle_type: 'car', 'van', 'truck'
            vehicle_weight_kg: Gross vehicle weight in kilograms
            vehicle_height_m: Height in meters
            avoid_unpaved_roads: Route avoiding unpaved surfaces
        """
        if not self.is_configured:
            raise RuntimeError(
                "TomTom API key is not configured. Set TOMTOM_API_KEY environment variable."
            )

        locations_path = f"{origin.to_colon_str()}:{destination.to_colon_str()}"
        endpoint = f"{self._base_url}{self.ROUTING_PATH}/{locations_path}/json"

        params: Dict[str, Any] = {
            "key": self._api_key,
            "traffic": "true",
            "routeType": "fastest",
            "maxAlternatives": min(max_alternatives, 3),
        }

        # Validate and apply vehicle restrictions safely
        apply_restrictions = False
        if vehicle_type.lower() in ("truck", "semi", "heavy") and vehicle_weight_kg:
            params["travelMode"] = "truck"
            params["vehicleWeight"] = int(vehicle_weight_kg)
            if vehicle_height_m:
                params["vehicleHeight"] = float(vehicle_height_m)
            apply_restrictions = True
        elif vehicle_type.lower() in ("van", "delivery"):
            params["travelMode"] = "van"
        else:
            params["travelMode"] = "car"

        if avoid_unpaved_roads:
            params["avoid"] = "unpavedRoads"

        client = await self._get_client()

        try:
            response = await client.get(endpoint, params=params)

            # If truck-specific parameters returned 400 (e.g. tier unsupported), fallback to standard car mode
            if response.status_code == 400 and apply_restrictions:
                logger.warning(
                    "TomTom rejected truck-specific routing parameters (HTTP 400). "
                    "Falling back to standard commercial transit mode."
                )
                params["travelMode"] = "car"
                params.pop("vehicleWeight", None)
                params.pop("vehicleHeight", None)
                apply_restrictions = False
                response = await client.get(endpoint, params=params)

            response.raise_for_status()
            data = response.json()
            return self._parse_routing_response(
                data=data,
                origin=origin,
                destination=destination,
                vehicle_type=vehicle_type,
                restrictions_applied=apply_restrictions,
            )

        except httpx.HTTPStatusError as exc:
            logger.error("TomTom Routing API HTTP error %d: %s", exc.response.status_code, exc.response.text[:200])
            raise RuntimeError(f"TomTom Routing API failed with status {exc.response.status_code}") from exc
        except httpx.RequestError as exc:
            logger.error("TomTom Routing API connection failed: %s", exc)
            raise RuntimeError(f"TomTom Routing API connection failed: {exc}") from exc

    def _parse_routing_response(
        self,
        data: Dict[str, Any],
        origin: RoutePoint,
        destination: RoutePoint,
        vehicle_type: str,
        restrictions_applied: bool,
    ) -> RouteCalculationResult:
        """Parses the TomTom route JSON response into primary and alternative options."""
        routes = data.get("routes", [])
        if not routes:
            raise ValueError("TomTom Routing API returned no routes.")

        options: List[CalculatedRouteOption] = []
        for idx, r in enumerate(routes):
            summary = r.get("summary", {})
            distance = float(summary.get("lengthInMeters", 0.0))
            travel_time = float(summary.get("travelTimeInSeconds", 0.0))
            traffic_delay = float(summary.get("trafficDelayInSeconds", 0.0))

            # Assemble coordinates from legs
            coords: List[List[float]] = []
            legs = r.get("legs", [])
            for leg in legs:
                pts = leg.get("points", [])
                for p in pts:
                    # GeoJSON is [lon, lat]
                    coords.append([float(p["longitude"]), float(p["latitude"])])

            geojson = {
                "type": "LineString",
                "coordinates": coords,
            }

            option = CalculatedRouteOption(
                route_id=uuid.uuid4(),
                is_primary=(idx == 0),
                distance_meters=distance,
                travel_time_seconds=travel_time,
                traffic_delay_seconds=traffic_delay,
                geometry_geojson=geojson,
                coordinates=coords,
                vehicle_restrictions_applied=restrictions_applied,
                summary=summary,
            )
            options.append(option)

        return RouteCalculationResult(
            origin=origin,
            destination=destination,
            primary_route=options[0],
            alternative_routes=options[1:],
            provider="tomtom",
            vehicle_type=vehicle_type,
            traffic_aware=True,
        )
