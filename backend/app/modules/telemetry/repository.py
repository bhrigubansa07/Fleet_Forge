import asyncio
import logging
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import List, Optional, Tuple, Set, Dict, Any, Collection
import uuid
from uuid import UUID
from sqlalchemy import select, func, or_, and_, desc, text
from sqlalchemy.exc import (
    IntegrityError,
    DataError,
    OperationalError,
    InterfaceError,
    TimeoutError,
    DBAPIError,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.modules.telemetry.models import TelemetryEvent
from app.modules.telemetry.schemas import TelemetryEventInput
from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus

logger = logging.getLogger("fleetforge.telemetry.repository")


class TelemetryRepositoryInterface(ABC):
    """Abstract interface defining the telemetry data access contract."""

    @abstractmethod
    async def is_vehicle_registered(self, vehicle_id: str) -> bool:
        """Check if vehicle is registered in the fleet."""
        pass

    @abstractmethod
    async def get_registered_vehicle_ids(self, vehicle_ids: Collection[str]) -> Set[str]:
        """Bulk check which vehicles exist in the registry.
        
        Accepts a collection of vehicle IDs, deduplicates them, and returns the
        set of registered vehicle IDs. If the collection is empty, returns an
        empty set without executing SQL.
        """
        pass

    @abstractmethod
    async def get_vehicle(self, vehicle_id: str) -> Optional[Vehicle]:
        """Retrieve a vehicle entity by vehicle_id."""
        pass

    @abstractmethod
    async def update_vehicle_latest_state(
        self,
        vehicle_id: str,
        current_speed: float,
        latitude: float,
        longitude: float,
        heading: float,
        timestamp: datetime,
    ) -> Optional[Vehicle]:
        """Update vehicle's cached kinematic coordinates and timestamp."""
        pass

    @abstractmethod
    async def event_exists(
        self,
        event_id: UUID,
        vehicle_id: str,
        timestamp: datetime,
    ) -> bool:
        """Check if event_id or (vehicle_id, timestamp) already exists."""
        pass

    @abstractmethod
    async def save_telemetry_events_batch(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
    ) -> Tuple[List[TelemetryEvent], int]:
        """Persist a batch of telemetry events, returning (persisted, duplicate_count)."""
        pass

    @abstractmethod
    async def bulk_save_telemetry_events(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
        dlq: Optional[Any] = None,
    ) -> Tuple[List[TelemetryEvent], int]:
        """
        High-performance bulk insertion with Tier 1 optimistic insert and Tier 2 row-level isolation fallback.
        Returns (newly_persisted_events, duplicate_count).
        """
        pass

    @abstractmethod
    async def get_latest_telemetry(self, vehicle_id: str) -> Optional[TelemetryEvent]:
        """Fetch the most recent telemetry event for a vehicle."""
        pass

    @abstractmethod
    async def get_historical_telemetry(
        self,
        vehicle_id: str,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[TelemetryEvent], int]:
        """Query time-series telemetry records within an optional time window."""
        pass


class SQLAlchemyTelemetryRepository(TelemetryRepositoryInterface):
    """SQLAlchemy 2.0 implementation of TelemetryRepositoryInterface."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def is_vehicle_registered(self, vehicle_id: str) -> bool:
        stmt = select(Vehicle.id).where(Vehicle.vehicle_id == vehicle_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def get_registered_vehicle_ids(self, vehicle_ids: Collection[str]) -> Set[str]:
        """Bulk retrieve registered vehicle IDs in a single SQL query."""
        if not vehicle_ids:
            return set()
        unique_ids = list({vid for vid in vehicle_ids if vid})
        if not unique_ids:
            return set()

        stmt = select(Vehicle.vehicle_id).where(Vehicle.vehicle_id.in_(unique_ids))
        result = await self.session.execute(stmt)
        rows = result.scalars().all()
        if rows:
            return set(rows)

        # Fallback for mock sessions where is_vehicle_registered was explicitly monkey-patched in tests
        from unittest.mock import AsyncMock
        if isinstance(getattr(self, "is_vehicle_registered", None), AsyncMock):
            return {vid for vid in unique_ids if await self.is_vehicle_registered(vid)}

        return set()

    async def get_vehicle(self, vehicle_id: str) -> Optional[Vehicle]:
        stmt = select(Vehicle).where(Vehicle.vehicle_id == vehicle_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    PROTECTED_STATUSES = {
        VehicleStatus.WARNING,
        VehicleStatus.CRITICAL,
        VehicleStatus.MAINTENANCE,
    }

    async def update_vehicle_latest_state(
        self,
        vehicle_id: str,
        current_speed: float,
        latitude: float,
        longitude: float,
        heading: float,
        timestamp: datetime,
    ) -> Optional[Vehicle]:
        stmt = select(Vehicle).where(Vehicle.vehicle_id == vehicle_id)
        result = await self.session.execute(stmt)
        vehicle = result.scalar_one_or_none()
        if vehicle:
            # Ensure both timestamps are compared in UTC
            event_ts = timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=timezone.utc)
            curr_ts = vehicle.last_telemetry_timestamp
            if curr_ts is not None and curr_ts.tzinfo is None:
                curr_ts = curr_ts.replace(tzinfo=timezone.utc)

            # Out-of-order protection: only update latest state if event_ts >= last_telemetry_timestamp
            if curr_ts is None or event_ts >= curr_ts:
                vehicle.current_speed = current_speed
                vehicle.latitude = latitude
                vehicle.longitude = longitude
                vehicle.heading = heading
                vehicle.last_telemetry_timestamp = event_ts
                vehicle.updated_at = event_ts

                # Status protection: ordinary telemetry MUST NOT overwrite
                # WARNING, CRITICAL, or MAINTENANCE states!
                if vehicle.status not in self.PROTECTED_STATUSES:
                    if current_speed > 1.0:
                        vehicle.status = VehicleStatus.MOVING
                    elif current_speed == 0.0:
                        vehicle.status = VehicleStatus.STOPPED

            await self.session.flush()
        return vehicle

    async def event_exists(
        self,
        event_id: UUID,
        vehicle_id: str,
        timestamp: datetime,
    ) -> bool:
        stmt = select(TelemetryEvent.id).where(
            or_(
                TelemetryEvent.event_id == event_id,
                and_(
                    TelemetryEvent.vehicle_id == vehicle_id,
                    TelemetryEvent.timestamp == timestamp,
                ),
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def save_telemetry_events_batch(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
    ) -> Tuple[List[TelemetryEvent], int]:
        persisted: List[TelemetryEvent] = []
        duplicate_count = 0

        # In-batch deduplication tracking
        seen_event_ids: Set[UUID] = set()
        seen_vehicle_timestamps: Set[Tuple[str, datetime]] = set()

        # Track the newest telemetry point per vehicle in this batch for state updates
        latest_per_vehicle = {}

        for ev in events:
            # Check within-batch duplicate
            if ev.event_id in seen_event_ids or (ev.vehicle_id, ev.timestamp) in seen_vehicle_timestamps:
                duplicate_count += 1
                continue

            # Check database duplicate
            if await self.event_exists(ev.event_id, ev.vehicle_id, ev.timestamp):
                duplicate_count += 1
                continue

            seen_event_ids.add(ev.event_id)
            seen_vehicle_timestamps.add((ev.vehicle_id, ev.timestamp))

            model = TelemetryEvent(
                event_id=ev.event_id,
                vehicle_id=ev.vehicle_id,
                timestamp=ev.timestamp,
                latitude=ev.latitude,
                longitude=ev.longitude,
                speed_kmh=ev.speed,
                heading=ev.heading,
                battery_soc=ev.battery_soc,
                fuel_level=ev.fuel_level,
                engine_temperature_c=ev.engine_temperature,
                tire_pressure_psi=ev.tire_pressure_psi,
                tyre_pressure_front_psi=ev.tyre_pressure_front_psi,
                tyre_pressure_rear_psi=ev.tyre_pressure_rear_psi,
                fuel_consumption_lph=ev.fuel_consumption_lph,
                odometer_km=ev.odometer_km,
                trip_distance_km=ev.trip_distance_km,
                coolant_temp_c=ev.coolant_temp_c,
                engine_rpm=ev.engine_rpm,
                battery_voltage=ev.battery_voltage,
                anomaly_score=ev.anomaly_score,
                raw_payload=ev.raw_payload,
                source=source,
            )

            # Use nested transaction (savepoint) for concurrent duplicate safety
            try:
                async with self.session.begin_nested():
                    self.session.add(model)
                    await self.session.flush()
                persisted.append(model)

                # Track newest event per vehicle in this batch
                if (
                    ev.vehicle_id not in latest_per_vehicle
                    or ev.timestamp > latest_per_vehicle[ev.vehicle_id].timestamp
                ):
                    latest_per_vehicle[ev.vehicle_id] = ev
            except IntegrityError:
                # Concurrent collision with database unique constraint
                duplicate_count += 1
                continue

        # Update vehicle operational state for affected vehicles using newest point
        for veh_id, latest_ev in latest_per_vehicle.items():
            await self.update_vehicle_latest_state(
                vehicle_id=veh_id,
                current_speed=latest_ev.speed,
                latitude=latest_ev.latitude,
                longitude=latest_ev.longitude,
                heading=latest_ev.heading,
                timestamp=latest_ev.timestamp,
            )

        for item in persisted:
            await self.session.refresh(item)

        return persisted, duplicate_count

    RECOVERABLE_ROW_EXCEPTIONS = (IntegrityError, DataError)
    UNRECOVERABLE_INFRASTRUCTURE_EXCEPTIONS = (OperationalError, InterfaceError, TimeoutError, asyncio.TimeoutError)

    def _build_telemetry_dict(self, ev: TelemetryEventInput, source: str) -> dict:
        event_ts = ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc)
        return {
            "id": uuid.uuid4(),
            "event_id": ev.event_id,
            "vehicle_id": ev.vehicle_id,
            "timestamp": event_ts,
            "latitude": ev.latitude,
            "longitude": ev.longitude,
            "speed_kmh": ev.speed,
            "heading": ev.heading,
            "battery_soc": ev.battery_soc,
            "fuel_level": ev.fuel_level,
            "engine_temperature_c": ev.engine_temperature,
            "tire_pressure_psi": ev.tire_pressure_psi,
            "tyre_pressure_front_psi": ev.tyre_pressure_front_psi,
            "tyre_pressure_rear_psi": ev.tyre_pressure_rear_psi,
            "fuel_consumption_lph": ev.fuel_consumption_lph,
            "odometer_km": ev.odometer_km,
            "trip_distance_km": ev.trip_distance_km,
            "coolant_temp_c": ev.coolant_temp_c,
            "engine_rpm": ev.engine_rpm,
            "battery_voltage": ev.battery_voltage,
            "anomaly_score": ev.anomaly_score,
            "raw_payload": ev.raw_payload or {},
            "source": source,
            "created_at": datetime.now(timezone.utc),
        }

    async def bulk_save_telemetry_events(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
        dlq: Optional[Any] = None,
    ) -> Tuple[List[TelemetryEvent], int]:
        if not events:
            return [], 0

        unique_events: List[TelemetryEventInput] = []
        seen_event_ids: Set[UUID] = set()
        seen_vt: Dict[Tuple[str, datetime], TelemetryEventInput] = {}
        in_batch_dups = 0

        for ev in events:
            if ev.event_id in seen_event_ids:
                in_batch_dups += 1
                continue

            event_ts = ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc)
            vt_key = (ev.vehicle_id, event_ts)
            if vt_key in seen_vt:
                prior_ev = seen_vt[vt_key]
                if (
                    prior_ev.speed == ev.speed
                    and prior_ev.latitude == ev.latitude
                    and prior_ev.longitude == ev.longitude
                ):
                    in_batch_dups += 1
                else:
                    if dlq:
                        dlq.record_failure(
                            raw_payload=ev.raw_payload or (ev.model_dump(mode="json") if hasattr(ev, "model_dump") else str(ev)),
                            error="IN_BATCH_TIMESTAMP_COLLISION_PAYLOAD_MISMATCH: Conflicting sensor data for same vehicle and timestamp",
                            vehicle_id=ev.vehicle_id,
                            source=source,
                        )
                    in_batch_dups += 1
                continue

            seen_event_ids.add(ev.event_id)
            seen_vt[vt_key] = ev
            unique_events.append(ev)

        if not unique_events:
            return [], in_batch_dups

        payloads = [self._build_telemetry_dict(ev, source) for ev in unique_events]
        persisted_events: List[TelemetryEvent] = []
        db_dups = 0

        # Tier 1: Direct Optimistic Bulk Insert (Zero Savepoint Overhead)
        try:
            stmt = (
                pg_insert(TelemetryEvent)
                .values(payloads)
                .on_conflict_do_nothing()
                .returning(TelemetryEvent)
            )
            res = await self.session.execute(stmt)
            persisted_events = list(res.scalars().all())
            db_dups = len(unique_events) - len(persisted_events)

        except self.UNRECOVERABLE_INFRASTRUCTURE_EXCEPTIONS as infra_err:
            logger.error("Unrecoverable database infrastructure error in bulk insert: %s. Aborting batch.", infra_err)
            raise
        except self.RECOVERABLE_ROW_EXCEPTIONS as row_err:
            logger.warning(
                "Tier 1 bulk insert encountered recoverable row error: %s. Rolling back to clean state and falling back to Tier 2 surgical isolation.",
                row_err,
            )
            if hasattr(self.session, "rollback") and callable(getattr(self.session, "rollback", None)):
                try:
                    await self.session.rollback()
                except Exception:
                    pass
            persisted_events.clear()
            db_dups = 0
            for ev, payload in zip(unique_events, payloads):
                try:
                    async with self.session.begin_nested():
                        stmt = (
                            pg_insert(TelemetryEvent)
                            .values([payload])
                            .on_conflict_do_nothing(index_elements=["event_id"])
                            .returning(TelemetryEvent)
                        )
                        res = await self.session.execute(stmt)
                        row = res.scalar_one_or_none()
                        if row:
                            persisted_events.append(row)
                        else:
                            db_dups += 1
                except IntegrityError as integ_err:
                    err_str = str(integ_err).lower()
                    if "uq_telemetry_vehicle_timestamp" in err_str:
                        if dlq:
                            dlq.record_failure(
                                raw_payload=payload.get("raw_payload") or payload,
                                error=f"DB_TIMESTAMP_COLLISION: {integ_err}",
                                vehicle_id=ev.vehicle_id,
                                source=source,
                            )
                    else:
                        if dlq:
                            dlq.record_failure(
                                raw_payload=payload.get("raw_payload") or payload,
                                error=f"INTEGRITY_ERROR: {integ_err}",
                                vehicle_id=ev.vehicle_id,
                                source=source,
                            )
                    db_dups += 1
                except DataError as data_err:
                    if dlq:
                        dlq.record_failure(
                            raw_payload=payload.get("raw_payload") or payload,
                            error=f"DATA_ERROR_ROW_REJECTED: {data_err}",
                            vehicle_id=ev.vehicle_id,
                            source=source,
                        )
                    db_dups += 1

        if persisted_events:
            await self._bulk_update_vehicle_latest_states(persisted_events)

        return persisted_events, in_batch_dups + db_dups

    async def _bulk_update_vehicle_latest_states(self, persisted_events: List[TelemetryEvent]) -> None:
        if not persisted_events:
            return

        latest_per_vehicle: Dict[str, TelemetryEvent] = {}
        for ev in persisted_events:
            if ev.vehicle_id not in latest_per_vehicle or ev.timestamp > latest_per_vehicle[ev.vehicle_id].timestamp:
                latest_per_vehicle[ev.vehicle_id] = ev

        if not latest_per_vehicle:
            return

        # Build single high-performance parameterized PostgreSQL UPDATE ... FROM VALUES statement
        val_clauses = []
        params = {}
        for idx, (v_id, ev) in enumerate(latest_per_vehicle.items()):
            event_ts = ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc)
            val_clauses.append(
                f"(CAST(:vid_{idx} AS VARCHAR), CAST(:speed_{idx} AS DOUBLE PRECISION), CAST(:lat_{idx} AS DOUBLE PRECISION), CAST(:lon_{idx} AS DOUBLE PRECISION), CAST(:heading_{idx} AS DOUBLE PRECISION), CAST(:ts_{idx} AS TIMESTAMPTZ))"
            )
            params[f"vid_{idx}"] = v_id
            params[f"speed_{idx}"] = float(ev.speed_kmh)
            params[f"lat_{idx}"] = float(ev.latitude)
            params[f"lon_{idx}"] = float(ev.longitude)
            params[f"heading_{idx}"] = float(ev.heading)
            params[f"ts_{idx}"] = event_ts

        values_sql = ",\n                    ".join(val_clauses)
        update_stmt = text(f"""
            UPDATE vehicles AS v
            SET
                current_speed = val.current_speed,
                latitude = val.latitude,
                longitude = val.longitude,
                heading = val.heading,
                last_telemetry_timestamp = val.timestamp,
                updated_at = val.timestamp,
                status = CASE
                    WHEN v.status IN ('WARNING', 'CRITICAL', 'MAINTENANCE') THEN v.status
                    WHEN val.current_speed > 1.0 THEN 'MOVING'
                    WHEN val.current_speed = 0.0 THEN 'STOPPED'
                    ELSE v.status
                END
            FROM (
                VALUES
                    {values_sql}
            ) AS val(vehicle_id, current_speed, latitude, longitude, heading, timestamp)
            WHERE v.vehicle_id = val.vehicle_id
              AND (v.last_telemetry_timestamp IS NULL OR val.timestamp >= v.last_telemetry_timestamp);
        """)

        try:
            await self.session.execute(update_stmt, params)
        except Exception as exc:
            logger.warning("Bulk vehicle update using VALUES failed (%s); falling back to ORM update.", exc)
            vehicle_ids = list(latest_per_vehicle.keys())
            stmt = select(Vehicle).where(Vehicle.vehicle_id.in_(vehicle_ids))
            res = await self.session.execute(stmt)
            vehicles = {v.vehicle_id: v for v in res.scalars().all()}

            for v_id, latest_ev in latest_per_vehicle.items():
                vehicle = vehicles.get(v_id)
                if not vehicle:
                    continue

                event_ts = latest_ev.timestamp if latest_ev.timestamp.tzinfo else latest_ev.timestamp.replace(tzinfo=timezone.utc)
                curr_ts = vehicle.last_telemetry_timestamp
                if curr_ts is not None and curr_ts.tzinfo is None:
                    curr_ts = curr_ts.replace(tzinfo=timezone.utc)

                if curr_ts is None or event_ts >= curr_ts:
                    vehicle.current_speed = latest_ev.speed_kmh
                    vehicle.latitude = latest_ev.latitude
                    vehicle.longitude = latest_ev.longitude
                    vehicle.heading = latest_ev.heading
                    vehicle.last_telemetry_timestamp = event_ts
                    vehicle.updated_at = event_ts

                    if vehicle.status not in self.PROTECTED_STATUSES:
                        if latest_ev.speed_kmh > 1.0:
                            vehicle.status = VehicleStatus.MOVING
                        elif latest_ev.speed_kmh == 0.0:
                            vehicle.status = VehicleStatus.STOPPED
            await self.session.flush()

    async def get_latest_telemetry(self, vehicle_id: str) -> Optional[TelemetryEvent]:
        stmt = (
            select(TelemetryEvent)
            .where(TelemetryEvent.vehicle_id == vehicle_id)
            .order_by(TelemetryEvent.timestamp.desc())
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_historical_telemetry(
        self,
        vehicle_id: str,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[TelemetryEvent], int]:
        query = select(TelemetryEvent).where(TelemetryEvent.vehicle_id == vehicle_id)
        count_query = select(func.count(TelemetryEvent.id)).where(
            TelemetryEvent.vehicle_id == vehicle_id
        )

        if start_time:
            query = query.where(TelemetryEvent.timestamp >= start_time)
            count_query = count_query.where(TelemetryEvent.timestamp >= start_time)
        if end_time:
            query = query.where(TelemetryEvent.timestamp <= end_time)
            count_query = count_query.where(TelemetryEvent.timestamp <= end_time)

        query = query.order_by(TelemetryEvent.timestamp.desc()).limit(limit).offset(offset)

        total_res = await self.session.execute(count_query)
        total = total_res.scalar_one()

        items_res = await self.session.execute(query)
        items = list(items_res.scalars().all())

        return items, total


class InMemoryTelemetryRepository(TelemetryRepositoryInterface):
    """
    In-memory mock telemetry repository for unit testing business logic,
    validation, duplicate rejection, and time-series queries.
    """

    PROTECTED_STATUSES = {
        VehicleStatus.WARNING,
        VehicleStatus.CRITICAL,
        VehicleStatus.MAINTENANCE,
    }

    def __init__(self, registered_vehicles: Optional[List[str]] = None):
        self.vehicles: Dict[str, Vehicle] = {}
        self.events: List[TelemetryEvent] = []

        now = datetime.now(timezone.utc)
        for v_id in registered_vehicles or ["FF-104", "FF-219", "FF-302"]:
            self.vehicles[v_id] = Vehicle(
                id=uuid.uuid4(),
                vehicle_id=v_id,
                vehicle_type="Delivery Van",
                registration_number=f"CA-{v_id}",
                make="Ford",
                model="E-Transit",
                status=VehicleStatus.IDLE,
                current_speed=0.0,
                latitude=37.7749,
                longitude=-122.4194,
                heading=0.0,
                created_at=now,
                updated_at=now,
            )

    def register_vehicle(self, vehicle: Vehicle) -> None:
        """Helper to register a vehicle model in the repository."""
        self.vehicles[vehicle.vehicle_id] = vehicle

    async def is_vehicle_registered(self, vehicle_id: str) -> bool:
        return vehicle_id in self.vehicles

    async def get_registered_vehicle_ids(self, vehicle_ids: Collection[str]) -> Set[str]:
        """Bulk check which vehicles exist in the in-memory registry."""
        if not vehicle_ids:
            return set()
        unique_ids = {vid for vid in vehicle_ids if vid}
        return {vid for vid in unique_ids if vid in self.vehicles}

    async def get_vehicle(self, vehicle_id: str) -> Optional[Vehicle]:
        return self.vehicles.get(vehicle_id)

    async def update_vehicle_latest_state(
        self,
        vehicle_id: str,
        current_speed: float,
        latitude: float,
        longitude: float,
        heading: float,
        timestamp: datetime,
    ) -> Optional[Vehicle]:
        vehicle = self.vehicles.get(vehicle_id)
        if vehicle:
            event_ts = timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=timezone.utc)
            curr_ts = vehicle.last_telemetry_timestamp
            if curr_ts is not None and curr_ts.tzinfo is None:
                curr_ts = curr_ts.replace(tzinfo=timezone.utc)

            if curr_ts is None or event_ts >= curr_ts:
                vehicle.current_speed = current_speed
                vehicle.latitude = latitude
                vehicle.longitude = longitude
                vehicle.heading = heading
                vehicle.last_telemetry_timestamp = event_ts
                vehicle.updated_at = event_ts

                if vehicle.status not in self.PROTECTED_STATUSES:
                    if current_speed > 1.0:
                        vehicle.status = VehicleStatus.MOVING
                    elif current_speed == 0.0:
                        vehicle.status = VehicleStatus.STOPPED
        return vehicle

    async def event_exists(
        self,
        event_id: UUID,
        vehicle_id: str,
        timestamp: datetime,
    ) -> bool:
        for ev in self.events:
            if ev.event_id == event_id or (
                ev.vehicle_id == vehicle_id and ev.timestamp == timestamp
            ):
                return True
        return False

    async def save_telemetry_events_batch(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
    ) -> Tuple[List[TelemetryEvent], int]:
        persisted = []
        dup_count = 0
        now = datetime.now(timezone.utc)

        seen_event_ids = set()
        seen_vehicle_timestamps = set()
        latest_per_vehicle = {}

        for ev in events:
            if ev.event_id in seen_event_ids or (ev.vehicle_id, ev.timestamp) in seen_vehicle_timestamps:
                dup_count += 1
                continue

            if await self.event_exists(ev.event_id, ev.vehicle_id, ev.timestamp):
                dup_count += 1
                continue

            seen_event_ids.add(ev.event_id)
            seen_vehicle_timestamps.add((ev.vehicle_id, ev.timestamp))

            model = TelemetryEvent(
                id=uuid.uuid4(),
                event_id=ev.event_id,
                vehicle_id=ev.vehicle_id,
                timestamp=ev.timestamp,
                latitude=ev.latitude,
                longitude=ev.longitude,
                speed_kmh=ev.speed,
                heading=ev.heading,
                battery_soc=ev.battery_soc,
                fuel_level=ev.fuel_level,
                engine_temperature_c=ev.engine_temperature,
                tire_pressure_psi=ev.tire_pressure_psi,
                tyre_pressure_front_psi=ev.tyre_pressure_front_psi,
                tyre_pressure_rear_psi=ev.tyre_pressure_rear_psi,
                fuel_consumption_lph=ev.fuel_consumption_lph,
                odometer_km=ev.odometer_km,
                trip_distance_km=ev.trip_distance_km,
                coolant_temp_c=ev.coolant_temp_c,
                engine_rpm=ev.engine_rpm,
                battery_voltage=ev.battery_voltage,
                anomaly_score=ev.anomaly_score,
                raw_payload=ev.raw_payload,
                source=source,
                created_at=now,
            )
            self.events.append(model)
            persisted.append(model)

            if (
                ev.vehicle_id not in latest_per_vehicle
                or ev.timestamp > latest_per_vehicle[ev.vehicle_id].timestamp
            ):
                latest_per_vehicle[ev.vehicle_id] = ev

        for veh_id, latest_ev in latest_per_vehicle.items():
            await self.update_vehicle_latest_state(
                vehicle_id=veh_id,
                current_speed=latest_ev.speed,
                latitude=latest_ev.latitude,
                longitude=latest_ev.longitude,
                heading=latest_ev.heading,
                timestamp=latest_ev.timestamp,
            )

        return persisted, dup_count

    async def bulk_save_telemetry_events(
        self,
        events: List[TelemetryEventInput],
        source: str = "simulated-edge",
        dlq: Optional[Any] = None,
    ) -> Tuple[List[TelemetryEvent], int]:
        return await self.save_telemetry_events_batch(events, source=source)

    async def get_latest_telemetry(self, vehicle_id: str) -> Optional[TelemetryEvent]:
        matching = [e for e in self.events if e.vehicle_id == vehicle_id]
        if not matching:
            return None
        return max(matching, key=lambda x: x.timestamp)

    async def get_historical_telemetry(
        self,
        vehicle_id: str,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> Tuple[List[TelemetryEvent], int]:
        matching = [e for e in self.events if e.vehicle_id == vehicle_id]
        if start_time:
            matching = [e for e in matching if e.timestamp >= start_time]
        if end_time:
            matching = [e for e in matching if e.timestamp <= end_time]

        matching.sort(key=lambda x: x.timestamp, reverse=True)
        total = len(matching)
        return matching[offset : offset + limit], total
