import logging
from abc import ABC, abstractmethod
from typing import List, Tuple
from app.modules.road_intelligence.schemas import (
    BoundingBox,
    FleetForgeIncidentType,
    IncidentSeverity,
    RawTrafficIncident,
)

logger = logging.getLogger("fleetforge.road_intelligence.provider")


class TrafficProvider(ABC):
    """
    Abstract Base Class defining the contract for external road traffic incident data providers.
    """

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Unique provider identifier (e.g. 'tomtom', 'here')."""
        pass

    @property
    @abstractmethod
    def is_configured(self) -> bool:
        """Returns True if the provider has valid credentials configured."""
        pass

    @abstractmethod
    async def fetch_incidents(self, bbox: BoundingBox) -> List[RawTrafficIncident]:
        """
        Fetch real-time traffic incidents within a bounding box.

        Raises:
            ProviderConfigurationError: If API key is not configured.
            ProviderRateLimitError: If rate limit (429) is encountered.
            ProviderTimeoutError: If the request times out.
            ProviderAPIError: If external service returns an error.
        """
        pass

    @abstractmethod
    def classify_incident(self, raw: RawTrafficIncident) -> Tuple[FleetForgeIncidentType, IncidentSeverity]:
        """
        Map provider-specific incident representation into FleetForge
        standard incident type and severity.
        """
        pass

