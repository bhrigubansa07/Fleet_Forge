"""
FleetForge Road Intelligence Module.
Handles external traffic incident detection, normalization, deduplication,
real-time dashboard event broadcasting, and fleet impact interface provisioning.
"""

from app.modules.road_intelligence.schemas import (
    BoundingBox,
    FleetForgeIncidentType,
    GeoJSONGeometry,
    IncidentSeverity,
    RoadIncidentStatus,
    RoadIncidentRead,
    RoadIncidentImpactView,
    RoadIntelligenceStatus,
)
from app.modules.road_intelligence.models import RoadIncident
from app.modules.road_intelligence.service import RoadIntelligenceService
from app.modules.road_intelligence.repository import (
    RoadIncidentRepositoryInterface,
    InMemoryRoadIncidentRepository,
)

__all__ = [
    "BoundingBox",
    "FleetForgeIncidentType",
    "GeoJSONGeometry",
    "IncidentSeverity",
    "RoadIncidentStatus",
    "RoadIncidentRead",
    "RoadIncidentImpactView",
    "RoadIntelligenceStatus",
    "RoadIncident",
    "RoadIntelligenceService",
    "RoadIncidentRepositoryInterface",
    "InMemoryRoadIncidentRepository",
]

