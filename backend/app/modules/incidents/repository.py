import asyncio
import logging
import uuid
from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.fleet.models import Vehicle
from app.modules.incidents.models import Incident, IncidentTimeline

logger = logging.getLogger("fleetforge.incidents.repository")


class IncidentRepositoryInterface(ABC):
    """Abstract contract for incident storage and lifecycle auditing."""

    @abstractmethod
    async def save(self, incident: Incident) -> Incident:
        pass

    @abstractmethod
    async def update(self, incident: Incident) -> Incident:
        pass

    @abstractmethod
    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[Incident]:
        pass

    @abstractmethod
    async def get_by_source_and_provider_id(
        self, source: str, provider_incident_id: str
    ) -> Optional[Incident]:
        pass

    @abstractmethod
    async def list(
        self,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        incident_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Incident], int]:
        pass

    @abstractmethod
    async def add_timeline_entry(
        self, entry: IncidentTimeline
    ) -> IncidentTimeline:
        pass

    @abstractmethod
    async def get_timeline(
        self, incident_id: uuid.UUID
    ) -> List[IncidentTimeline]:
        pass

    @abstractmethod
    async def count_active(self) -> int:
        pass

    @abstractmethod
    async def get_by_event_id(self, event_id: uuid.UUID) -> Optional[Incident]:
        pass

    @abstractmethod
    async def get_overview_stats(self) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def get_vehicles_by_ids(self, vehicle_ids: List[str]) -> Dict[str, Vehicle]:
        pass


class SQLAlchemyIncidentRepository(IncidentRepositoryInterface):
    """SQLAlchemy 2.0 asynchronous PostgreSQL / Supabase repository."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def save(self, incident: Incident) -> Incident:
        self.session.add(incident)
        await self.session.flush()
        return incident

    async def update(self, incident: Incident) -> Incident:
        merged = await self.session.merge(incident)
        await self.session.flush()
        return merged

    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[Incident]:
        stmt = (
            select(Incident)
            .options(selectinload(Incident.timeline_entries))
            .where(Incident.id == incident_id)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_source_and_provider_id(
        self, source: str, provider_incident_id: str
    ) -> Optional[Incident]:
        stmt = select(Incident).where(
            Incident.source == source,
            Incident.provider_incident_id == provider_incident_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list(
        self,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        incident_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Incident], int]:
        query = select(Incident)
        count_query = select(func.count(Incident.id))

        if status:
            query = query.where(Incident.status == status)
            count_query = count_query.where(Incident.status == status)
        if severity:
            query = query.where(Incident.severity == severity)
            count_query = count_query.where(Incident.severity == severity)
        if incident_type:
            query = query.where(Incident.incident_type == incident_type)
            count_query = count_query.where(Incident.incident_type == incident_type)

        query = query.order_by(Incident.created_at.desc()).limit(limit).offset(offset)

        items_res = await self.session.execute(query)
        count_res = await self.session.execute(count_query)

        items = list(items_res.scalars().all())
        total = count_res.scalar_one()
        return items, total

    async def add_timeline_entry(
        self, entry: IncidentTimeline
    ) -> IncidentTimeline:
        self.session.add(entry)
        await self.session.flush()
        return entry

    async def get_timeline(
        self, incident_id: uuid.UUID
    ) -> List[IncidentTimeline]:
        stmt = (
            select(IncidentTimeline)
            .where(IncidentTimeline.incident_id == incident_id)
            .order_by(IncidentTimeline.created_at.asc())
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def count_active(self) -> int:
        stmt = select(func.count(Incident.id)).where(
            Incident.status.in_(["ACTIVE", "INVESTIGATING", "ACKNOWLEDGED"])
        )
        res = await self.session.execute(stmt)
        return res.scalar_one()

    async def get_by_event_id(self, event_id: uuid.UUID) -> Optional[Incident]:
        stmt = select(Incident).where(
            or_(Incident.event_id == event_id, Incident.cleared_event_id == event_id)
        )
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_overview_stats(self) -> Dict[str, Any]:
        counts_stmt = select(
            func.count(Incident.id).label("total"),
            func.count(Incident.id).filter(
                Incident.status.in_(["ACTIVE", "INVESTIGATING", "ACKNOWLEDGED"])
            ).label("active"),
            func.count(Incident.id).filter(Incident.status == "CLEARED").label("cleared"),
            func.count(Incident.id).filter(Incident.severity == "CRITICAL").label("critical"),
            func.count(Incident.id).filter(Incident.severity == "HIGH").label("high"),
        )
        counts_row = (await self.session.execute(counts_stmt)).one()

        type_rows = (
            await self.session.execute(
                select(Incident.incident_type, func.count(Incident.id)).group_by(
                    Incident.incident_type
                )
            )
        ).all()
        sev_rows = (
            await self.session.execute(
                select(Incident.severity, func.count(Incident.id)).group_by(
                    Incident.severity
                )
            )
        ).all()

        return {
            "total_incidents": int(counts_row.total or 0),
            "active_incidents": int(counts_row.active or 0),
            "cleared_incidents": int(counts_row.cleared or 0),
            "critical_incidents": int(counts_row.critical or 0),
            "high_severity_incidents": int(counts_row.high or 0),
            "by_incident_type": {str(k): int(v) for k, v in type_rows},
            "by_severity": {str(k): int(v) for k, v in sev_rows},
        }

    async def get_vehicles_by_ids(self, vehicle_ids: List[str]) -> Dict[str, Vehicle]:
        if not vehicle_ids:
            return {}
        unique_ids = list({vid for vid in vehicle_ids if vid})
        if not unique_ids:
            return {}
        stmt = select(Vehicle).where(Vehicle.vehicle_id.in_(unique_ids))
        res = await self.session.execute(stmt)
        return {v.vehicle_id: v for v in res.scalars().all()}


class InMemoryIncidentRepository(IncidentRepositoryInterface):
    """
    In-memory incident repository with concurrency protection.
    Used for unit testing, decoupled mock execution, and zero-dependency testing.
    """

    def __init__(self, vehicles: Optional[Dict[str, Vehicle]] = None):
        self._incidents: dict[uuid.UUID, Incident] = {}
        self._timeline: dict[uuid.UUID, List[IncidentTimeline]] = {}
        self._vehicles: dict[str, Vehicle] = vehicles if vehicles is not None else {}
        self._lock = asyncio.Lock()

    async def save(self, incident: Incident) -> Incident:
        async with self._lock:
            self._incidents[incident.id] = incident
            if incident.id not in self._timeline:
                self._timeline[incident.id] = []
            return incident

    async def update(self, incident: Incident) -> Incident:
        async with self._lock:
            self._incidents[incident.id] = incident
            return incident

    async def get_by_id(self, incident_id: uuid.UUID) -> Optional[Incident]:
        async with self._lock:
            return self._incidents.get(incident_id)

    async def get_by_source_and_provider_id(
        self, source: str, provider_incident_id: str
    ) -> Optional[Incident]:
        async with self._lock:
            for inc in self._incidents.values():
                if (
                    inc.source == source
                    and inc.provider_incident_id == provider_incident_id
                ):
                    return inc
            return None

    async def list(
        self,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        incident_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Incident], int]:
        async with self._lock:
            filtered = list(self._incidents.values())
            if status:
                filtered = [x for x in filtered if x.status == status]
            if severity:
                filtered = [x for x in filtered if x.severity == severity]
            if incident_type:
                filtered = [x for x in filtered if x.incident_type == incident_type]

            filtered.sort(key=lambda x: x.created_at, reverse=True)
            total = len(filtered)
            paged = filtered[offset : offset + limit]
            return paged, total

    async def add_timeline_entry(
        self, entry: IncidentTimeline
    ) -> IncidentTimeline:
        async with self._lock:
            if entry.incident_id not in self._timeline:
                self._timeline[entry.incident_id] = []
            self._timeline[entry.incident_id].append(entry)
            return entry

    async def get_timeline(
        self, incident_id: uuid.UUID
    ) -> List[IncidentTimeline]:
        async with self._lock:
            entries = list(self._timeline.get(incident_id, []))
            entries.sort(key=lambda x: x.created_at)
            return entries

    async def count_active(self) -> int:
        async with self._lock:
            return sum(
                1
                for inc in self._incidents.values()
                if inc.status in ["ACTIVE", "INVESTIGATING", "ACKNOWLEDGED"]
            )

    async def get_by_event_id(self, event_id: uuid.UUID) -> Optional[Incident]:
        async with self._lock:
            for inc in self._incidents.values():
                if inc.event_id == event_id or inc.cleared_event_id == event_id:
                    return inc
            return None

    async def get_overview_stats(self) -> Dict[str, Any]:
        async with self._lock:
            items = list(self._incidents.values())
            by_type: Dict[str, int] = {}
            by_sev: Dict[str, int] = {}
            for inc in items:
                by_type[inc.incident_type] = by_type.get(inc.incident_type, 0) + 1
                by_sev[inc.severity] = by_sev.get(inc.severity, 0) + 1
            return {
                "total_incidents": len(items),
                "active_incidents": sum(
                    1 for i in items if i.status in ["ACTIVE", "INVESTIGATING", "ACKNOWLEDGED"]
                ),
                "cleared_incidents": sum(1 for i in items if i.status == "CLEARED"),
                "critical_incidents": sum(1 for i in items if i.severity == "CRITICAL"),
                "high_severity_incidents": sum(1 for i in items if i.severity == "HIGH"),
                "by_incident_type": by_type,
                "by_severity": by_sev,
            }

    async def get_vehicles_by_ids(self, vehicle_ids: List[str]) -> Dict[str, Vehicle]:
        async with self._lock:
            return {
                vid: self._vehicles[vid]
                for vid in vehicle_ids
                if vid in self._vehicles
            }
