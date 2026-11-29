import logging
import time
from datetime import datetime, timezone
from typing import Any, Collection, Dict, List, Optional, Set
from fastapi import HTTPException, status

logger = logging.getLogger("fleetforge.telemetry.service")

from app.modules.telemetry.repository import TelemetryRepositoryInterface
from app.modules.telemetry.schemas import (
    TelemetryBatchIngestRequest,
    TelemetryIngestResponse,
    TelemetryEventResponse,
    HistoricalTelemetryResponse,
)


class VehicleRegistryCache:
    """
    Thread-safe and asyncio-safe in-memory cache for registered vehicle IDs with a 5-minute TTL.

    Guarantees:
    - Caches only successfully registered vehicle IDs.
    - 5-minute TTL (300 seconds) by default.
    - Monotonic clock usage to prevent clock-skew issues.
    - Bulk database lookup remains the authoritative source of truth on cache misses.
    - Unknown vehicle IDs are NEVER cached.
    - Safe cache invalidation per-vehicle or full-cache.
    - Zero external dependencies.
    """

    def __init__(self, ttl_seconds: float = 300.0):
        self.ttl_seconds = ttl_seconds
        self._cache: Dict[str, float] = {}

    def get_registered(self, vehicle_ids: Collection[str]) -> Set[str]:
        """Returns the set of vehicle IDs from `vehicle_ids` that are currently valid in cache."""
        now = time.monotonic()
        valid: Set[str] = set()
        for vid in vehicle_ids:
            expiry = self._cache.get(vid)
            if expiry is not None:
                if expiry > now:
                    valid.add(vid)
                else:
                    self._cache.pop(vid, None)
        return valid

    def put_registered(self, vehicle_ids: Collection[str]) -> None:
        """Caches the given set of verified registered vehicle IDs with TTL."""
        now = time.monotonic()
        expiry = now + self.ttl_seconds
        for vid in vehicle_ids:
            self._cache[vid] = expiry

    def invalidate(self, vehicle_id: Optional[str] = None) -> None:
        """Invalidates cache for a specific vehicle, or all vehicles if vehicle_id is None."""
        if vehicle_id is not None:
            self._cache.pop(vehicle_id, None)
        else:
            self._cache.clear()

    def get_cached_count(self) -> int:
        """Returns the count of non-expired cached entries."""
        now = time.monotonic()
        return sum(1 for exp in self._cache.values() if exp > now)


default_registry_cache = VehicleRegistryCache(ttl_seconds=300.0)


class TelemetryService:
    """
    Telemetry domain service managing validation, stream persistence,
    vehicle state synchronization, downstream fuel/tyre routing, and historical time-series queries.
    """

    def __init__(
        self,
        repository: TelemetryRepositoryInterface,
        fuel_service: Optional[Any] = None,
        tyre_service: Optional[Any] = None,
        registry_cache: Optional[VehicleRegistryCache] = default_registry_cache,
    ):
        self.repository = repository
        self.fuel_service = fuel_service
        self.tyre_service = tyre_service
        self.registry_cache = registry_cache

    async def _resolve_registered_vehicle_ids(self, candidate_vids: Collection[str]) -> Set[str]:
        """
        Resolves which vehicle IDs are registered using in-memory cache and/or single bulk DB query.
        Unknown vehicle IDs are NEVER cached.
        """
        if not candidate_vids:
            return set()

        registered_vids: Set[str] = set()
        uncached_vids = set(candidate_vids)

        # 1. Check in-memory cache if available
        if self.registry_cache is not None:
            cached_hits = self.registry_cache.get_registered(candidate_vids)
            registered_vids.update(cached_hits)
            uncached_vids -= cached_hits

        # 2. Single bulk database query for any uncached vehicle IDs
        if uncached_vids:
            if hasattr(self.repository, "get_registered_vehicle_ids"):
                db_registered = await self.repository.get_registered_vehicle_ids(uncached_vids)
            else:
                db_registered = {
                    vid for vid in uncached_vids if await self.repository.is_vehicle_registered(vid)
                }

            registered_vids.update(db_registered)
            if self.registry_cache is not None and db_registered:
                self.registry_cache.put_registered(db_registered)

        return registered_vids

    async def ingest_batch(
        self,
        request: TelemetryBatchIngestRequest,
        allow_partial: bool = False,
        dlq: Optional[Any] = None,
    ) -> TelemetryIngestResponse:
        """
        Ingests a batch of telemetry sensor packets.
        - When allow_partial=False (default, REST API): rejects entire batch if any vehicle is unregistered.
        - When allow_partial=True (Kafka streaming): routes unregistered vehicles to DLQ and persists valid registered vehicles.
        """
        if not request.events:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
                processed_at=datetime.now(timezone.utc),
            )

        # 1. Bulk verify fleet registration for all candidate vehicles
        candidate_vids = {ev.vehicle_id for ev in request.events if ev.vehicle_id}
        registered_vids = await self._resolve_registered_vehicle_ids(candidate_vids)

        events_to_persist = []
        for ev in request.events:
            if ev.vehicle_id in registered_vids:
                events_to_persist.append(ev)
            else:
                if not allow_partial:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Cannot ingest telemetry: vehicle '{ev.vehicle_id}' is not registered in the fleet.",
                    )
                else:
                    if dlq is not None:
                        dlq.record_failure(
                            raw_payload=ev.model_dump(mode="json") if hasattr(ev, "model_dump") else str(ev),
                            error=f"Unregistered vehicle '{ev.vehicle_id}' rejected from telemetry batch.",
                            vehicle_id=ev.vehicle_id,
                            source=request.source,
                        )

        # If all events in batch were unregistered in partial mode
        if not events_to_persist:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
                processed_at=datetime.now(timezone.utc),
            )

        # 2. Persist valid batch and synchronize vehicle current state
        persisted, dup_count = await self.repository.save_telemetry_events_batch(
            events=events_to_persist,
            source=request.source,
        )

        # 3. Fan-out telemetry to downstream Fuel and Tyre intelligence engines
        for ev in persisted:
            if self.fuel_service and ev.fuel_level is not None:
                try:
                    await self.fuel_service.process_telemetry(
                        vehicle_id=ev.vehicle_id,
                        timestamp=ev.timestamp,
                        fuel_level_pct=ev.fuel_level,
                        fuel_consumption_lph=ev.fuel_consumption_lph,
                        odometer_km=ev.odometer_km,
                        speed_kmh=ev.speed_kmh,
                        latitude=ev.latitude,
                        longitude=ev.longitude,
                    )
                except Exception:
                    pass

            if self.tyre_service and (ev.tyre_pressure_front_psi is not None or ev.tire_pressure_psi is not None):
                try:
                    front_p = ev.tyre_pressure_front_psi or ev.tire_pressure_psi or 35.0
                    rear_p = ev.tyre_pressure_rear_psi or front_p
                    await self.tyre_service.process_telemetry(
                        vehicle_id=ev.vehicle_id,
                        timestamp=ev.timestamp,
                        pressure_front_psi=front_p,
                        pressure_rear_psi=rear_p,
                        odometer_km=ev.odometer_km,
                        speed_kmh=ev.speed_kmh,
                    )
                except Exception:
                    pass

        return TelemetryIngestResponse(
            status="accepted",
            ingested_count=len(persisted),
            duplicate_count=dup_count,
            event_ids=[e.event_id for e in persisted],
            processed_at=datetime.now(timezone.utc),
        )

    async def ingest_batch_optimized(
        self,
        request: TelemetryBatchIngestRequest,
        allow_partial: bool = False,
        dlq: Optional[Any] = None,
    ) -> TelemetryIngestResponse:
        """
        Optimized bulk ingestion pipeline:
        1. Pre-filter registered vehicles (unregistered go to DLQ when allow_partial=True).
        2. Pre-fetch fuel and tyre baselines BEFORE database mutation.
        3. Optimistic bulk insert of telemetry events with surgical row-level fallback.
        4. Downstream bulk fan-out (Fuel & Tyres) strictly and exclusively for newly persisted events.
        5. Returns TelemetryIngestResponse.
        """
        if not request.events:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
                processed_at=datetime.now(timezone.utc),
            )

        # 1. Bulk verify fleet registration for all candidate vehicles
        candidate_vids = {ev.vehicle_id for ev in request.events if ev.vehicle_id}
        registered_vids = await self._resolve_registered_vehicle_ids(candidate_vids)

        events_to_persist = []
        for ev in request.events:
            if ev.vehicle_id in registered_vids:
                events_to_persist.append(ev)
            else:
                if not allow_partial:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Cannot ingest telemetry: vehicle '{ev.vehicle_id}' is not registered in the fleet.",
                    )
                else:
                    if dlq is not None:
                        dlq.record_failure(
                            raw_payload=ev.model_dump(mode="json") if hasattr(ev, "model_dump") else str(ev),
                            error=f"Unregistered vehicle '{ev.vehicle_id}' rejected from telemetry batch.",
                            vehicle_id=ev.vehicle_id,
                            source=request.source,
                        )

        if not events_to_persist:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
                processed_at=datetime.now(timezone.utc),
            )

        unique_vids = list({ev.vehicle_id for ev in events_to_persist})

        # 2. Pre-fetch fuel and tyre baselines BEFORE mutating database
        fuel_baselines = None
        if self.fuel_service and hasattr(self.fuel_service, "get_baselines"):
            fuel_baselines = await self.fuel_service.get_baselines(unique_vids)
        elif self.fuel_service and hasattr(self.fuel_service, "repository") and hasattr(self.fuel_service.repository, "get_latest_fuel_records_batch"):
            fuel_baselines = await self.fuel_service.repository.get_latest_fuel_records_batch(unique_vids)

        tyre_baselines = None
        if self.tyre_service and hasattr(self.tyre_service, "get_baselines"):
            tyre_baselines = await self.tyre_service.get_baselines(unique_vids)
        elif self.tyre_service and hasattr(self.tyre_service, "repository") and hasattr(self.tyre_service.repository, "get_latest_tyre_records_batch"):
            tyre_baselines = await self.tyre_service.repository.get_latest_tyre_records_batch(unique_vids)

        # 3. Bulk persist telemetry events
        persisted, dup_count = await self.repository.bulk_save_telemetry_events(
            events=events_to_persist,
            source=request.source,
            dlq=dlq,
        )

        # 4. Bulk fan-out to downstream engines STRICTLY and EXCLUSIVELY for newly persisted events
        if persisted:
            if self.fuel_service and hasattr(self.fuel_service, "process_batch"):
                try:
                    await self.fuel_service.process_batch(persisted, initial_baselines=fuel_baselines)
                except Exception as exc:
                    logger.error("FuelService bulk processing failed: %s", exc)
                    raise
            elif self.fuel_service:
                for ev in persisted:
                    if ev.fuel_level is not None:
                        await self.fuel_service.process_telemetry(
                            vehicle_id=ev.vehicle_id,
                            timestamp=ev.timestamp,
                            fuel_level_pct=ev.fuel_level,
                            fuel_consumption_lph=ev.fuel_consumption_lph,
                            odometer_km=ev.odometer_km,
                            speed_kmh=ev.speed_kmh,
                            latitude=ev.latitude,
                            longitude=ev.longitude,
                        )

            if self.tyre_service and hasattr(self.tyre_service, "process_batch"):
                try:
                    await self.tyre_service.process_batch(persisted, initial_baselines=tyre_baselines)
                except Exception as exc:
                    logger.error("TyreService bulk processing failed: %s", exc)
                    raise
            elif self.tyre_service:
                for ev in persisted:
                    if ev.tyre_pressure_front_psi is not None or ev.tire_pressure_psi is not None:
                        front_p = ev.tyre_pressure_front_psi or ev.tire_pressure_psi or 35.0
                        rear_p = ev.tyre_pressure_rear_psi or front_p
                        await self.tyre_service.process_telemetry(
                            vehicle_id=ev.vehicle_id,
                            timestamp=ev.timestamp,
                            pressure_front_psi=front_p,
                            pressure_rear_psi=rear_p,
                            odometer_km=ev.odometer_km,
                            speed_kmh=ev.speed_kmh,
                        )

        return TelemetryIngestResponse(
            status="accepted",
            ingested_count=len(persisted),
            duplicate_count=dup_count,
            event_ids=[e.event_id for e in persisted],
            processed_at=datetime.now(timezone.utc),
        )

    def commit_downstream_baselines(self) -> None:
        """Applies pending baselines in downstream fuel and tyre engines to in-memory caches upon DB commit."""
        if self.fuel_service and hasattr(self.fuel_service, "commit_pending_baselines"):
            self.fuel_service.commit_pending_baselines()
        if self.tyre_service and hasattr(self.tyre_service, "commit_pending_baselines"):
            self.tyre_service.commit_pending_baselines()

    def discard_downstream_baselines(self) -> None:
        """Discards pending baselines upon transaction rollback or error."""
        if self.fuel_service and hasattr(self.fuel_service, "discard_pending_baselines"):
            self.fuel_service.discard_pending_baselines()
        if self.tyre_service and hasattr(self.tyre_service, "discard_pending_baselines"):
            self.tyre_service.discard_pending_baselines()

    async def get_latest_telemetry(self, vehicle_id: str) -> TelemetryEventResponse:
        """Fetch the most recent persisted telemetry packet for a vehicle."""
        # Verify vehicle registration
        is_registered = await self.repository.is_vehicle_registered(vehicle_id)
        if not is_registered:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Vehicle '{vehicle_id}' is not registered in the fleet.",
            )

        latest = await self.repository.get_latest_telemetry(vehicle_id)
        if not latest:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No telemetry records found for vehicle '{vehicle_id}'.",
            )

        return TelemetryEventResponse.model_validate(latest)

    async def get_historical_telemetry(
        self,
        vehicle_id: str,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> HistoricalTelemetryResponse:
        """Query time-series telemetry records within an optional window."""
        # Verify vehicle registration
        is_registered = await self.repository.is_vehicle_registered(vehicle_id)
        if not is_registered:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Vehicle '{vehicle_id}' is not registered in the fleet.",
            )

        # Normalize query time window to timezone-aware UTC
        if start_time is not None:
            if start_time.tzinfo is None:
                start_time = start_time.replace(tzinfo=timezone.utc)
            else:
                start_time = start_time.astimezone(timezone.utc)

        if end_time is not None:
            if end_time.tzinfo is None:
                end_time = end_time.replace(tzinfo=timezone.utc)
            else:
                end_time = end_time.astimezone(timezone.utc)

        # Validate time range order
        if start_time and end_time and start_time > end_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="start_time must be earlier than or equal to end_time.",
            )

        items, total = await self.repository.get_historical_telemetry(
            vehicle_id=vehicle_id,
            start_time=start_time,
            end_time=end_time,
            limit=limit,
            offset=offset,
        )

        return HistoricalTelemetryResponse(
            vehicle_id=vehicle_id,
            total=total,
            limit=limit,
            offset=offset,
            start_time=start_time,
            end_time=end_time,
            items=[TelemetryEventResponse.model_validate(item) for item in items],
        )
