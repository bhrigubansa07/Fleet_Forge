import asyncio
import logging
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.routing.models import PlannedRoute, RouteProposal

logger = logging.getLogger("fleetforge.routing.repository")


class RouteRepositoryInterface(ABC):
    """Abstract interface for persistent route and proposal storage."""

    @abstractmethod
    async def get_active_route(self, vehicle_id: str) -> Optional[PlannedRoute]:
        pass

    @abstractmethod
    async def save_route(self, route: PlannedRoute) -> PlannedRoute:
        pass

    @abstractmethod
    async def update_route(self, route: PlannedRoute) -> PlannedRoute:
        pass

    @abstractmethod
    async def activate_route(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        pass

    @abstractmethod
    async def activate_new_route_transactional(
        self,
        *,
        vehicle_id: str,
        shipment_id: Optional[str],
        origin: Dict[str, Any],
        destination: Dict[str, Any],
        route_coordinates: List[List[float]],
        distance_meters: float,
        estimated_duration_seconds: float,
        scheduled_departure: Optional[datetime],
        scheduled_eta: Optional[datetime],
        sla_deadline: Optional[datetime],
        source: str,
        approval_status: str = "SELECTED",
        approved_by: Optional[str] = None,
        proposal_id: Optional[uuid.UUID] = None,
    ) -> PlannedRoute:
        pass

    @abstractmethod
    async def get_route_by_id(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        pass

    @abstractmethod
    async def list_vehicle_history(self, vehicle_id: str) -> List[PlannedRoute]:
        pass

    @abstractmethod
    async def list_active_routes(self) -> List[PlannedRoute]:
        pass

    @abstractmethod
    async def deactivate_route(self, vehicle_id: str) -> None:
        pass

    @abstractmethod
    async def save_proposal(self, proposal: RouteProposal) -> RouteProposal:
        pass

    @abstractmethod
    async def get_proposal(self, proposal_id: uuid.UUID) -> Optional[RouteProposal]:
        pass

    @abstractmethod
    async def list_proposals_for_vehicle(self, vehicle_id: str) -> List[RouteProposal]:
        pass

    @abstractmethod
    async def list_all_proposals(self, limit: int = 100) -> List[RouteProposal]:
        pass

    @abstractmethod
    async def update_proposal(self, proposal: RouteProposal) -> RouteProposal:
        pass

    @abstractmethod
    async def get_vehicle_coordinates(self, vehicle_id: str) -> Optional[Tuple[float, float]]:
        pass


class SQLAlchemyRouteRepository(RouteRepositoryInterface):
    """SQLAlchemy 2.0 PostgreSQL / Supabase async route repository."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_active_route(self, vehicle_id: str) -> Optional[PlannedRoute]:
        stmt = (
            select(PlannedRoute)
            .where(
                PlannedRoute.vehicle_id == vehicle_id,
                PlannedRoute.status == "ACTIVE",
            )
            .order_by(PlannedRoute.version.desc())
            .limit(1)
        )
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def save_route(self, route: PlannedRoute) -> PlannedRoute:
        self.session.add(route)
        await self.session.flush()
        return route

    async def update_route(self, route: PlannedRoute) -> PlannedRoute:
        merged = await self.session.merge(route)
        await self.session.flush()
        return merged

    async def activate_route(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        target = await self.get_route_by_id(route_id)
        if not target:
            return None

        now_utc = datetime.now(timezone.utc)
        # Supersede any existing active routes for this vehicle
        stmt = (
            update(PlannedRoute)
            .where(
                PlannedRoute.vehicle_id == target.vehicle_id,
                PlannedRoute.status == "ACTIVE",
                PlannedRoute.id != target.id,
            )
            .values(status="SUPERSEDED", updated_at=now_utc)
        )
        await self.session.execute(stmt)

        target.status = "ACTIVE"
        target.updated_at = now_utc
        merged = await self.session.merge(target)
        await self.session.flush()
        return merged

    async def activate_new_route_transactional(
        self,
        *,
        vehicle_id: str,
        shipment_id: Optional[str],
        origin: Dict[str, Any],
        destination: Dict[str, Any],
        route_coordinates: List[List[float]],
        distance_meters: float,
        estimated_duration_seconds: float,
        scheduled_departure: Optional[datetime],
        scheduled_eta: Optional[datetime],
        sla_deadline: Optional[datetime],
        source: str,
        approval_status: str = "SELECTED",
        approved_by: Optional[str] = None,
        proposal_id: Optional[uuid.UUID] = None,
    ) -> PlannedRoute:
        now_utc = datetime.now(timezone.utc)
        # Lock active rows for this vehicle inside the current transaction to prevent race conditions / duplicate approvals
        lock_stmt = (
            select(PlannedRoute)
            .where(
                PlannedRoute.vehicle_id == vehicle_id,
                PlannedRoute.status == "ACTIVE",
            )
            .order_by(PlannedRoute.version.desc())
            .with_for_update()
        )
        active_rows = list((await self.session.execute(lock_stmt)).scalars().all())
        existing = active_rows[0] if active_rows else None

        # Check for idempotent duplicate submission or status upgrade on the same active route
        if existing:
            existing_dest = dict(existing.destination or {})
            same_alt = (
                existing_dest.get("alternative_id") is not None
                and existing_dest.get("alternative_id") == destination.get("alternative_id")
            )
            same_geom = (
                existing.route_coordinates == route_coordinates
                and abs(float(existing.distance_meters or 0.0) - float(distance_meters or 0.0)) < 1.0
                and existing.source == source
            )
            if same_alt or same_geom:
                existing_approval = existing_dest.get("approval_status")
                if existing_approval == approval_status:
                    # Already active with same approval status -> prevent duplicate row
                    return existing
                if approval_status == "APPROVED" and existing_approval != "APPROVED":
                    # Upgrade existing active route in-place to APPROVED
                    merged_dest = {
                        **existing_dest,
                        **destination,
                        "approval_status": "APPROVED",
                        "approved_by": approved_by or existing_dest.get("approved_by") or "operator",
                        "approved_at": now_utc.isoformat(),
                    }
                    existing.destination = merged_dest
                    existing.updated_at = now_utc
                    if scheduled_eta is not None:
                        existing.scheduled_eta = scheduled_eta
                    if proposal_id is not None:
                        prop = await self.get_proposal(proposal_id)
                        if prop and prop.status != "APPROVED":
                            prop.status = "APPROVED"
                            prop.updated_at = now_utc
                    await self.session.flush()
                    return existing

        # Compute next version across all historical routes for this vehicle
        max_ver_stmt = select(func.coalesce(func.max(PlannedRoute.version), 0)).where(
            PlannedRoute.vehicle_id == vehicle_id
        )
        max_ver = int((await self.session.execute(max_ver_stmt)).scalar() or 0)

        # Supersede all existing ACTIVE routes for this vehicle (preserve history)
        if active_rows:
            sup_stmt = (
                update(PlannedRoute)
                .where(
                    PlannedRoute.vehicle_id == vehicle_id,
                    PlannedRoute.status == "ACTIVE",
                )
                .values(status="SUPERSEDED", updated_at=now_utc)
            )
            await self.session.execute(sup_stmt)

        resolved_eta = scheduled_eta or (
            now_utc + timedelta(seconds=float(estimated_duration_seconds or 0.0))
        )
        resolved_dep = scheduled_departure or (existing.scheduled_departure if existing else now_utc)
        resolved_sla = sla_deadline or (existing.sla_deadline if existing else None)
        resolved_shipment_id = shipment_id or (existing.shipment_id if existing else None)

        enriched_dest = dict(destination or {})
        enriched_dest["approval_status"] = approval_status
        if approval_status == "APPROVED":
            enriched_dest["approved_by"] = approved_by or "operator"
            enriched_dest["approved_at"] = now_utc.isoformat()

        new_route = PlannedRoute(
            id=uuid.uuid4(),
            vehicle_id=vehicle_id,
            shipment_id=resolved_shipment_id,
            origin=origin,
            destination=enriched_dest,
            route_coordinates=route_coordinates,
            scheduled_departure=resolved_dep,
            scheduled_eta=resolved_eta,
            sla_deadline=resolved_sla,
            distance_meters=float(distance_meters or 0.0),
            estimated_duration_seconds=float(estimated_duration_seconds or 0.0),
            source=source,
            status="ACTIVE",
            version=max_ver + 1,
            created_at=now_utc,
            updated_at=now_utc,
        )
        self.session.add(new_route)

        if proposal_id is not None:
            prop = await self.get_proposal(proposal_id)
            if prop and prop.status != "APPROVED":
                prop.status = "APPROVED"
                prop.updated_at = now_utc

        await self.session.flush()
        return new_route

    async def get_route_by_id(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        stmt = select(PlannedRoute).where(PlannedRoute.id == route_id)
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_vehicle_history(self, vehicle_id: str) -> List[PlannedRoute]:
        stmt = (
            select(PlannedRoute)
            .where(PlannedRoute.vehicle_id == vehicle_id)
            .order_by(PlannedRoute.version.desc(), PlannedRoute.created_at.desc())
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def list_active_routes(self) -> List[PlannedRoute]:
        stmt = select(PlannedRoute).where(PlannedRoute.status == "ACTIVE")
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def deactivate_route(self, vehicle_id: str) -> None:
        now_utc = datetime.now(timezone.utc)
        stmt = (
            update(PlannedRoute)
            .where(
                PlannedRoute.vehicle_id == vehicle_id,
                PlannedRoute.status == "ACTIVE",
            )
            .values(status="COMPLETED", updated_at=now_utc)
        )
        await self.session.execute(stmt)
        await self.session.flush()

    async def save_proposal(self, proposal: RouteProposal) -> RouteProposal:
        self.session.add(proposal)
        await self.session.flush()
        return proposal

    async def get_proposal(self, proposal_id: uuid.UUID) -> Optional[RouteProposal]:
        stmt = select(RouteProposal).where(RouteProposal.id == proposal_id)
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_proposals_for_vehicle(self, vehicle_id: str) -> List[RouteProposal]:
        stmt = (
            select(RouteProposal)
            .where(RouteProposal.vehicle_id == vehicle_id)
            .order_by(RouteProposal.created_at.desc())
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def list_all_proposals(self, limit: int = 100) -> List[RouteProposal]:
        stmt = (
            select(RouteProposal)
            .order_by(RouteProposal.created_at.desc())
            .limit(limit)
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def update_proposal(self, proposal: RouteProposal) -> RouteProposal:
        merged = await self.session.merge(proposal)
        await self.session.flush()
        return merged

    async def get_vehicle_coordinates(self, vehicle_id: str) -> Optional[Tuple[float, float]]:
        from app.modules.fleet.models import Vehicle
        stmt = select(Vehicle.latitude, Vehicle.longitude).where(Vehicle.vehicle_id == vehicle_id).limit(1)
        res = await self.session.execute(stmt)
        row = res.first()
        if row and row[0] is not None and row[1] is not None:
            return (float(row[0]), float(row[1]))
        return None


class InMemoryRouteRepository(RouteRepositoryInterface):
    """Thread-safe in-memory route repository for fast isolated test suites."""

    def __init__(self):
        self._routes: Dict[uuid.UUID, PlannedRoute] = {}
        self._proposals: Dict[uuid.UUID, RouteProposal] = {}
        self._lock = asyncio.Lock()

    async def get_active_route(self, vehicle_id: str) -> Optional[PlannedRoute]:
        async with self._lock:
            active = [
                r
                for r in self._routes.values()
                if r.vehicle_id == vehicle_id and r.status == "ACTIVE"
            ]
            if not active:
                return None
            active.sort(key=lambda r: r.version, reverse=True)
            return active[0]

    async def save_route(self, route: PlannedRoute) -> PlannedRoute:
        async with self._lock:
            self._routes[route.id] = route
            return route

    async def update_route(self, route: PlannedRoute) -> PlannedRoute:
        async with self._lock:
            self._routes[route.id] = route
            return route

    async def activate_route(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        async with self._lock:
            target = self._routes.get(route_id)
            if not target:
                return None

            now_utc = datetime.now(timezone.utc)
            for r in self._routes.values():
                if r.vehicle_id == target.vehicle_id and r.status == "ACTIVE":
                    r.status = "SUPERSEDED"
                    r.updated_at = now_utc

            target.status = "ACTIVE"
            target.updated_at = now_utc
            return target

    async def activate_new_route_transactional(
        self,
        *,
        vehicle_id: str,
        shipment_id: Optional[str],
        origin: Dict[str, Any],
        destination: Dict[str, Any],
        route_coordinates: List[List[float]],
        distance_meters: float,
        estimated_duration_seconds: float,
        scheduled_departure: Optional[datetime],
        scheduled_eta: Optional[datetime],
        sla_deadline: Optional[datetime],
        source: str,
        approval_status: str = "SELECTED",
        approved_by: Optional[str] = None,
        proposal_id: Optional[uuid.UUID] = None,
    ) -> PlannedRoute:
        async with self._lock:
            now_utc = datetime.now(timezone.utc)
            max_ver = max(
                (r.version for r in self._routes.values() if r.vehicle_id == vehicle_id),
                default=0,
            )
            for r in self._routes.values():
                if r.vehicle_id == vehicle_id and r.status == "ACTIVE":
                    r.status = "SUPERSEDED"
                    r.updated_at = now_utc
            enriched_dest = dict(destination or {})
            enriched_dest["approval_status"] = approval_status
            if approved_by:
                enriched_dest["approved_by"] = approved_by
            new_route = PlannedRoute(
                id=uuid.uuid4(),
                vehicle_id=vehicle_id,
                shipment_id=shipment_id,
                origin=origin,
                destination=enriched_dest,
                route_coordinates=route_coordinates,
                scheduled_departure=scheduled_departure or now_utc,
                scheduled_eta=scheduled_eta or (now_utc + timedelta(seconds=float(estimated_duration_seconds or 0.0))),
                sla_deadline=sla_deadline,
                distance_meters=float(distance_meters or 0.0),
                estimated_duration_seconds=float(estimated_duration_seconds or 0.0),
                source=source,
                status="ACTIVE",
                version=max_ver + 1,
                created_at=now_utc,
                updated_at=now_utc,
            )
            self._routes[new_route.id] = new_route
            if proposal_id and proposal_id in self._proposals:
                self._proposals[proposal_id].status = "APPROVED"
                self._proposals[proposal_id].updated_at = now_utc
            return new_route

    async def get_route_by_id(self, route_id: uuid.UUID) -> Optional[PlannedRoute]:
        async with self._lock:
            return self._routes.get(route_id)

    async def list_vehicle_history(self, vehicle_id: str) -> List[PlannedRoute]:
        async with self._lock:
            history = [r for r in self._routes.values() if r.vehicle_id == vehicle_id]
            history.sort(key=lambda r: (r.version, r.created_at), reverse=True)
            return history

    async def list_active_routes(self) -> List[PlannedRoute]:
        async with self._lock:
            return [r for r in self._routes.values() if r.status == "ACTIVE"]

    async def deactivate_route(self, vehicle_id: str) -> None:
        async with self._lock:
            now_utc = datetime.now(timezone.utc)
            for r in self._routes.values():
                if r.vehicle_id == vehicle_id and r.status == "ACTIVE":
                    r.status = "COMPLETED"
                    r.updated_at = now_utc

    async def save_proposal(self, proposal: RouteProposal) -> RouteProposal:
        async with self._lock:
            self._proposals[proposal.id] = proposal
            return proposal

    async def get_proposal(self, proposal_id: uuid.UUID) -> Optional[RouteProposal]:
        async with self._lock:
            return self._proposals.get(proposal_id)

    async def list_proposals_for_vehicle(self, vehicle_id: str) -> List[RouteProposal]:
        async with self._lock:
            proposals = [p for p in self._proposals.values() if p.vehicle_id == vehicle_id]
            proposals.sort(key=lambda p: p.created_at, reverse=True)
            return proposals

    async def list_all_proposals(self, limit: int = 100) -> List[RouteProposal]:
        async with self._lock:
            proposals = list(self._proposals.values())
            proposals.sort(key=lambda p: p.created_at, reverse=True)
            return proposals[:limit]

    async def update_proposal(self, proposal: RouteProposal) -> RouteProposal:
        async with self._lock:
            self._proposals[proposal.id] = proposal
            return proposal

    async def get_vehicle_coordinates(self, vehicle_id: str) -> Optional[Tuple[float, float]]:
        return None
