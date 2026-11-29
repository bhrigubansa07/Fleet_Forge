from datetime import datetime
from typing import Any, Dict, List, Optional, Union
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.fuel.router import get_fuel_service
from app.modules.fuel.service import FuelService
from app.modules.telemetry.normalizer import default_dlq, normalize_condense_payload
from app.modules.telemetry.repository import (
    TelemetryRepositoryInterface,
    SQLAlchemyTelemetryRepository,
)
from app.modules.telemetry.service import TelemetryService
from app.modules.tyres.router import get_tyre_service
from app.modules.tyres.service import TyreService
from app.modules.telemetry.schemas import (
    TelemetryBatchIngestRequest,
    TelemetryEventInput,
    TelemetryIngestResponse,
    TelemetryEventResponse,
    HistoricalTelemetryResponse,
)

router = APIRouter(prefix="/telemetry", tags=["Telemetry Management"])


def get_telemetry_repository(
    db: AsyncSession = Depends(get_db),
) -> TelemetryRepositoryInterface:
    """Dependency provider yielding the telemetry repository."""
    return SQLAlchemyTelemetryRepository(db)


def get_telemetry_service(
    repo: TelemetryRepositoryInterface = Depends(get_telemetry_repository),
    fuel_service: FuelService = Depends(get_fuel_service),
    tyre_service: TyreService = Depends(get_tyre_service),
) -> TelemetryService:
    """Dependency provider yielding the telemetry domain service with downstream intelligence wiring."""
    return TelemetryService(
        repository=repo,
        fuel_service=fuel_service,
        tyre_service=tyre_service,
    )


@router.post(
    "/events",
    response_model=TelemetryIngestResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Ingest telemetry events batch",
    description="Ingest batch or single vehicle telemetry events from edge simulators or Condense streaming pipelines.",
)
async def ingest_telemetry_events(
    payload: Union[TelemetryBatchIngestRequest, TelemetryEventInput],
    service: TelemetryService = Depends(get_telemetry_service),
) -> TelemetryIngestResponse:
    """Ingest telemetry vectors, validate registrations, and update latest vehicle states."""
    if isinstance(payload, TelemetryEventInput):
        request = TelemetryBatchIngestRequest(events=[payload])
    else:
        request = payload

    return await service.ingest_batch(request)


@router.get(
    "/latest/{vehicle_id}",
    response_model=TelemetryEventResponse,
    summary="Get latest vehicle telemetry",
    description="Fetch the single most recent persisted telemetry record for a vehicle.",
)
async def get_latest_telemetry(
    vehicle_id: str,
    service: TelemetryService = Depends(get_telemetry_service),
) -> TelemetryEventResponse:
    """Return the most recent telemetry packet for a vehicle."""
    return await service.get_latest_telemetry(vehicle_id)


@router.get(
    "/history/{vehicle_id}",
    response_model=HistoricalTelemetryResponse,
    summary="Get vehicle telemetry history",
    description="Retrieve historical telemetry time-series for charting, analytics, and incident replay.",
)
async def get_telemetry_history(
    vehicle_id: str,
    start_time: Optional[datetime] = Query(None, description="Starting timestamp filter (ISO 8601)"),
    end_time: Optional[datetime] = Query(None, description="Ending timestamp filter (ISO 8601)"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum points to return"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service: TelemetryService = Depends(get_telemetry_service),
) -> HistoricalTelemetryResponse:
    """Query time-series telemetry records for a vehicle."""
    return await service.get_historical_telemetry(
        vehicle_id=vehicle_id,
        start_time=start_time,
        end_time=end_time,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/condense",
    response_model=TelemetryIngestResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Ingest raw Condense telemetry stream payload",
    description="Accepts native Condense simulator packets with nested GPS, asset codes, and powertrain metrics.",
)
async def ingest_condense_payload(
    raw_payload: Union[Dict[str, Any], List[Dict[str, Any]]],
    service: TelemetryService = Depends(get_telemetry_service),
) -> TelemetryIngestResponse:
    """Normalizes Condense simulator schema into standard telemetry events and commits them."""
    items = raw_payload if isinstance(raw_payload, list) else [raw_payload]
    events: List[TelemetryEventInput] = []

    for item in items:
        ev = normalize_condense_payload(item)
        if ev:
            events.append(ev)

    if not events:
        return TelemetryIngestResponse(
            status="no_valid_events",
            ingested_count=0,
            duplicate_count=0,
            event_ids=[],
        )

    batch_req = TelemetryBatchIngestRequest(
        schema_version="2.0",
        source="condense-kafka",
        events=events,
    )
    return await service.ingest_batch(batch_req)


@router.get(
    "/dlq",
    response_model=List[Dict[str, Any]],
    summary="Get recent Dead Letter Queue events",
    description="Inspect recent malformed, unparseable, or rejected telemetry packets.",
)
async def get_recent_dlq(
    limit: int = Query(50, ge=1, le=200),
) -> List[Dict[str, Any]]:
    """Returns recent Dead Letter Queue records for observability."""
    return default_dlq.get_recent(limit=limit)


@router.get(
    "/consumer/status",
    summary="Get Kafka consumer and scheduler live status",
    description="Returns live status, fair scheduler state, throughput metrics, and partition lag.",
)
async def get_consumer_status(
    request: Request,
) -> Dict[str, Any]:
    consumer = getattr(request.app.state, "kafka_consumer", None)
    if not consumer:
        return {"error": "Kafka consumer not initialized"}
    return consumer.get_status()
