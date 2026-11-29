import logging
import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.actions.models import Action
from app.modules.actions.policies import ActionType, AutonomyLevel
from app.modules.fleet.router import get_fleet_repository
from app.modules.routing.router import get_route_intelligence_service
from app.modules.actions.repository import (
    ActionRepositoryInterface,
    InMemoryActionRepository,
    SQLAlchemyActionRepository,
)
from app.modules.actions.schemas import (
    ActionAcknowledgeRequest,
    ActionApproveRequest,
    ActionCancelRequest,
    ActionCreate,
    ActionDispatchRequest,
    ActionListResponse,
    ActionRead,
    ActionRejectRequest,
    ActionStatus,
)
from app.modules.actions.service import ActionService
from app.modules.road_intelligence.events import default_event_publisher

logger = logging.getLogger("fleetforge.actions.router")

router = APIRouter(prefix="/actions", tags=["Autonomous Action Engine"])

_in_memory_repo = InMemoryActionRepository()
_service_instance = ActionService(
    repository=_in_memory_repo, publisher=default_event_publisher
)


def get_action_repository(
    db: AsyncSession = Depends(get_db),
) -> ActionRepositoryInterface:
    """Dependency provider yielding persistent SQLAlchemy action repository."""
    return SQLAlchemyActionRepository(db)


def get_action_service(
    repo: ActionRepositoryInterface = Depends(get_action_repository),
    route_service=Depends(get_route_intelligence_service),
    fleet_repo=Depends(get_fleet_repository),
) -> ActionService:
    return ActionService(
        repository=repo,
        publisher=default_event_publisher,
        route_service=route_service,
        fleet_repo=fleet_repo,
    )


@router.post(
    "",
    response_model=ActionRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a Governed Simulated Operational Action",
)
async def create_action(
    data: ActionCreate,
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """Registers a new simulated action proposal."""
    action = await service.create_action(data)
    return ActionRead.model_validate(action)


@router.get(
    "",
    response_model=ActionListResponse,
    summary="List Actions with Filters and Pagination",
)
async def list_actions(
    vehicle_id: Optional[str] = None,
    incident_id: Optional[uuid.UUID] = None,
    action_status: Optional[ActionStatus] = Query(None, alias="status"),
    action_type: Optional[ActionType] = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: ActionService = Depends(get_action_service),
) -> ActionListResponse:
    """Retrieves paginated operational action proposals and dispatch records."""
    items, total = await service.list_actions(
        vehicle_id=vehicle_id,
        incident_id=incident_id,
        status=action_status.value if action_status else None,
        action_type=action_type.value if action_type else None,
        limit=limit,
        offset=offset,
    )
    return ActionListResponse(
        items=[ActionRead.model_validate(a) for a in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{action_id:uuid}",
    response_model=ActionRead,
    summary="Get Detailed Action Record",
)
async def get_action_by_id(
    action_id: uuid.UUID,
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """Retrieves an action by its unique identifier."""
    action = await service.get_action(action_id)
    if not action:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Action '{action_id}' not found.",
        )
    return ActionRead.model_validate(action)


@router.post(
    "/{action_id:uuid}/approve",
    response_model=ActionRead,
    summary="Approve Action Proposal (Human-in-the-Loop Gate)",
)
async def approve_action(
    action_id: uuid.UUID,
    req: ActionApproveRequest = ActionApproveRequest(),
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """Approves an action, moving it from PROPOSED/PENDING_APPROVAL to APPROVED."""
    try:
        approved = await service.approve_action(action_id, approved_by=req.approved_by)
        if not approved:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Action '{action_id}' not found.",
            )
        return ActionRead.model_validate(approved)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/{action_id:uuid}/reject",
    response_model=ActionRead,
    summary="Reject Action Proposal",
)
async def reject_action(
    action_id: uuid.UUID,
    req: ActionRejectRequest,
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """Rejects an action proposal with reason logging."""
    rejected = await service.reject_action(
        action_id, reason=req.reason, rejected_by=req.rejected_by
    )
    if not rejected:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Action '{action_id}' not found.",
        )
    return ActionRead.model_validate(rejected)


@router.post(
    "/{action_id:uuid}/cancel",
    response_model=ActionRead,
    summary="Cancel Action Proposal",
)
async def cancel_action(
    action_id: uuid.UUID,
    req: ActionCancelRequest,
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """Cancels an action proposal."""
    cancelled = await service.cancel_action(
        action_id, reason=req.reason, cancelled_by=req.cancelled_by
    )
    if not cancelled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Action '{action_id}' not found.",
        )
    return ActionRead.model_validate(cancelled)


@router.post(
    "/{action_id:uuid}/dispatch",
    response_model=ActionRead,
    summary="Dispatch Approved Action to Simulated Vehicle Edge",
)
async def dispatch_action(
    action_id: uuid.UUID,
    req: ActionDispatchRequest = ActionDispatchRequest(),
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """
    Dispatches an approved action to the simulated edge execution queue.
    Guarantees state is APPROVED prior to dispatch.
    """
    try:
        dispatched = await service.dispatch_action(
            action_id, dispatched_by=req.dispatched_by
        )
        if not dispatched:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Action '{action_id}' not found.",
            )
        return ActionRead.model_validate(dispatched)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/{action_id:uuid}/acknowledge",
    response_model=ActionRead,
    summary="Acknowledge Receipt from Simulated Vehicle Edge",
)
async def acknowledge_action(
    action_id: uuid.UUID,
    req: ActionAcknowledgeRequest = ActionAcknowledgeRequest(),
    service: ActionService = Depends(get_action_service),
) -> ActionRead:
    """
    Records receipt and edge execution acknowledgement from the simulated vehicle.
    Guarantees state is DISPATCHED prior to acknowledgement.
    """
    try:
        ack = await service.acknowledge_action(
            action_id, acknowledged_by=req.acknowledged_by
        )
        if not ack:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Action '{action_id}' not found.",
            )
        return ActionRead.model_validate(ack)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
