from datetime import datetime, timezone
from typing import Dict, Any
from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.database import check_database_health

router = APIRouter(prefix="/health", tags=["Health"])


class HealthResponse(BaseModel):
    """Liveness health check response schema."""
    status: str = Field(..., description="Overall service status, e.g. ok")
    version: str = Field(..., description="Application semantic version")
    service: str = Field(..., description="Application service name")
    environment: str = Field(..., description="Active runtime environment")
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ReadinessResponse(BaseModel):
    """Readiness health check response schema."""
    status: str = Field(..., description="Readiness status (ready, ready_without_db, not_ready)")
    version: str = Field(..., description="Application semantic version")
    service: str = Field(..., description="Application service name")
    environment: str = Field(..., description="Active runtime environment")
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    database: Dict[str, Any] = Field(..., description="Database connectivity status")


@router.get(
    "",
    response_model=HealthResponse,
    summary="Liveness Health Check",
    description="Returns application status, version, and environment metadata.",
)
async def get_health() -> HealthResponse:
    """Returns application status and version."""
    return HealthResponse(
        status="ok",
        version=settings.APP_VERSION,
        service=settings.APP_NAME,
        environment=settings.ENVIRONMENT,
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    summary="Readiness Health Check",
    description="Evaluates whether the service and required dependencies are ready to serve traffic.",
)
async def get_readiness(response: Response) -> ReadinessResponse:
    """
    Evaluates backend readiness.
    If the database is configured and unhealthy, responds with HTTP 503.
    If the database is unconfigured (pre-credentials phase), responds with HTTP 200 and 'ready_without_db'.
    """
    db_health = await check_database_health()

    if db_health["status"] == "unhealthy":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        readiness_status = "not_ready"
    elif db_health["status"] == "unconfigured":
        readiness_status = "ready_without_db"
    else:
        readiness_status = "ready"

    return ReadinessResponse(
        status=readiness_status,
        version=settings.APP_VERSION,
        service=settings.APP_NAME,
        environment=settings.ENVIRONMENT,
        database=db_health,
    )
