import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    DateTime,
    Index,
    Integer,
    JSON,
    String,
    Text,
    Uuid,
)
from app.core.database import Base


class ActionVerification(Base):
    """
    Closed-loop operational verification record for dispatched simulated actions.
    Audits whether physical or operational compliance was achieved.
    """

    __tablename__ = "action_verifications"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    action_id = Column(Uuid, nullable=False, index=True)
    vehicle_id = Column(String(50), nullable=False, index=True)
    action_type = Column(String(50), nullable=False)
    status = Column(String(30), nullable=False, default="PENDING", index=True)
    expected_outcome = Column(Text, nullable=False)
    observed_state = Column(JSON, nullable=False, default=dict)
    evidence = Column(JSON, nullable=False, default=dict)
    failure_reason = Column(Text, nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    verified_at = Column(DateTime(timezone=True), nullable=True)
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
        Index("idx_verifications_vehicle_status", "vehicle_id", "status"),
        Index("idx_verifications_created", "created_at"),
    )
