"""
Module 2: Telemetry Management (app.modules.telemetry)
High-volume ingestion, validation, persistence, and querying of time-series vehicle state events.
"""
from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.schemas import (
    TelemetryEventInput,
    TelemetryBatchIngestRequest,
    TelemetryEventResponse,
    TelemetryIngestResponse,
    HistoricalTelemetryResponse,
)
from app.modules.telemetry.repository import (
    TelemetryRepositoryInterface,
    SQLAlchemyTelemetryRepository,
)
from app.modules.telemetry.service import TelemetryService
from app.modules.telemetry.router import router

__all__ = [
    "TelemetryEvent",
    "TelemetryEventInput",
    "TelemetryBatchIngestRequest",
    "TelemetryEventResponse",
    "TelemetryIngestResponse",
    "HistoricalTelemetryResponse",
    "TelemetryRepositoryInterface",
    "SQLAlchemyTelemetryRepository",
    "TelemetryService",
    "router",
]
