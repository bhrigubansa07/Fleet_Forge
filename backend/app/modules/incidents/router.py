import logging
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.incidents.models import Incident
from app.modules.incidents.repository import (
    InMemoryIncidentRepository,
    IncidentRepositoryInterface,
    SQLAlchemyIncidentRepository,
)
from app.modules.incidents.schemas import (
    IncidentAcknowledgeRequest,
    IncidentCreate,
    IncidentListResponse,
    IncidentNoteCreate,
    IncidentOverviewResponse,
    IncidentRead,
    IncidentResolveRequest,
    IncidentSeverity,
    IncidentStatus,
    IncidentTimelineRead,
    IncidentType,
    IncidentUpdate,
)
from app.modules.incidents.service import IncidentService
from app.modules.incidents.websocket import incident_ws_manager
from app.modules.road_intelligence.router import get_road_intelligence_service
from app.modules.road_intelligence.service import RoadIntelligenceService

logger = logging.getLogger("fleetforge.incidents.router")

router = APIRouter(prefix="/incidents", tags=["Incidents"])

def get_incident_repository(
    db: AsyncSession = Depends(get_db),
) -> IncidentRepositoryInterface:
    """Dependency provider yielding the persistent incident repository."""
    return SQLAlchemyIncidentRepository(db)


def get_incident_service(
    repo: IncidentRepositoryInterface = Depends(get_incident_repository),
) -> IncidentService:
    """Dependency provider yielding the incident domain service."""
    return IncidentService(repository=repo)


@router.post(
    "",
    response_model=IncidentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a New Fleet Incident",
)
async def create_incident(
    data: IncidentCreate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentRead:
    """Registers a new incident and initializes its audit timeline."""
    created = await service.create_incident(data, actor="api-client")
    return IncidentRead.model_validate(created)


@router.get(
    "",
    response_model=IncidentListResponse,
    summary="List Incidents with Pagination and Filters",
)
async def list_incidents(
    incident_type: Optional[IncidentType] = None,
    severity: Optional[IncidentSeverity] = None,
    incident_status: Optional[IncidentStatus] = Query(None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: IncidentService = Depends(get_incident_service),
) -> IncidentListResponse:
    """Lists incidents filtered by status, severity, or incident type."""
    items, total = await service.list_incidents(
        status=incident_status.value if incident_status else None,
        severity=severity.value if severity else None,
        incident_type=incident_type.value if incident_type else None,
        limit=limit,
        offset=offset,
    )
    enriched = await service.enrich_incidents_with_vehicles(items)
    return IncidentListResponse(
        items=enriched,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/overview",
    response_model=IncidentOverviewResponse,
    summary="Get Incident Overview Statistics",
)
async def get_incidents_overview(
    service: IncidentService = Depends(get_incident_service),
) -> IncidentOverviewResponse:
    """Returns total, active, cleared, critical, high-severity, and grouped counts."""
    return await service.get_overview()


@router.get(
    "/active",
    response_model=IncidentListResponse,
    summary="List Active Incidents",
)
async def list_active_incidents(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: IncidentService = Depends(get_incident_service),
) -> IncidentListResponse:
    """Returns only ACTIVE incidents with affected vehicle snapshots and live details."""
    items, total = await service.list_incidents(
        status=IncidentStatus.ACTIVE.value,
        limit=limit,
        offset=offset,
    )
    enriched = await service.enrich_incidents_with_vehicles(items)
    return IncidentListResponse(
        items=enriched,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/consumer/status",
    response_model=Dict[str, Any],
    summary="Get Road Incident Kafka Consumer Status",
)
async def get_road_incident_consumer_status(request: Request) -> Dict[str, Any]:
    """Returns health and consumption metrics for the dedicated road incident Kafka consumer."""
    consumer = getattr(request.app.state, "road_incident_consumer", None)
    if consumer is None:
        return {"configured": False, "running": False}
    return consumer.get_status()


@router.websocket("/ws")
async def incidents_websocket(websocket: WebSocket):
    """Real-time WebSocket stream broadcasting ROAD_INCIDENT and ROAD_CLEARED updates."""
    await incident_ws_manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await incident_ws_manager.disconnect(websocket)
    except Exception:
        await incident_ws_manager.disconnect(websocket)


@router.get(
    "/{incident_id}",
    response_model=IncidentRead,
    summary="Get Detailed Incident Information",
)
async def get_incident(
    incident_id: uuid.UUID,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentRead:
    """Retrieves full details for a specific incident."""
    incident = await service.get_incident(incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    enriched = await service.enrich_incidents_with_vehicles([incident])
    return enriched[0]


@router.patch(
    "/{incident_id}",
    response_model=IncidentRead,
    summary="Update Incident Properties",
)
async def update_incident(
    incident_id: uuid.UUID,
    updates: IncidentUpdate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentRead:
    """Updates severity, status, affected roads, or description with an audit trail."""
    updated = await service.update_incident(incident_id, updates, actor="operator")
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    return IncidentRead.model_validate(updated)


@router.post(
    "/{incident_id}/acknowledge",
    response_model=IncidentRead,
    summary="Acknowledge Incident",
)
async def acknowledge_incident(
    incident_id: uuid.UUID,
    req: IncidentAcknowledgeRequest = IncidentAcknowledgeRequest(),
    service: IncidentService = Depends(get_incident_service),
) -> IncidentRead:
    """Transitions an incident from ACTIVE to INVESTIGATING / ACKNOWLEDGED."""
    ack = await service.acknowledge_incident(incident_id, req)
    if not ack:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    return IncidentRead.model_validate(ack)


@router.post(
    "/{incident_id}/resolve",
    response_model=IncidentRead,
    summary="Resolve Incident",
)
async def resolve_incident(
    incident_id: uuid.UUID,
    req: IncidentResolveRequest = IncidentResolveRequest(),
    service: IncidentService = Depends(get_incident_service),
) -> IncidentRead:
    """Transitions an incident to RESOLVED and records resolution audit notes."""
    resolved = await service.resolve_incident(incident_id, req)
    if not resolved:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    return IncidentRead.model_validate(resolved)


@router.get(
    "/{incident_id}/timeline",
    response_model=List[IncidentTimelineRead],
    summary="Get Chronological Incident Audit Timeline",
)
async def get_incident_timeline(
    incident_id: uuid.UUID,
    service: IncidentService = Depends(get_incident_service),
) -> List[IncidentTimelineRead]:
    """Retrieves immutable chronological audit timeline for an incident."""
    incident = await service.get_incident(incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    entries = await service.get_timeline(incident_id)
    return [IncidentTimelineRead.model_validate(e) for e in entries]


@router.post(
    "/{incident_id}/notes",
    response_model=IncidentTimelineRead,
    summary="Add Operator Note to Timeline",
)
async def add_incident_note(
    incident_id: uuid.UUID,
    note_data: IncidentNoteCreate,
    service: IncidentService = Depends(get_incident_service),
) -> IncidentTimelineRead:
    """Adds a human dispatcher note to the incident timeline."""
    entry = await service.add_note(
        incident_id, actor=note_data.actor, note=note_data.note
    )
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )
    return IncidentTimelineRead.model_validate(entry)


@router.post(
    "/sync-from-road-intelligence",
    response_model=Dict[str, Any],
    summary="Synchronize Active Road Intelligence Incidents into Incidents Module",
)
async def sync_from_road_intelligence(
    road_service: RoadIntelligenceService = Depends(get_road_intelligence_service),
    incident_service: IncidentService = Depends(get_incident_service),
) -> Dict[str, Any]:
    """
    Bridge integration: queries active external road disruptions from Module 2 (Road Intelligence)
    and synchronizes them into the authoritative Incident Management lifecycle with deduplication.
    """
    active_road_incidents = await road_service.get_active_incidents_for_impact()
    created_count = 0
    updated_count = 0

    for item in active_road_incidents:
        create_payload = IncidentCreate(
            incident_type=IncidentType(item.incident_type.value),
            severity=IncidentSeverity(item.severity.value),
            title=f"{item.incident_type.value.replace('_', ' ').title()} on {', '.join(item.affected_road_segment) or 'Corridor'}",
            description=item.description,
            latitude=item.geometry.coordinates[1]
            if item.geometry.geometry_type == "Point"
            else item.geometry.coordinates[0][1],
            longitude=item.geometry.coordinates[0]
            if item.geometry.geometry_type == "Point"
            else item.geometry.coordinates[0][0],
            location=item.geometry.model_dump(),
            affected_roads=item.affected_road_segment,
            source=item.source,
            provider_incident_id=item.provider_incident_id,
            delay_seconds=item.delay_seconds,
            source_data={"freshness": item.data_freshness.isoformat()},
        )
        _, is_new = await incident_service.upsert_from_provider(
            create_payload, actor="road-intelligence-bridge"
        )
        if is_new:
            created_count += 1
        else:
            updated_count += 1

    return {
        "status": "success",
        "synced_active_incidents": len(active_road_incidents),
        "newly_created": created_count,
        "updated": updated_count,
    }


@router.post(
    "/{incident_id}/orchestrate",
    response_model=Dict[str, Any],
    summary="Trigger End-to-End Impact, Routing, Action & Verification Orchestration",
)
async def orchestrate_incident_endpoint(
    incident_id: uuid.UUID,
    service: IncidentService = Depends(get_incident_service),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Runs Fleet Impact -> TomTom Alternatives -> Action Engine -> Verification for an incident."""
    incident = await service.get_incident(incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found.",
        )

    from app.modules.actions.repository import SQLAlchemyActionRepository
    from app.modules.fleet.repository import SQLAlchemyFleetRepository
    from app.modules.incidents.orchestrator import IncidentResponseOrchestrator
    from app.modules.routing.repository import SQLAlchemyRouteRepository
    from app.modules.verification.repository import SQLAlchemyVerificationRepository

    orchestrator = IncidentResponseOrchestrator(
        fleet_repo=SQLAlchemyFleetRepository(db),
        route_repo=SQLAlchemyRouteRepository(db),
        action_repo=SQLAlchemyActionRepository(db),
        verification_repo=SQLAlchemyVerificationRepository(db),
    )
    return await orchestrator.orchestrate_incident(incident)
