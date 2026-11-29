import logging
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set, Tuple
from sqlalchemy import select, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.road_intelligence.models import RoadIncident
from app.modules.road_intelligence.schemas import (
    FleetForgeIncidentType,
    IncidentSeverity,
    RoadIncidentStatus,
)

logger = logging.getLogger("fleetforge.road_intelligence.repository")


class RoadIncidentRepositoryInterface(ABC):
    """Abstract interface defining road traffic incident persistence contract."""

    @abstractmethod
    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[RoadIncident]:
        """Fetch incident by internal primary key."""
        pass

    @abstractmethod
    async def get_by_provider_id(
        self, provider: str, provider_incident_id: str
    ) -> Optional[RoadIncident]:
        """Fetch incident by provider and external incident ID for deduplication."""
        pass

    @abstractmethod
    async def list_active(
        self,
        incident_type: Optional[FleetForgeIncidentType] = None,
        severity: Optional[IncidentSeverity] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        """Query active incidents with optional type and severity filtering."""
        pass

    @abstractmethod
    async def list_all(
        self,
        status: Optional[RoadIncidentStatus] = None,
        incident_type: Optional[FleetForgeIncidentType] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        """List all incidents with optional filtering."""
        pass

    @abstractmethod
    async def save(self, incident: RoadIncident) -> RoadIncident:
        """Persist a new road incident."""
        pass

    @abstractmethod
    async def update(self, incident: RoadIncident) -> RoadIncident:
        """Update an existing road incident."""
        pass

    @abstractmethod
    async def get_active_provider_ids(self, provider: str) -> Set[str]:
        """Retrieve all currently active provider_incident_ids for a given provider."""
        pass

    @abstractmethod
    async def mark_missed_or_resolved(
        self, provider: str, seen_provider_ids: Set[str], grace_cycles: int = 2
    ) -> List[RoadIncident]:
        """
        Increments missed_poll_cycles for incidents not present in the current poll.
        Marks incidents as RESOLVED once missed cycles >= grace_cycles.
        Returns the list of newly resolved/cleared incidents.
        """
        pass

    @abstractmethod
    async def count_active(self) -> int:
        """Return the count of currently active incidents."""
        pass

    @abstractmethod
    async def count_total(self) -> int:
        """Return the total count of incidents recorded."""
        pass


class InMemoryRoadIncidentRepository(RoadIncidentRepositoryInterface):
    """
    In-memory incident repository for test execution, development,
    and single-instance operation when database is unconfigured.
    """

    def __init__(self):
        self._incidents: Dict[uuid.UUID, RoadIncident] = {}
        # Composite index: (provider, provider_incident_id) -> uuid.UUID
        self._provider_index: Dict[Tuple[str, str], uuid.UUID] = {}

    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[RoadIncident]:
        return self._incidents.get(incident_id)

    async def get_by_provider_id(
        self, provider: str, provider_incident_id: str
    ) -> Optional[RoadIncident]:
        inc_id = self._provider_index.get((provider, provider_incident_id))
        if inc_id:
            return self._incidents.get(inc_id)
        return None

    async def list_active(
        self,
        incident_type: Optional[FleetForgeIncidentType] = None,
        severity: Optional[IncidentSeverity] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        active = [
            inc for inc in self._incidents.values()
            if inc.status == RoadIncidentStatus.ACTIVE.value
        ]
        if incident_type:
            active = [inc for inc in active if inc.incident_type == incident_type.value]
        if severity:
            active = [inc for inc in active if inc.severity == severity.value]

        active.sort(key=lambda x: x.data_freshness, reverse=True)
        total = len(active)
        return active[offset : offset + limit], total

    async def list_all(
        self,
        status: Optional[RoadIncidentStatus] = None,
        incident_type: Optional[FleetForgeIncidentType] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        items = list(self._incidents.values())
        if status:
            items = [inc for inc in items if inc.status == status.value]
        if incident_type:
            items = [inc for inc in items if inc.incident_type == incident_type.value]

        items.sort(key=lambda x: x.data_freshness, reverse=True)
        total = len(items)
        return items[offset : offset + limit], total

    async def save(self, incident: RoadIncident) -> RoadIncident:
        if not incident.id:
            incident.id = uuid.uuid4()
        now = datetime.now(timezone.utc)
        if not incident.created_at:
            incident.created_at = now
        incident.updated_at = now

        self._incidents[incident.id] = incident
        self._provider_index[(incident.provider, incident.provider_incident_id)] = incident.id
        return incident

    async def update(self, incident: RoadIncident) -> RoadIncident:
        incident.updated_at = datetime.now(timezone.utc)
        self._incidents[incident.id] = incident
        self._provider_index[(incident.provider, incident.provider_incident_id)] = incident.id
        return incident

    async def get_active_provider_ids(self, provider: str) -> Set[str]:
        return {
            inc.provider_incident_id
            for inc in self._incidents.values()
            if inc.provider == provider and inc.status == RoadIncidentStatus.ACTIVE.value
        }

    async def mark_missed_or_resolved(
        self, provider: str, seen_provider_ids: Set[str], grace_cycles: int = 2
    ) -> List[RoadIncident]:
        cleared = []
        now = datetime.now(timezone.utc)

        for inc in self._incidents.values():
            if inc.provider != provider or inc.status != RoadIncidentStatus.ACTIVE.value:
                continue

            if inc.provider_incident_id not in seen_provider_ids:
                inc.missed_poll_cycles += 1
                if inc.missed_poll_cycles >= grace_cycles:
                    inc.status = RoadIncidentStatus.RESOLVED.value
                    inc.updated_at = now
                    cleared.append(inc)
            else:
                inc.missed_poll_cycles = 0

        return cleared

    async def count_active(self) -> int:
        return sum(1 for inc in self._incidents.values() if inc.status == RoadIncidentStatus.ACTIVE.value)

    async def count_total(self) -> int:
        return len(self._incidents)


class SQLAlchemyRoadIncidentRepository(RoadIncidentRepositoryInterface):
    """SQLAlchemy 2.0 implementation for PostgreSQL persistent storage."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[RoadIncident]:
        stmt = select(RoadIncident).where(RoadIncident.id == incident_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_provider_id(
        self, provider: str, provider_incident_id: str
    ) -> Optional[RoadIncident]:
        stmt = select(RoadIncident).where(
            and_(
                RoadIncident.provider == provider,
                RoadIncident.provider_incident_id == provider_incident_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_active(
        self,
        incident_type: Optional[FleetForgeIncidentType] = None,
        severity: Optional[IncidentSeverity] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        query = select(RoadIncident).where(RoadIncident.status == RoadIncidentStatus.ACTIVE.value)
        if incident_type:
            query = query.where(RoadIncident.incident_type == incident_type.value)
        if severity:
            query = query.where(RoadIncident.severity == severity.value)

        count_stmt = select(RoadIncident.id).where(RoadIncident.status == RoadIncidentStatus.ACTIVE.value)
        if incident_type:
            count_stmt = count_stmt.where(RoadIncident.incident_type == incident_type.value)
        if severity:
            count_stmt = count_stmt.where(RoadIncident.severity == severity.value)

        total_res = await self.session.execute(count_stmt)
        total = len(total_res.all())

        query = query.order_by(RoadIncident.data_freshness.desc()).limit(limit).offset(offset)
        result = await self.session.execute(query)
        return list(result.scalars().all()), total

    async def list_all(
        self,
        status: Optional[RoadIncidentStatus] = None,
        incident_type: Optional[FleetForgeIncidentType] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[RoadIncident], int]:
        query = select(RoadIncident)
        if status:
            query = query.where(RoadIncident.status == status.value)
        if incident_type:
            query = query.where(RoadIncident.incident_type == incident_type.value)

        count_stmt = select(RoadIncident.id)
        if status:
            count_stmt = count_stmt.where(RoadIncident.status == status.value)
        if incident_type:
            count_stmt = count_stmt.where(RoadIncident.incident_type == incident_type.value)

        total_res = await self.session.execute(count_stmt)
        total = len(total_res.all())

        query = query.order_by(RoadIncident.data_freshness.desc()).limit(limit).offset(offset)
        result = await self.session.execute(query)
        return list(result.scalars().all()), total

    async def save(self, incident: RoadIncident) -> RoadIncident:
        self.session.add(incident)
        await self.session.flush()
        await self.session.refresh(incident)
        return incident

    async def update(self, incident: RoadIncident) -> RoadIncident:
        incident.updated_at = datetime.now(timezone.utc)
        await self.session.flush()
        await self.session.refresh(incident)
        return incident

    async def get_active_provider_ids(self, provider: str) -> Set[str]:
        stmt = select(RoadIncident.provider_incident_id).where(
            and_(
                RoadIncident.provider == provider,
                RoadIncident.status == RoadIncidentStatus.ACTIVE.value,
            )
        )
        result = await self.session.execute(stmt)
        return set(result.scalars().all())

    async def mark_missed_or_resolved(
        self, provider: str, seen_provider_ids: Set[str], grace_cycles: int = 2
    ) -> List[RoadIncident]:
        stmt = select(RoadIncident).where(
            and_(
                RoadIncident.provider == provider,
                RoadIncident.status == RoadIncidentStatus.ACTIVE.value,
            )
        )
        result = await self.session.execute(stmt)
        active_incidents = result.scalars().all()

        cleared = []
        now = datetime.now(timezone.utc)
        for inc in active_incidents:
            if inc.provider_incident_id not in seen_provider_ids:
                inc.missed_poll_cycles += 1
                if inc.missed_poll_cycles >= grace_cycles:
                    inc.status = RoadIncidentStatus.RESOLVED.value
                    inc.updated_at = now
                    cleared.append(inc)
            else:
                inc.missed_poll_cycles = 0

        await self.session.flush()
        return cleared

    async def count_active(self) -> int:
        stmt = select(RoadIncident.id).where(RoadIncident.status == RoadIncidentStatus.ACTIVE.value)
        result = await self.session.execute(stmt)
        return len(result.all())

    async def count_total(self) -> int:
        stmt = select(RoadIncident.id)
        result = await self.session.execute(stmt)
        return len(result.all())

