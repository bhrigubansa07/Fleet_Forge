"""
Module 8: Verification Engine (app.modules.verification)
Closed-loop auditable verification of dispatched simulated vehicle commands.
"""

from app.modules.verification.models import ActionVerification
from app.modules.verification.schemas import (
    VerificationStatus,
    ActionVerificationRead,
    ActionVerificationRequest,
)
from app.modules.verification.repository import (
    VerificationRepositoryInterface,
    SQLAlchemyVerificationRepository,
    InMemoryVerificationRepository,
)
from app.modules.verification.service import VerificationService
from app.modules.verification.router import router

__all__ = [
    "ActionVerification",
    "VerificationStatus",
    "ActionVerificationRead",
    "ActionVerificationRequest",
    "VerificationRepositoryInterface",
    "SQLAlchemyVerificationRepository",
    "InMemoryVerificationRepository",
    "VerificationService",
    "router",
]
