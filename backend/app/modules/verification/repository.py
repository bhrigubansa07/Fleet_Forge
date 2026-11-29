import asyncio
import logging
import uuid
from abc import ABC, abstractmethod
from typing import Dict, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.verification.models import ActionVerification

logger = logging.getLogger("fleetforge.verification.repository")


class VerificationRepositoryInterface(ABC):
    """Abstract interface for storing action verification audit records."""

    @abstractmethod
    async def save(self, verification: ActionVerification) -> ActionVerification:
        pass

    @abstractmethod
    async def update(self, verification: ActionVerification) -> ActionVerification:
        pass

    @abstractmethod
    async def get_by_id(
        self, verification_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        pass

    @abstractmethod
    async def get_by_action_id(
        self, action_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        pass

    @abstractmethod
    async def list_for_vehicle(self, vehicle_id: str) -> List[ActionVerification]:
        pass


class SQLAlchemyVerificationRepository(VerificationRepositoryInterface):
    """SQLAlchemy 2.0 PostgreSQL / Supabase async verification repository."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def save(self, verification: ActionVerification) -> ActionVerification:
        self.session.add(verification)
        await self.session.flush()
        return verification

    async def update(self, verification: ActionVerification) -> ActionVerification:
        merged = await self.session.merge(verification)
        await self.session.flush()
        return merged

    async def get_by_id(
        self, verification_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        stmt = select(ActionVerification).where(
            ActionVerification.id == verification_id
        )
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_by_action_id(
        self, action_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        stmt = (
            select(ActionVerification)
            .where(ActionVerification.action_id == action_id)
            .order_by(ActionVerification.created_at.desc())
            .limit(1)
        )
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_for_vehicle(self, vehicle_id: str) -> List[ActionVerification]:
        stmt = (
            select(ActionVerification)
            .where(ActionVerification.vehicle_id == vehicle_id)
            .order_by(ActionVerification.created_at.desc())
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())


class InMemoryVerificationRepository(VerificationRepositoryInterface):
    """Thread-safe in-memory verification repository for test suites."""

    def __init__(self):
        self._verifications: Dict[uuid.UUID, ActionVerification] = {}
        self._lock = asyncio.Lock()

    async def save(self, verification: ActionVerification) -> ActionVerification:
        async with self._lock:
            self._verifications[verification.id] = verification
            return verification

    async def update(self, verification: ActionVerification) -> ActionVerification:
        async with self._lock:
            self._verifications[verification.id] = verification
            return verification

    async def get_by_id(
        self, verification_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        async with self._lock:
            return self._verifications.get(verification_id)

    async def get_by_action_id(
        self, action_id: uuid.UUID
    ) -> Optional[ActionVerification]:
        async with self._lock:
            matches = [
                v for v in self._verifications.values() if v.action_id == action_id
            ]
            if not matches:
                return None
            matches.sort(key=lambda v: v.created_at, reverse=True)
            return matches[0]

    async def list_for_vehicle(self, vehicle_id: str) -> List[ActionVerification]:
        async with self._lock:
            matches = [
                v for v in self._verifications.values() if v.vehicle_id == vehicle_id
            ]
            matches.sort(key=lambda v: v.created_at, reverse=True)
            return matches
