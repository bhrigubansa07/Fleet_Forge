import asyncio
import logging
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.actions.models import Action

logger = logging.getLogger("fleetforge.actions.repository")


class ActionRepositoryInterface(ABC):
    """Abstract interface for simulated action persistence."""

    @abstractmethod
    async def save(self, action: Action) -> Action:
        pass

    @abstractmethod
    async def update(self, action: Action) -> Action:
        pass

    @abstractmethod
    async def get_by_id(self, action_id: uuid.UUID) -> Optional[Action]:
        pass

    @abstractmethod
    async def list_actions(
        self,
        vehicle_id: Optional[str] = None,
        incident_id: Optional[uuid.UUID] = None,
        status: Optional[str] = None,
        action_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Action], int]:
        pass

    @abstractmethod
    async def count_by_status(self, status: str) -> int:
        pass

    @abstractmethod
    async def get_action_counts(self) -> Dict[str, int]:
        pass


class SQLAlchemyActionRepository(ActionRepositoryInterface):
    """SQLAlchemy 2.0 asynchronous PostgreSQL / Supabase action repository."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def save(self, action: Action) -> Action:
        self.session.add(action)
        await self.session.flush()
        return action

    async def update(self, action: Action) -> Action:
        merged = await self.session.merge(action)
        await self.session.flush()
        return merged

    async def get_by_id(self, action_id: uuid.UUID) -> Optional[Action]:
        stmt = select(Action).where(Action.id == action_id)
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_actions(
        self,
        vehicle_id: Optional[str] = None,
        incident_id: Optional[uuid.UUID] = None,
        status: Optional[str] = None,
        action_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Action], int]:
        query = select(Action)
        count_query = select(func.count(Action.id))

        if vehicle_id:
            query = query.where(Action.vehicle_id == vehicle_id)
            count_query = count_query.where(Action.vehicle_id == vehicle_id)
        if incident_id:
            query = query.where(Action.incident_id == incident_id)
            count_query = count_query.where(Action.incident_id == incident_id)
        if status:
            query = query.where(Action.status == status)
            count_query = count_query.where(Action.status == status)
        if action_type:
            query = query.where(Action.action_type == action_type)
            count_query = count_query.where(Action.action_type == action_type)

        query = query.order_by(Action.created_at.desc()).limit(limit).offset(offset)

        items_res = await self.session.execute(query)
        count_res = await self.session.execute(count_query)

        items = list(items_res.scalars().all())
        total = count_res.scalar_one()
        return items, total

    async def count_by_status(self, status: str) -> int:
        stmt = select(func.count(Action.id)).where(Action.status == status)
        res = await self.session.execute(stmt)
        return res.scalar_one()

    async def get_action_counts(self) -> Dict[str, int]:
        stmt = select(
            func.count(Action.id).label("total"),
            func.count(Action.id).filter(Action.status == "PROPOSED").label("proposed"),
            func.count(Action.id).filter(Action.status == "APPROVED").label("approved"),
            func.count(Action.id).filter(Action.status == "DISPATCHED").label("dispatched"),
            func.count(Action.id).filter(Action.status == "VERIFIED").label("verified"),
            func.count(Action.id).filter(Action.status == "FAILED").label("failed"),
            func.count(Action.id).filter(Action.status == "REJECTED").label("rejected"),
        )
        row = (await self.session.execute(stmt)).one()
        return {
            "total": int(row.total or 0),
            "proposed": int(row.proposed or 0),
            "approved": int(row.approved or 0),
            "dispatched": int(row.dispatched or 0),
            "verified": int(row.verified or 0),
            "failed": int(row.failed or 0),
            "rejected": int(row.rejected or 0),
        }


class InMemoryActionRepository(ActionRepositoryInterface):
    """Thread-safe in-memory action repository for tests and local mocks."""

    def __init__(self):
        self._actions: Dict[uuid.UUID, Action] = {}
        self._lock = asyncio.Lock()

    async def save(self, action: Action) -> Action:
        async with self._lock:
            now = datetime.now(timezone.utc)
            if action.created_at is None:
                action.created_at = now
            if action.updated_at is None:
                action.updated_at = now
            self._actions[action.id] = action
            return action

    async def update(self, action: Action) -> Action:
        async with self._lock:
            if action.updated_at is None:
                action.updated_at = datetime.now(timezone.utc)
            self._actions[action.id] = action
            return action

    async def get_by_id(self, action_id: uuid.UUID) -> Optional[Action]:
        async with self._lock:
            return self._actions.get(action_id)

    async def list_actions(
        self,
        vehicle_id: Optional[str] = None,
        incident_id: Optional[uuid.UUID] = None,
        status: Optional[str] = None,
        action_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Action], int]:
        async with self._lock:
            filtered = list(self._actions.values())
            if vehicle_id:
                filtered = [a for a in filtered if a.vehicle_id == vehicle_id]
            if incident_id:
                filtered = [a for a in filtered if a.incident_id == incident_id]
            if status:
                filtered = [a for a in filtered if a.status == status]
            if action_type:
                filtered = [a for a in filtered if a.action_type == action_type]

            filtered.sort(
                key=lambda a: a.created_at
                if a.created_at is not None
                else datetime.min.replace(tzinfo=timezone.utc),
                reverse=True,
            )
            total = len(filtered)
            paged = filtered[offset : offset + limit]
            return paged, total

    async def count_by_status(self, status: str) -> int:
        async with self._lock:
            return sum(1 for a in self._actions.values() if a.status == status)

    async def get_action_counts(self) -> Dict[str, int]:
        async with self._lock:
            actions = list(self._actions.values())
            return {
                "total": len(actions),
                "proposed": sum(1 for a in actions if a.status == "PROPOSED"),
                "approved": sum(1 for a in actions if a.status == "APPROVED"),
                "dispatched": sum(1 for a in actions if a.status == "DISPATCHED"),
                "verified": sum(1 for a in actions if a.status == "VERIFIED"),
                "failed": sum(1 for a in actions if a.status == "FAILED"),
                "rejected": sum(1 for a in actions if a.status == "REJECTED"),
            }
