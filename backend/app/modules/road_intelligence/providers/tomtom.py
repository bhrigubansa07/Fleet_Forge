import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple, Union
import httpx

from app.core.config import settings
from app.modules.road_intelligence.providers.base import TrafficProvider
from app.modules.road_intelligence.schemas import (
    BoundingBox,
    FleetForgeIncidentType,
    GeoJSONGeometry,
    IncidentSeverity,
    ProviderAPIError,
    ProviderConfigurationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
    RawTrafficIncident,
)

logger = logging.getLogger("fleetforge.road_intelligence.tomtom")

_SENTINEL = object()


class TomTomTrafficProvider(TrafficProvider):
    """
    TomTom Orbis Traffic Incidents API (Version 2) Integration.
    Endpoint: GET https://api.tomtom.com/maps/orbis/traffic/incidents/details

    Uses official TomTom-Api-Key and TomTom-Api-Version headers,
    connection-pooled httpx.AsyncClient with timeouts, and resilient parsing.
    """

    BASE_URL = "https://api.tomtom.com"
    ORBIS_INCIDENT_DETAILS_PATH = "/maps/orbis/traffic/incidents/details"

    def __init__(
        self,
        api_key: Optional[Union[str, Any]] = _SENTINEL,
        api_version: Optional[str] = None,
        base_url: Optional[str] = None,
        timeout_seconds: float = 12.0,
        http_client: Optional[httpx.AsyncClient] = None,
    ):
        if api_key is _SENTINEL:
            self._api_key = settings.TOMTOM_API_KEY
        else:
            self._api_key = api_key or ""
        self._api_version = api_version or settings.TOMTOM_API_VERSION
        self._base_url = (base_url or self.BASE_URL).rstrip("/")
        self._timeout_seconds = timeout_seconds
        self._client: Optional[httpx.AsyncClient] = http_client
        self._owns_client = http_client is None

    @property
    def provider_name(self) -> str:
        return "tomtom"

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key and self._api_key.strip())

    async def _get_client(self) -> httpx.AsyncClient:
        """Returns or lazily creates a shared, connection-pooled AsyncClient."""
        if self._client is None or self._client.is_closed:
            limits = httpx.Limits(max_keepalive_connections=10, max_connections=20)
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(self._timeout_seconds),
                limits=limits,
            )
            self._owns_client = True
        return self._client

    async def close(self) -> None:
        """Cleanly closes the underlying HTTP client session."""
        if self._client and not self._client.is_closed and self._owns_client:
            await self._client.aclose()
            self._client = None

    async def fetch_incidents(self, bbox: BoundingBox) -> List[RawTrafficIncident]:
        """
        Queries TomTom Orbis Traffic Incidents v2 details endpoint for a bounding box.

        Headers:
          - TomTom-Api-Key: <key>
          - TomTom-Api-Version: 2
          - Attributes: incidents
          - Accept: application/json
        Query Params:
          - bbox: minLon,minLat,maxLon,maxLat
          - timeValidity: present
          - apiVersion: 2
        """
        if not self.is_configured:
            raise ProviderConfigurationError(
                "TomTom API key is not configured. Set the TOMTOM_API_KEY environment variable."
            )

        endpoint = f"{self._base_url}{self.ORBIS_INCIDENT_DETAILS_PATH}"
        headers = {
            "TomTom-Api-Key": self._api_key,
            "TomTom-Api-Version": str(self._api_version),
            "Attributes": "incidents",
            "Accept": "application/json",
        }
        params = {
            "bbox": bbox.to_tomtom_bbox_str(),
            "timeValidity": "present",
            "apiVersion": str(self._api_version),
        }

        try:
            client = await self._get_client()
            response = await client.get(endpoint, headers=headers, params=params)

            if response.status_code in (401, 403):
                raise ProviderAPIError(
                    f"TomTom Orbis API authentication failed (HTTP {response.status_code}). Verify TOMTOM_API_KEY.",
                    status_code=response.status_code,
                )
            elif response.status_code == 429:
                raise ProviderRateLimitError(
                    "TomTom Orbis API rate limit exceeded (HTTP 429).",
                    status_code=429,
                )
            elif response.status_code >= 400:
                raise ProviderAPIError(
                    f"TomTom Orbis API returned HTTP {response.status_code}: {response.text[:200]}",
                    status_code=response.status_code,
                )

            data = response.json()
            return self._parse_tomtom_response(data)

        except httpx.TimeoutException as exc:
            logger.error("TomTom Orbis API request timed out for bbox %s", bbox)
            raise ProviderTimeoutError(f"TomTom Orbis API request timed out: {exc}") from exc
        except httpx.RequestError as exc:
            logger.error("TomTom Orbis API connection error: %s", exc)
            raise ProviderAPIError(f"TomTom Orbis API connection failure: {exc}") from exc
        except (ValueError, KeyError) as exc:
            logger.error("Failed to parse TomTom Orbis response: %s", exc)
            raise ProviderAPIError(f"Malformed response from TomTom Orbis API: {exc}") from exc

    def _parse_tomtom_response(self, data: Dict[str, Any]) -> List[RawTrafficIncident]:
        """
        Resiliently parses the Orbis response payload.
        Supports:
          1. Orbis array schema: `{"trafficModelId": "...", "incidents": [...]}`
          2. GeoJSON FeatureCollection: `{"incidents": {"type": "FeatureCollection", "features": [...]}}`
          3. Top-level FeatureCollection: `{"type": "FeatureCollection", "features": [...]}`
        """
        if not isinstance(data, dict):
            return []

        # Extract incident list
        incidents_val = data.get("incidents")
        raw_items: List[Dict[str, Any]] = []

        if isinstance(incidents_val, list):
            # Format 1: Orbis incidents array
            raw_items = incidents_val
        elif isinstance(incidents_val, dict) and "features" in incidents_val:
            # Format 2: Nested FeatureCollection
            feats = incidents_val.get("features", [])
            if isinstance(feats, list):
                raw_items = feats
        elif "features" in data and isinstance(data["features"], list):
            # Format 3: Top-level FeatureCollection
            raw_items = data["features"]

        if not raw_items:
            return []

        parsed: List[RawTrafficIncident] = []
        now_utc = datetime.now(timezone.utc)

        for item in raw_items:
            if not isinstance(item, dict):
                continue

            # Extract properties and geometry
            properties = item.get("properties") or {}
            geometry_raw = item.get("geometry")

            # In Orbis format, top-level id or properties.id
            incident_id = item.get("id") or properties.get("id")
            if not incident_id or not str(incident_id).strip():
                continue

            incident_id_str = str(incident_id).strip()

            # 1. Stale / Time-Validity Filter
            time_val = properties.get("timeValidity") or item.get("timeValidity")
            if time_val and str(time_val).lower() != "present":
                logger.debug("Skipping non-present incident %s (validity: %s)", incident_id_str, time_val)
                continue

            end_time = self._parse_iso_datetime(properties.get("endTime") or item.get("endTime"))
            if end_time and end_time < now_utc:
                logger.debug("Skipping expired incident %s (endTime: %s)", incident_id_str, end_time)
                continue

            start_time = self._parse_iso_datetime(properties.get("startTime") or item.get("startTime"))

            # 2. Geometry Validation
            if not geometry_raw or not isinstance(geometry_raw, dict):
                logger.warning("Skipping incident %s: missing geometry object", incident_id_str)
                continue

            geom = self._validate_geometry(geometry_raw)
            if not geom:
                logger.warning("Skipping incident %s with invalid geometry: %s", incident_id_str, geometry_raw)
                continue

            # 3. Events & Description
            events = properties.get("events") or item.get("events") or []
            descriptions = []
            if isinstance(events, list):
                for ev in events:
                    if isinstance(ev, dict) and ev.get("description"):
                        descriptions.append(str(ev["description"]))
            elif isinstance(events, str):
                descriptions.append(events)

            from_loc = properties.get("from") or item.get("from")
            to_loc = properties.get("to") or item.get("to")
            loc_str = f" between {from_loc} and {to_loc}" if from_loc and to_loc else ""

            if descriptions:
                description = " | ".join(descriptions)
            else:
                desc_prop = properties.get("description") or item.get("description")
                description = str(desc_prop) if desc_prop else f"Traffic incident reported{loc_str}"

            # 4. Category & Delay Attributes
            category_val = (
                properties.get("iconCategory")
                or item.get("iconCategory")
                or properties.get("category")
                or item.get("category")
                or "0"
            )
            original_category = str(category_val).strip()

            magnitude_val = properties.get("magnitudeOfDelay") or item.get("magnitudeOfDelay")
            magnitude_of_delay = str(magnitude_val) if magnitude_val is not None else None

            road_numbers_val = properties.get("roadNumbers") or item.get("roadNumbers") or []
            if isinstance(road_numbers_val, list):
                road_numbers = [str(r) for r in road_numbers_val if r]
            elif isinstance(road_numbers_val, str) and road_numbers_val:
                road_numbers = [road_numbers_val]
            else:
                road_numbers = []

            delay_val = properties.get("delay") or item.get("delay")
            delay_seconds = int(delay_val) if delay_val is not None and str(delay_val).lstrip("-").isdigit() else None

            length_val = properties.get("length") or item.get("length")
            try:
                length_meters = float(length_val) if length_val is not None else None
            except (ValueError, TypeError):
                length_meters = None

            raw_incident = RawTrafficIncident(
                provider_name=self.provider_name,
                provider_incident_id=incident_id_str,
                original_category=original_category,
                description=description,
                geometry=geom,
                affected_road_numbers=road_numbers,
                delay_seconds=delay_seconds,
                length_meters=length_meters,
                magnitude_of_delay=magnitude_of_delay,
                start_time=start_time,
                end_time=end_time,
                last_report_time=now_utc,
                confidence=1.0,
                time_validity=str(time_val or "present"),
            )
            parsed.append(raw_incident)

        return parsed

    @staticmethod
    def _validate_geometry(geom_dict: Dict[str, Any]) -> Optional[GeoJSONGeometry]:
        """Strictly validates GeoJSON geometry type and coordinates."""
        geom_type = geom_dict.get("type")
        coords = geom_dict.get("coordinates")

        if geom_type not in ("Point", "LineString", "MultiLineString"):
            return None
        if not coords or not isinstance(coords, list):
            return None

        try:
            if geom_type == "Point":
                if len(coords) < 2 or not all(isinstance(x, (int, float)) for x in coords[:2]):
                    return None
            elif geom_type == "LineString":
                if len(coords) < 2:
                    return None
                for pt in coords:
                    if not isinstance(pt, list) or len(pt) < 2 or not all(isinstance(x, (int, float)) for x in pt[:2]):
                        return None
            elif geom_type == "MultiLineString":
                if len(coords) == 0:
                    return None
                for line in coords:
                    if not isinstance(line, list) or len(line) < 2:
                        return None
            return GeoJSONGeometry(type=geom_type, coordinates=coords)
        except Exception:
            return None

    @staticmethod
    def _parse_iso_datetime(value: Any) -> Optional[datetime]:
        """Safely parses ISO datetime string into UTC-aware datetime."""
        if not value or not isinstance(value, str):
            return None
        try:
            cleaned = value.replace("Z", "+00:00")
            dt = datetime.fromisoformat(cleaned)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except Exception:
            return None

    def classify_incident(self, raw: RawTrafficIncident) -> Tuple[FleetForgeIncidentType, IncidentSeverity]:
        """
        Maps TomTom Orbis categories into FleetForge domain categories and severities:
          - roadClosed → ROAD_OBSTRUCTION (CRITICAL)
          - laneClosed → ROAD_OBSTRUCTION (HIGH)
          - accident → ACCIDENT (HIGH)
          - brokenDownVehicle → VEHICLE_BREAKDOWN (MEDIUM)
          - jam → TRAFFIC_CONGESTION (LOW / MEDIUM / HIGH based on delay magnitude)
            * Ordinary congestion is NEVER classified as ROAD_OBSTRUCTION!
          - roadWorks → ROADWORKS (MEDIUM / LOW)
          - flooding → WEATHER_HAZARD (HIGH)
          - fog, ice, dangerousConditions, wind → WEATHER_HAZARD (HIGH / MEDIUM)
        """
        cat = str(raw.original_category).strip().lower()
        mag = str(raw.magnitude_of_delay or "").lower()

        # 1. Road Closure
        if cat in ("8", "roadclosed", "road_closed", "closure"):
            return FleetForgeIncidentType.ROAD_OBSTRUCTION, IncidentSeverity.CRITICAL

        # 2. Lane Closure
        if cat in ("7", "laneclosed", "lane_closed"):
            return FleetForgeIncidentType.ROAD_OBSTRUCTION, IncidentSeverity.HIGH

        # 3. Accident
        if cat in ("1", "accident", "collision"):
            return FleetForgeIncidentType.ACCIDENT, IncidentSeverity.HIGH

        # 4. Broken-down vehicle
        if cat in ("14", "brokendownvehicle", "broken_down_vehicle", "breakdown"):
            return FleetForgeIncidentType.VEHICLE_BREAKDOWN, IncidentSeverity.MEDIUM

        # 5. Traffic Congestion / Jam
        if cat in ("6", "jam", "trafficjam", "traffic_jam", "congestion"):
            if mag in ("3", "major"):
                severity = IncidentSeverity.HIGH
            elif mag in ("2", "moderate"):
                severity = IncidentSeverity.MEDIUM
            elif mag in ("1", "minor"):
                severity = IncidentSeverity.LOW
            else:
                severity = IncidentSeverity.MEDIUM
            return FleetForgeIncidentType.TRAFFIC_CONGESTION, severity

        # 6. Roadworks
        if cat in ("9", "roadworks", "road_works", "construction"):
            severity = IncidentSeverity.MEDIUM if mag in ("2", "moderate", "3", "major") else IncidentSeverity.LOW
            return FleetForgeIncidentType.ROADWORKS, severity

        # 7. Weather Hazards
        if cat in ("11", "flooding", "flood", "highwater"):
            return FleetForgeIncidentType.WEATHER_HAZARD, IncidentSeverity.HIGH
        if cat in ("5", "ice", "snow", "icyconditions"):
            return FleetForgeIncidentType.WEATHER_HAZARD, IncidentSeverity.HIGH
        if cat in ("2", "fog", "3", "dangerousconditions", "dangerous_conditions", "4", "rain", "10", "wind"):
            return FleetForgeIncidentType.WEATHER_HAZARD, IncidentSeverity.MEDIUM

        # 8. Fallback
        return FleetForgeIncidentType.OTHER, IncidentSeverity.LOW

