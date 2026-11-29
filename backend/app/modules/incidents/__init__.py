"""
Module 3: Incident Management (app.modules.incidents)
Lifecycle tracking of mobility hazards, road obstructions, vehicle breakdowns, and environmental obstacles.
"""

from app.modules.incidents.models import Incident, IncidentTimeline
from app.modules.incidents.schemas import (
    IncidentCreate,
    IncidentUpdate,
    IncidentRead,
    IncidentTimelineRead,
    IncidentType,
    IncidentSeverity,
    IncidentStatus,
)
from app.modules.incidents.repository import (
    IncidentRepositoryInterface,
    SQLAlchemyIncidentRepository,
    InMemoryIncidentRepository,
)
from app.modules.incidents.service import IncidentService
from app.modules.incidents.router import router

__all__ = [
    "Incident",
    "IncidentTimeline",
    "IncidentCreate",
    "IncidentUpdate",
    "IncidentRead",
    "IncidentTimelineRead",
    "IncidentType",
    "IncidentSeverity",
    "IncidentStatus",
    "IncidentRepositoryInterface",
    "SQLAlchemyIncidentRepository",
    "InMemoryIncidentRepository",
    "IncidentService",
    "router",
]
