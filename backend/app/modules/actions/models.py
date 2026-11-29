import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Index,
    JSON,
    String,
    Text,
    Uuid,
)
from app.core.database import Base


class Action(Base):
    """
    Simulated operational vehicle action and governance record.
    Tracks proposal, human-in-the-loop approval, dispatch, acknowledgement, and verification.
    """

    __tablename__ = "actions"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    vehicle_id = Column(String(50), nullable=False, index=True)
    incident_id = Column(Uuid, nullable=True, index=True)
    shipment_id = Column(String(100), nullable=True, index=True)
    proposal_id = Column(Uuid, nullable=True)
    action_type = Column(String(50), nullable=False)
    status = Column(String(30), nullable=False, default="PROPOSED", index=True)
    autonomy_level = Column(String(20), nullable=False, default="LEVEL_1")
    approval_required = Column(Boolean, nullable=False, default=True)
    execution_mode = Column(String(30), nullable=False, default="SIMULATED")
    reason = Column(Text, nullable=False)
    policy_applied = Column(String(100), nullable=False)
    payload = Column(JSON, nullable=False, default=dict)
    approved_by = Column(String(100), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    dispatched_at = Column(DateTime(timezone=True), nullable=True)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    failure_details = Column(Text, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    __table_args__ = (
        Index("idx_actions_vehicle_status", "vehicle_id", "status"),
        Index("idx_actions_incident_status", "incident_id", "status"),
        Index("idx_actions_created", "created_at"),
    )
