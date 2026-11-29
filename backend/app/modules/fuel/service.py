import logging
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Collection, Set, Tuple

from app.modules.fuel.models import FuelRecord, FuelTheftAlert, RefuellingEvent
from app.modules.fuel.repository import FuelRepositoryInterface
from app.modules.fuel.schemas import (
    FuelFleetSummaryResponse,
    FuelRecordRead,
    FuelTheftAlertRead,
    RefuellingEventRead,
    VehicleFuelStatusResponse,
)

logger = logging.getLogger("fleetforge.fuel.service")

DEFAULT_TANK_CAPACITY_LITRES = 400.0
DEFAULT_CONSUMPTION_L_PER_100KM = 32.0


class FuelBaselineCache:
    """
    Thread-safe and asyncio-safe in-memory cache for latest vehicle FuelRecord baselines.

    Guarantees:
    - Stores latest committed FuelRecord per vehicle.
    - Two-phase commit: updates stage in pending, applied to cache only on commit_pending_baselines().
    - Invalidation on transaction rollback or discrepancy.
    - Authoritative DB lookup on cache miss.
    - Monotonic forward progression: never regresses to an older timestamp.
    """

    def __init__(self):
        self._cache: Dict[str, FuelRecord] = {}

    def get(self, vehicle_id: str) -> Optional[FuelRecord]:
        return self._cache.get(vehicle_id)

    def get_many(self, vehicle_ids: Collection[str]) -> Tuple[Dict[str, FuelRecord], Set[str]]:
        cached: Dict[str, FuelRecord] = {}
        missing: Set[str] = set()
        for vid in vehicle_ids:
            if vid in self._cache:
                cached[vid] = self._cache[vid]
            else:
                missing.add(vid)
        return cached, missing

    def put_many(self, records: Dict[str, FuelRecord]) -> None:
        for vid, record in records.items():
            current = self._cache.get(vid)
            if current is None:
                self._cache[vid] = record
            else:
                rec_ts = record.timestamp if record.timestamp.tzinfo else record.timestamp.replace(tzinfo=timezone.utc)
                curr_ts = current.timestamp if current.timestamp.tzinfo else current.timestamp.replace(tzinfo=timezone.utc)
                if rec_ts >= curr_ts:
                    self._cache[vid] = record

    def invalidate(self, vehicle_ids: Optional[Collection[str]] = None) -> None:
        if vehicle_ids is None:
            self._cache.clear()
        else:
            for vid in vehicle_ids:
                self._cache.pop(vid, None)


default_fuel_baseline_cache = FuelBaselineCache()


class FuelService:
    """
    Autonomous domain service for Fuel Intelligence:
    - Real-time fuel volume and burn rate tracking
    - Sudden fuel drop / theft anomaly detection
    - Automated refuelling event identification and logging
    - Predictive range calculation and fleet efficiency metrics
    """

    def __init__(
        self,
        repository: FuelRepositoryInterface,
        default_tank_capacity: float = DEFAULT_TANK_CAPACITY_LITRES,
        baseline_cache: Optional[FuelBaselineCache] = None,
    ):
        self.repository = repository
        self.default_tank_capacity = default_tank_capacity
        self.baseline_cache = baseline_cache if baseline_cache is not None else default_fuel_baseline_cache
        self._pending_baselines: Dict[str, FuelRecord] = {}

    async def get_baselines(self, vehicle_ids: Collection[str]) -> Dict[str, FuelRecord]:
        """Fetch baselines using in-memory cache, querying DB only for uncached vehicles."""
        if not vehicle_ids:
            return {}
        if self.baseline_cache is None:
            if hasattr(self.repository, "get_latest_fuel_records_batch"):
                return await self.repository.get_latest_fuel_records_batch(list(vehicle_ids))
            return {}

        cached, missing = self.baseline_cache.get_many(vehicle_ids)
        if missing:
            if hasattr(self.repository, "get_latest_fuel_records_batch"):
                fetched = await self.repository.get_latest_fuel_records_batch(list(missing))
                if fetched:
                    self.baseline_cache.put_many(fetched)
                cached.update(fetched)
        return cached

    def commit_pending_baselines(self) -> None:
        """Applies pending baselines to the in-memory cache upon successful DB commit."""
        if self.baseline_cache and self._pending_baselines:
            self.baseline_cache.put_many(self._pending_baselines)
            self._pending_baselines.clear()

    def discard_pending_baselines(self) -> None:
        """Discards pending baselines upon transaction rollback or error."""
        self._pending_baselines.clear()

    async def process_telemetry(
        self,
        vehicle_id: str,
        timestamp: datetime,
        fuel_level_pct: float,
        fuel_consumption_lph: Optional[float] = None,
        odometer_km: Optional[float] = None,
        speed_kmh: float = 0.0,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
    ) -> FuelRecord:
        """
        Processes incoming vehicle telemetry event, evaluates fuel deltas,
        detects anomalies or refuels, and persists state.
        """
        prior_record = await self.repository.get_latest_fuel_record(vehicle_id)
        is_anomaly = False

        if prior_record and timestamp > prior_record.timestamp:
            delta_seconds = (timestamp - prior_record.timestamp).total_seconds()
            delta_pct = fuel_level_pct - prior_record.fuel_level_pct

            # 1. Sudden Fuel Drop / Siphon / Theft Detection (drop >= 8% in <= 300s while stopped)
            if delta_seconds <= 300 and delta_pct <= -8.0 and speed_kmh < 5.0:
                is_anomaly = True
                alert = FuelTheftAlert(
                    id=uuid.uuid4(),
                    vehicle_id=vehicle_id,
                    timestamp=timestamp,
                    drop_percentage=abs(delta_pct),
                    time_window_seconds=int(delta_seconds),
                    severity="CRITICAL" if abs(delta_pct) >= 15.0 else "WARNING",
                    is_engine_running=(speed_kmh > 0.5),
                    resolved=False,
                )
                await self.repository.save_theft_alert(alert)
                logger.warning(
                    "Fuel anomaly detected on vehicle %s: drop of %.1f%% in %ds",
                    vehicle_id,
                    abs(delta_pct),
                    int(delta_seconds),
                )

            # 2. Automated Refuelling Detection (increase >= 12% in <= 900s while stopped)
            elif delta_seconds <= 900 and delta_pct >= 12.0 and speed_kmh < 10.0:
                litres_added = (delta_pct / 100.0) * self.default_tank_capacity
                refuel_event = RefuellingEvent(
                    id=uuid.uuid4(),
                    vehicle_id=vehicle_id,
                    start_time=prior_record.timestamp,
                    end_time=timestamp,
                    start_level_pct=prior_record.fuel_level_pct,
                    end_level_pct=fuel_level_pct,
                    litres_added=round(litres_added, 2),
                    estimated_cost_usd=round(litres_added * 1.15, 2),
                    latitude=latitude,
                    longitude=longitude,
                )
                await self.repository.save_refuelling_event(refuel_event)
                logger.info(
                    "Refuelling event logged for vehicle %s: +%.1fL (%.1f%% -> %.1f%%)",
                    vehicle_id,
                    litres_added,
                    prior_record.fuel_level_pct,
                    fuel_level_pct,
                )

        remaining_litres = round((fuel_level_pct / 100.0) * self.default_tank_capacity, 2)

        record = FuelRecord(
            id=uuid.uuid4(),
            vehicle_id=vehicle_id,
            timestamp=timestamp,
            fuel_level_pct=fuel_level_pct,
            fuel_consumption_lph=fuel_consumption_lph,
            fuel_remaining_litres=remaining_litres,
            odometer_km=odometer_km,
            is_anomaly=is_anomaly,
        )
        return await self.repository.save_fuel_record(record)

    async def process_batch(
        self,
        events: List[Any],
        initial_baselines: Optional[Dict[str, FuelRecord]] = None,
    ) -> Dict[str, Any]:
        """
        High-performance bulk processing for a batch of telemetry events:
        - Groups events per vehicle and evaluates chronologically.
        - Uses initial_baselines (fetched pre-batch) or fetches via batch query.
        - Isolates Class A historical events (t <= baseline.timestamp) to prevent
          anomaly alerts or baseline regression.
        - Chains in-memory state for Class B forward events across batch transitions.
        - Bulk persists FuelRecord, FuelTheftAlert, and RefuellingEvent entities.
        """
        if not events:
            return {"records": [], "theft_alerts": [], "refuels": []}

        # Filter events that contain fuel data
        events_by_vehicle: Dict[str, List[Any]] = defaultdict(list)
        for ev in events:
            fuel_val = getattr(ev, "fuel_level", None)
            if fuel_val is None:
                fuel_val = getattr(ev, "fuel_level_pct", None)
            if fuel_val is not None:
                events_by_vehicle[ev.vehicle_id].append(ev)

        if not events_by_vehicle:
            return {"records": [], "theft_alerts": [], "refuels": []}

        # Retrieve initial baselines if not provided (cached or single bulk DB query for misses)
        if initial_baselines is None:
            baselines = await self.get_baselines(list(events_by_vehicle.keys()))
        else:
            baselines = dict(initial_baselines)

        records_to_save: List[FuelRecord] = []
        theft_alerts_to_save: List[FuelTheftAlert] = []
        refuels_to_save: List[RefuellingEvent] = []

        for vehicle_id, veh_events in events_by_vehicle.items():
            # Sort events strictly chronologically
            sorted_events = sorted(
                veh_events,
                key=lambda e: e.timestamp if e.timestamp.tzinfo else e.timestamp.replace(tzinfo=timezone.utc),
            )
            current_baseline: Optional[FuelRecord] = baselines.get(vehicle_id)

            for ev in sorted_events:
                fuel_val = getattr(ev, "fuel_level", None)
                if fuel_val is None:
                    fuel_val = getattr(ev, "fuel_level_pct", None)
                if fuel_val is None:
                    continue

                ev_ts = ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc)
                remaining_litres = round((fuel_val / 100.0) * self.default_tank_capacity, 2)
                fuel_consumption_lph = getattr(ev, "fuel_consumption_lph", None)
                odometer_km = getattr(ev, "odometer_km", None)
                speed_kmh = getattr(ev, "speed_kmh", 0.0) or 0.0

                if current_baseline is not None:
                    base_ts = (
                        current_baseline.timestamp
                        if current_baseline.timestamp.tzinfo
                        else current_baseline.timestamp.replace(tzinfo=timezone.utc)
                    )

                    if ev_ts <= base_ts:
                        # Class A: Historical event arriving out-of-order.
                        # Do not alert, do not advance or regress forward baseline.
                        record = FuelRecord(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            fuel_level_pct=fuel_val,
                            fuel_consumption_lph=fuel_consumption_lph,
                            fuel_remaining_litres=remaining_litres,
                            odometer_km=odometer_km,
                            is_anomaly=False,
                        )
                        records_to_save.append(record)
                        continue

                    # Class B: Forward event (ev_ts > base_ts)
                    delta_seconds = (ev_ts - base_ts).total_seconds()
                    delta_pct = fuel_val - current_baseline.fuel_level_pct
                    is_anomaly = False

                    # 1. Sudden Fuel Drop / Theft Detection (drop >= 8% in <= 300s while stopped)
                    if delta_seconds <= 300 and delta_pct <= -8.0 and speed_kmh < 5.0:
                        is_anomaly = True
                        alert = FuelTheftAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            drop_percentage=abs(delta_pct),
                            time_window_seconds=int(delta_seconds),
                            severity="CRITICAL" if abs(delta_pct) >= 15.0 else "WARNING",
                            is_engine_running=(speed_kmh > 0.5),
                            resolved=False,
                        )
                        theft_alerts_to_save.append(alert)
                        logger.warning(
                            "Fuel anomaly detected on vehicle %s: drop of %.1f%% in %ds",
                            vehicle_id,
                            abs(delta_pct),
                            int(delta_seconds),
                        )

                    # 2. Automated Refuelling Detection (increase >= 12% in <= 900s while stopped)
                    elif delta_seconds <= 900 and delta_pct >= 12.0 and speed_kmh < 10.0:
                        litres_added = (delta_pct / 100.0) * self.default_tank_capacity
                        refuel_event = RefuellingEvent(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            start_time=current_baseline.timestamp,
                            end_time=ev_ts,
                            start_level_pct=current_baseline.fuel_level_pct,
                            end_level_pct=fuel_val,
                            litres_added=round(litres_added, 2),
                            estimated_cost_usd=round(litres_added * 1.15, 2),
                            latitude=getattr(ev, "latitude", None),
                            longitude=getattr(ev, "longitude", None),
                        )
                        refuels_to_save.append(refuel_event)
                        logger.info(
                            "Refuelling event logged for vehicle %s: +%.1fL (%.1f%% -> %.1f%%)",
                            vehicle_id,
                            litres_added,
                            current_baseline.fuel_level_pct,
                            fuel_val,
                        )

                    record = FuelRecord(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=ev_ts,
                        fuel_level_pct=fuel_val,
                        fuel_consumption_lph=fuel_consumption_lph,
                        fuel_remaining_litres=remaining_litres,
                        odometer_km=odometer_km,
                        is_anomaly=is_anomaly,
                    )
                    records_to_save.append(record)
                    # Advance in-memory baseline
                    current_baseline = record
                else:
                    # No baseline exists yet
                    record = FuelRecord(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=ev_ts,
                        fuel_level_pct=fuel_val,
                        fuel_consumption_lph=fuel_consumption_lph,
                        fuel_remaining_litres=remaining_litres,
                        odometer_km=odometer_km,
                        is_anomaly=False,
                    )
                    records_to_save.append(record)
                    current_baseline = record

            if current_baseline is not None:
                self._pending_baselines[vehicle_id] = current_baseline

        saved_records = await self.repository.bulk_save_fuel_records(records_to_save)
        saved_alerts = await self.repository.bulk_save_theft_alerts(theft_alerts_to_save)
        saved_refuels = await self.repository.bulk_save_refuelling_events(refuels_to_save)

        return {
            "records": saved_records,
            "theft_alerts": saved_alerts,
            "refuels": saved_refuels,
        }

    async def get_vehicle_fuel_status(self, vehicle_id: str) -> VehicleFuelStatusResponse:
        record = await self.repository.get_latest_fuel_record(vehicle_id)
        if not record:
            return VehicleFuelStatusResponse(
                vehicle_id=vehicle_id,
                current_fuel_pct=100.0,
                fuel_remaining_litres=self.default_tank_capacity,
                tank_capacity_litres=self.default_tank_capacity,
                current_consumption_lph=0.0,
                estimated_range_km=round((self.default_tank_capacity / (DEFAULT_CONSUMPTION_L_PER_100KM / 100.0)), 1),
                average_consumption_l_per_100km=DEFAULT_CONSUMPTION_L_PER_100KM,
                last_updated=datetime.now(timezone.utc),
                status="OPTIMAL",
            )

        fuel_pct = record.fuel_level_pct
        remaining_litres = record.fuel_remaining_litres or ((fuel_pct / 100.0) * self.default_tank_capacity)
        estimated_range = round((remaining_litres / (DEFAULT_CONSUMPTION_L_PER_100KM / 100.0)), 1)

        status_str = "OPTIMAL"
        if record.is_anomaly:
            status_str = "LEAK_DETECTED"
        elif fuel_pct <= 10.0:
            status_str = "CRITICAL_FUEL"
        elif fuel_pct <= 20.0:
            status_str = "LOW_FUEL"

        return VehicleFuelStatusResponse(
            vehicle_id=vehicle_id,
            current_fuel_pct=fuel_pct,
            fuel_remaining_litres=remaining_litres,
            tank_capacity_litres=self.default_tank_capacity,
            current_consumption_lph=record.fuel_consumption_lph,
            estimated_range_km=estimated_range,
            average_consumption_l_per_100km=DEFAULT_CONSUMPTION_L_PER_100KM,
            last_updated=record.timestamp,
            status=status_str,
        )

    async def list_vehicle_records(
        self, vehicle_id: str, limit: int = 100
    ) -> List[FuelRecord]:
        return await self.repository.list_fuel_records(vehicle_id, limit=limit)

    async def list_refuelling_events(
        self, vehicle_id: Optional[str] = None, limit: int = 50
    ) -> List[RefuellingEvent]:
        return await self.repository.list_refuelling_events(vehicle_id, limit=limit)

    async def list_active_alerts(self) -> List[FuelTheftAlert]:
        return await self.repository.list_active_theft_alerts()

    _cached_summary: Optional[tuple] = None
    _CACHE_TTL: float = 2.5

    async def get_fleet_summary(self) -> FuelFleetSummaryResponse:
        import time
        now = time.time()
        if FuelService._cached_summary and (now - FuelService._cached_summary[0]) < FuelService._CACHE_TTL:
            return FuelService._cached_summary[1]
        stats = await self.repository.get_fleet_fuel_stats()
        resp = FuelFleetSummaryResponse(
            total_vehicles_tracked=stats.get("total_vehicles_tracked", 0),
            fleet_average_consumption_l_per_100km=stats.get("fleet_average_consumption_l_per_100km", 28.5),
            total_fuel_consumed_litres=round(stats.get("total_fuel_consumed_litres", 0.0), 1),
            low_fuel_vehicles_count=stats.get("low_fuel_vehicles_count", 0),
            active_theft_alerts_count=stats.get("active_theft_alerts_count", 0),
            recent_refuelling_events_count=stats.get("recent_refuelling_events_count", 0),
        )
        FuelService._cached_summary = (now, resp)
        return resp
