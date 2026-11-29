import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class VerificationStatus(str, Enum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    FAILED = "FAILED"
    TIMEOUT = "TIMEOUT"


class ActionVerificationRead(BaseModel):
    id: uuid.UUID
    action_id: uuid.UUID
    vehicle_id: str
    action_type: str
    status: VerificationStatus
    expected_outcome: str
    observed_state: Dict[str, Any]
    evidence: Dict[str, Any]
    failure_reason: Optional[str] = None
    retry_count: int = 0
    verified_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ActionVerificationRequest(BaseModel):
    observed_vehicle_status: Optional[str] = None
    observed_speed_kmh: Optional[float] = None
    observed_active_route_id: Optional[uuid.UUID] = None
    notification_confirmed: Optional[bool] = None
