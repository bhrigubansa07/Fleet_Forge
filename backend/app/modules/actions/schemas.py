import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.modules.actions.policies import ActionType, AutonomyLevel


class ActionStatus(str, Enum):
    PROPOSED = "PROPOSED"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    DISPATCHED = "DISPATCHED"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    VERIFIED = "VERIFIED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    REJECTED = "REJECTED"


class ActionCreate(BaseModel):
    vehicle_id: str
    incident_id: Optional[uuid.UUID] = None
    shipment_id: Optional[str] = None
    proposal_id: Optional[uuid.UUID] = None
    action_type: ActionType
    autonomy_level: AutonomyLevel = AutonomyLevel.LEVEL_1
    approval_required: bool = True
    reason: str
    policy_applied: str
    payload: Dict[str, Any] = Field(default_factory=dict)
    execution_mode: str = "SIMULATED"


class ActionRead(BaseModel):
    id: uuid.UUID
    vehicle_id: str
    incident_id: Optional[uuid.UUID] = None
    shipment_id: Optional[str] = None
    proposal_id: Optional[uuid.UUID] = None
    action_type: ActionType
    status: ActionStatus
    autonomy_level: AutonomyLevel
    approval_required: bool
    execution_mode: str
    reason: str
    policy_applied: str
    payload: Dict[str, Any]
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    dispatched_at: Optional[datetime] = None
    acknowledged_at: Optional[datetime] = None
    verified_at: Optional[datetime] = None
    failure_details: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ActionApproveRequest(BaseModel):
    approved_by: str = Field(default="operator", min_length=1, max_length=100)
    notes: Optional[str] = None


class ActionRejectRequest(BaseModel):
    rejected_by: str = Field(default="operator", min_length=1, max_length=100)
    reason: str = Field(..., min_length=1)


class ActionCancelRequest(BaseModel):
    cancelled_by: str = Field(default="operator", min_length=1, max_length=100)
    reason: str = Field(..., min_length=1)


class ActionDispatchRequest(BaseModel):
    dispatched_by: str = Field(default="system", min_length=1, max_length=100)


class ActionAcknowledgeRequest(BaseModel):
    acknowledged_by: str = Field(default="simulated-vehicle-edge", min_length=1, max_length=100)
    status_notes: Optional[str] = None


class ActionListResponse(BaseModel):
    items: List[ActionRead]
    total: int
    limit: int
    offset: int
