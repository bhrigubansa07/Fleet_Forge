"""
Module 7: Autonomous Action Engine (app.modules.actions)
Policy-governed simulated operational decision automation,
multi-level autonomy gates, and verifiable simulated vehicle commands.
"""

from app.modules.actions.models import Action
from app.modules.actions.policies import (
    ActionType,
    AutonomyLevel,
    ActionPolicyDecision,
    ActionPolicyEngine,
)
from app.modules.actions.schemas import (
    ActionStatus,
    ActionCreate,
    ActionRead,
    ActionListResponse,
    ActionApproveRequest,
    ActionRejectRequest,
    ActionCancelRequest,
    ActionDispatchRequest,
    ActionAcknowledgeRequest,
)
from app.modules.actions.repository import (
    ActionRepositoryInterface,
    SQLAlchemyActionRepository,
    InMemoryActionRepository,
)
from app.modules.actions.service import ActionService
from app.modules.actions.router import router

__all__ = [
    "Action",
    "ActionType",
    "AutonomyLevel",
    "ActionPolicyDecision",
    "ActionPolicyEngine",
    "ActionStatus",
    "ActionCreate",
    "ActionRead",
    "ActionListResponse",
    "ActionApproveRequest",
    "ActionRejectRequest",
    "ActionCancelRequest",
    "ActionDispatchRequest",
    "ActionAcknowledgeRequest",
    "ActionRepositoryInterface",
    "SQLAlchemyActionRepository",
    "InMemoryActionRepository",
    "ActionService",
    "router",
]
