import logging
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.actions.router import get_action_service
from app.modules.actions.service import ActionService
from app.modules.fleet.router import get_fleet_repository
from app.modules.routing.router import get_route_intelligence_service
from app.modules.routing.service import RouteIntelligenceService
from app.modules.verification.models import ActionVerification
from app.modules.verification.repository import (
    InMemoryVerificationRepository,
    SQLAlchemyVerificationRepository,
    VerificationRepositoryInterface,
)
from app.modules.verification.schemas import (
    ActionVerificationRead,
    ActionVerificationRequest,
)
from app.modules.verification.service import VerificationService

logger = logging.getLogger("fleetforge.verification.router")

router = APIRouter(prefix="/verification", tags=["Verification Engine"])

_in_memory_repo = InMemoryVerificationRepository()
_service_instance = VerificationService(repository=_in_memory_repo)


def get_verification_repository(
    db: AsyncSession = Depends(get_db),
) -> VerificationRepositoryInterface:
    """Dependency provider yielding persistent SQLAlchemy verification repository."""
    return SQLAlchemyVerificationRepository(db)


def get_verification_service(
    repo: VerificationRepositoryInterface = Depends(get_verification_repository),
    action_service: ActionService = Depends(get_action_service),
    route_service: RouteIntelligenceService = Depends(get_route_intelligence_service),
    fleet_repo=Depends(get_fleet_repository),
) -> VerificationService:
    return VerificationService(
        repository=repo,
        action_service=action_service,
        route_service=route_service,
        fleet_repo=fleet_repo,
    )


@router.post(
    "/verify/{action_id:uuid}",
    response_model=ActionVerificationRead,
    summary="Execute Closed-Loop Verification for an Action",
)
async def verify_simulated_action(
    action_id: uuid.UUID,
    req: ActionVerificationRequest = ActionVerificationRequest(),
    service: VerificationService = Depends(get_verification_service),
) -> ActionVerificationRead:
    """
    Audits actual observed simulated state against the expected operational outcome.
    Never marks verified without auditable evidence.
    """
    try:
        verification = await service.verify_action(action_id=action_id, req=req)
        return ActionVerificationRead.model_validate(verification)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.get(
    "/actions/{action_id:uuid}",
    response_model=ActionVerificationRead,
    summary="Get Verification Record for an Action",
)
async def get_verification_for_action(
    action_id: uuid.UUID,
    service: VerificationService = Depends(get_verification_service),
) -> ActionVerificationRead:
    """Retrieves the verification audit log for a specific action."""
    ver = await service.get_verification_by_action(action_id)
    if not ver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Verification record for action '{action_id}' not found.",
        )
    return ActionVerificationRead.model_validate(ver)


@router.get(
    "/vehicles/{vehicle_id}",
    response_model=List[ActionVerificationRead],
    summary="List Verification Records for Vehicle",
)
async def list_vehicle_verifications(
    vehicle_id: str,
    service: VerificationService = Depends(get_verification_service),
) -> List[ActionVerificationRead]:
    """Retrieves all verification audit logs for a specific vehicle."""
    records = await service.list_verifications_for_vehicle(vehicle_id)
    return [ActionVerificationRead.model_validate(r) for r in records]
