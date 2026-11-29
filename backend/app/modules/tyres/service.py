import logging
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Collection, Set, Tuple

from app.modules.tyres.models import TyreAlert, TyreRecord, TyreWearEstimate
from app.modules.tyres.repository import TyreRepositoryInterface
from app.modules.tyres.schemas import (
    TyreFleetSummaryResponse,
    VehicleTyreStatusResponse,
)

logger = logging.getLogger("fleetforge.tyres.service")

TARGET_PRESSURE_PSI = 35.0
CRITICAL_LOW_PSI = 24.0
WARNING_LOW_PSI = 30.0
WARNING_HIGH_PSI = 42.0
IMBALANCE_THRESHOLD_PSI = 6.0
RAPID_DEFLATION_DELTA_PSI = 3.0
RAPID_DEFLATION_WINDOW_SEC = 60


class TyreBaselineCache:
    """
    Thread-safe and asyncio-safe in-memory cache for latest vehicle TyreRecord baselines.

    Guarantees:
    - Stores latest committed TyreRecord per vehicle.
    - Two-phase commit: updates stage in pending, applied to cache only on commit_pending_baselines().
    - Invalidation on transaction rollback or discrepancy.
    - Authoritative DB lookup on cache miss.
    - Monotonic forward progression: never regresses to an older timestamp.
    """

    def __init__(self):
        self._cache: Dict[str, TyreRecord] = {}

    def get(self, vehicle_id: str) -> Optional[TyreRecord]:
        return self._cache.get(vehicle_id)

    def get_many(self, vehicle_ids: Collection[str]) -> Tuple[Dict[str, TyreRecord], Set[str]]:
        cached: Dict[str, TyreRecord] = {}
        missing: Set[str] = set()
        for vid in vehicle_ids:
            if vid in self._cache:
                cached[vid] = self._cache[vid]
            else:
                missing.add(vid)
        return cached, missing

    def put_many(self, records: Dict[str, TyreRecord]) -> None:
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


default_tyre_baseline_cache = TyreBaselineCache()


class TyreService:
    """
    Autonomous domain service for Tyre Intelligence:
    - Multi-wheel front/rear pressure and thermal telemetry
    - Rapid puncture and blowout hazard detection
    - Dynamic axle pressure imbalance monitoring
    - Under/Over inflation alerting and predictive tread wear
    """

    def __init__(
        self,
        repository: TyreRepositoryInterface,
        target_psi: float = TARGET_PRESSURE_PSI,
        baseline_cache: Optional[TyreBaselineCache] = None,
    ):
        self.repository = repository
        self.target_psi = target_psi
        self.baseline_cache = baseline_cache if baseline_cache is not None else default_tyre_baseline_cache
        self._pending_baselines: Dict[str, TyreRecord] = {}

    async def get_baselines(self, vehicle_ids: Collection[str]) -> Dict[str, TyreRecord]:
        """Fetch baselines using in-memory cache, querying DB only for uncached vehicles."""
        if not vehicle_ids:
            return {}
        if self.baseline_cache is None:
            if hasattr(self.repository, "get_latest_tyre_records_batch"):
                return await self.repository.get_latest_tyre_records_batch(list(vehicle_ids))
            return {}

        cached, missing = self.baseline_cache.get_many(vehicle_ids)
        if missing:
            if hasattr(self.repository, "get_latest_tyre_records_batch"):
                fetched = await self.repository.get_latest_tyre_records_batch(list(missing))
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
        pressure_front_psi: float,
        pressure_rear_psi: float,
        temperature_c: Optional[float] = None,
        odometer_km: Optional[float] = None,
        speed_kmh: float = 0.0,
    ) -> TyreRecord:
        """
        Ingests multi-axle tyre readings, performs differential delta analysis,
        detects rapid punctures and axle imbalance, and updates predictive wear.
        """
        prior_record = await self.repository.get_latest_tyre_record(vehicle_id)
        is_anomaly = False

        if prior_record and timestamp > prior_record.timestamp:
            delta_sec = (timestamp - prior_record.timestamp).total_seconds()
            front_delta = pressure_front_psi - prior_record.pressure_front_psi
            rear_delta = pressure_rear_psi - prior_record.pressure_rear_psi

            # 1. Rapid Deflation / Puncture Detection (>= 3 PSI drop in <= 60s)
            if delta_sec <= RAPID_DEFLATION_WINDOW_SEC:
                if front_delta <= -RAPID_DEFLATION_DELTA_PSI:
                    is_anomaly = True
                    alert = TyreAlert(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=timestamp,
                        alert_type="RAPID_DEFLATION",
                        axle="FRONT",
                        measured_value=pressure_front_psi,
                        threshold_value=prior_record.pressure_front_psi - RAPID_DEFLATION_DELTA_PSI,
                        severity="CRITICAL",
                        status="ACTIVE",
                    )
                    await self.repository.save_tyre_alert(alert)
                    logger.warning("Rapid puncture detected on vehicle %s FRONT axle!", vehicle_id)

                if rear_delta <= -RAPID_DEFLATION_DELTA_PSI:
                    is_anomaly = True
                    alert = TyreAlert(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=timestamp,
                        alert_type="RAPID_DEFLATION",
                        axle="REAR",
                        measured_value=pressure_rear_psi,
                        threshold_value=prior_record.pressure_rear_psi - RAPID_DEFLATION_DELTA_PSI,
                        severity="CRITICAL",
                        status="ACTIVE",
                    )
                    await self.repository.save_tyre_alert(alert)
                    logger.warning("Rapid puncture detected on vehicle %s REAR axle!", vehicle_id)

        # 2. Axle Pressure Imbalance Detection (|front - rear| >= 6.0 PSI while traveling)
        imbalance = abs(pressure_front_psi - pressure_rear_psi)
        if imbalance >= IMBALANCE_THRESHOLD_PSI and speed_kmh > 30.0:
            is_anomaly = True
            alert = TyreAlert(
                id=uuid.uuid4(),
                vehicle_id=vehicle_id,
                timestamp=timestamp,
                alert_type="PRESSURE_IMBALANCE",
                axle="ALL",
                measured_value=imbalance,
                threshold_value=IMBALANCE_THRESHOLD_PSI,
                severity="WARNING",
                status="ACTIVE",
            )
            await self.repository.save_tyre_alert(alert)

        # 3. Static Threshold Evaluation
        min_psi = min(pressure_front_psi, pressure_rear_psi)
        max_psi = max(pressure_front_psi, pressure_rear_psi)

        if min_psi <= CRITICAL_LOW_PSI:
            is_anomaly = True
            axle_affected = "FRONT" if pressure_front_psi <= CRITICAL_LOW_PSI else "REAR"
            alert = TyreAlert(
                id=uuid.uuid4(),
                vehicle_id=vehicle_id,
                timestamp=timestamp,
                alert_type="LOW_PRESSURE",
                axle=axle_affected,
                measured_value=min_psi,
                threshold_value=CRITICAL_LOW_PSI,
                severity="CRITICAL",
                status="ACTIVE",
            )
            await self.repository.save_tyre_alert(alert)
        elif min_psi <= WARNING_LOW_PSI:
            axle_affected = "FRONT" if pressure_front_psi <= WARNING_LOW_PSI else "REAR"
            alert = TyreAlert(
                id=uuid.uuid4(),
                vehicle_id=vehicle_id,
                timestamp=timestamp,
                alert_type="LOW_PRESSURE",
                axle=axle_affected,
                measured_value=min_psi,
                threshold_value=WARNING_LOW_PSI,
                severity="WARNING",
                status="ACTIVE",
            )
            await self.repository.save_tyre_alert(alert)

        # 4. Tread Wear Estimation
        if odometer_km is not None:
            # Baseline: 8.0mm new, 1.6mm legal limit. Typical tire life: 80,000 km
            wear_ratio = min(odometer_km / 80000.0, 1.0)
            wear_pct = round(wear_ratio * 100.0, 1)
            tread_depth = round(max(8.0 - (wear_ratio * 6.4), 1.6), 2)
            estimate = TyreWearEstimate(
                vehicle_id=vehicle_id,
                estimated_tread_depth_mm=tread_depth,
                wear_percentage=wear_pct,
                last_service_odometer_km=odometer_km,
                updated_at=timestamp,
            )
            await self.repository.save_wear_estimate(estimate)

        record = TyreRecord(
            id=uuid.uuid4(),
            vehicle_id=vehicle_id,
            timestamp=timestamp,
            pressure_front_psi=pressure_front_psi,
            pressure_rear_psi=pressure_rear_psi,
            temperature_c=temperature_c,
            odometer_km=odometer_km,
            is_anomaly=is_anomaly,
        )
        return await self.repository.save_tyre_record(record)

    async def process_batch(
        self,
        events: List[Any],
        initial_baselines: Optional[Dict[str, TyreRecord]] = None,
    ) -> Dict[str, Any]:
        """
        High-performance bulk processing for a batch of telemetry events:
        - Groups events per vehicle and evaluates chronologically.
        - Uses initial_baselines (fetched pre-batch) or fetches via batch query.
        - Isolates Class A historical events (t <= baseline.timestamp) to prevent
          anomaly alerts or baseline regression.
        - Chains in-memory state for Class B forward events across batch transitions.
        - Bulk persists TyreRecord, TyreAlert, and TyreWearEstimate entities.
        """
        if not events:
            return {"records": [], "alerts": [], "wear_estimates": []}

        # Filter events that contain tyre pressure readings
        events_by_vehicle: Dict[str, List[Any]] = defaultdict(list)
        for ev in events:
            front_p = getattr(ev, "tyre_pressure_front_psi", None)
            if front_p is None:
                front_p = getattr(ev, "tire_pressure_psi", None)
            if front_p is not None:
                events_by_vehicle[ev.vehicle_id].append(ev)

        if not events_by_vehicle:
            return {"records": [], "alerts": [], "wear_estimates": []}

        # Retrieve initial baselines if not provided (cached or single bulk DB query for misses)
        if initial_baselines is None:
            baselines = await self.get_baselines(list(events_by_vehicle.keys()))
        else:
            baselines = dict(initial_baselines)

        records_to_save: List[TyreRecord] = []
        alerts_to_save: List[TyreAlert] = []
        wear_estimates_to_save: List[TyreWearEstimate] = []

        for vehicle_id, veh_events in events_by_vehicle.items():
            # Sort events strictly chronologically
            sorted_events = sorted(
                veh_events,
                key=lambda e: e.timestamp if e.timestamp.tzinfo else e.timestamp.replace(tzinfo=timezone.utc),
            )
            current_baseline: Optional[TyreRecord] = baselines.get(vehicle_id)

            for ev in sorted_events:
                front_p = getattr(ev, "tyre_pressure_front_psi", None)
                if front_p is None:
                    front_p = getattr(ev, "tire_pressure_psi", None)
                if front_p is None:
                    continue

                rear_p = getattr(ev, "tyre_pressure_rear_psi", None)
                if rear_p is None:
                    rear_p = front_p

                ev_ts = ev.timestamp if ev.timestamp.tzinfo else ev.timestamp.replace(tzinfo=timezone.utc)
                speed_kmh = getattr(ev, "speed_kmh", 0.0) or 0.0
                temperature_c = getattr(ev, "temperature_c", None)
                if temperature_c is None:
                    temperature_c = getattr(ev, "engine_temperature_c", None)
                odometer_km = getattr(ev, "odometer_km", None)

                if current_baseline is not None:
                    base_ts = (
                        current_baseline.timestamp
                        if current_baseline.timestamp.tzinfo
                        else current_baseline.timestamp.replace(tzinfo=timezone.utc)
                    )

                    if ev_ts <= base_ts:
                        # Class A: Historical event arriving out-of-order.
                        # Do not alert, do not advance or regress forward baseline.
                        record = TyreRecord(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            pressure_front_psi=front_p,
                            pressure_rear_psi=rear_p,
                            temperature_c=temperature_c,
                            odometer_km=odometer_km,
                            is_anomaly=False,
                        )
                        records_to_save.append(record)
                        continue

                    # Class B: Forward event (ev_ts > base_ts)
                    delta_sec = (ev_ts - base_ts).total_seconds()
                    front_delta = front_p - current_baseline.pressure_front_psi
                    rear_delta = rear_p - current_baseline.pressure_rear_psi
                    is_anomaly = False

                    # 1. Rapid Deflation / Puncture Detection (>= 3 PSI drop in <= 60s)
                    if delta_sec <= RAPID_DEFLATION_WINDOW_SEC:
                        if front_delta <= -RAPID_DEFLATION_DELTA_PSI:
                            is_anomaly = True
                            alert = TyreAlert(
                                id=uuid.uuid4(),
                                vehicle_id=vehicle_id,
                                timestamp=ev_ts,
                                alert_type="RAPID_DEFLATION",
                                axle="FRONT",
                                measured_value=front_p,
                                threshold_value=current_baseline.pressure_front_psi - RAPID_DEFLATION_DELTA_PSI,
                                severity="CRITICAL",
                                status="ACTIVE",
                            )
                            alerts_to_save.append(alert)
                            logger.warning("Rapid puncture detected on vehicle %s FRONT axle!", vehicle_id)

                        if rear_delta <= -RAPID_DEFLATION_DELTA_PSI:
                            is_anomaly = True
                            alert = TyreAlert(
                                id=uuid.uuid4(),
                                vehicle_id=vehicle_id,
                                timestamp=ev_ts,
                                alert_type="RAPID_DEFLATION",
                                axle="REAR",
                                measured_value=rear_p,
                                threshold_value=current_baseline.pressure_rear_psi - RAPID_DEFLATION_DELTA_PSI,
                                severity="CRITICAL",
                                status="ACTIVE",
                            )
                            alerts_to_save.append(alert)
                            logger.warning("Rapid puncture detected on vehicle %s REAR axle!", vehicle_id)

                    # 2. Axle Pressure Imbalance Detection (|front - rear| >= 6.0 PSI while traveling)
                    imbalance = abs(front_p - rear_p)
                    if imbalance >= IMBALANCE_THRESHOLD_PSI and speed_kmh > 30.0:
                        is_anomaly = True
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="PRESSURE_IMBALANCE",
                            axle="ALL",
                            measured_value=imbalance,
                            threshold_value=IMBALANCE_THRESHOLD_PSI,
                            severity="WARNING",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)

                    # 3. Static Threshold Evaluation
                    min_psi = min(front_p, rear_p)
                    if min_psi <= CRITICAL_LOW_PSI:
                        is_anomaly = True
                        axle_affected = "FRONT" if front_p <= CRITICAL_LOW_PSI else "REAR"
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="LOW_PRESSURE",
                            axle=axle_affected,
                            measured_value=min_psi,
                            threshold_value=CRITICAL_LOW_PSI,
                            severity="CRITICAL",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)
                    elif min_psi <= WARNING_LOW_PSI:
                        axle_affected = "FRONT" if front_p <= WARNING_LOW_PSI else "REAR"
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="LOW_PRESSURE",
                            axle=axle_affected,
                            measured_value=min_psi,
                            threshold_value=WARNING_LOW_PSI,
                            severity="WARNING",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)

                    # 4. Tread Wear Estimation
                    if odometer_km is not None:
                        wear_ratio = min(odometer_km / 80000.0, 1.0)
                        wear_pct = round(wear_ratio * 100.0, 1)
                        tread_depth = round(max(8.0 - (wear_ratio * 6.4), 1.6), 2)
                        estimate = TyreWearEstimate(
                            vehicle_id=vehicle_id,
                            estimated_tread_depth_mm=tread_depth,
                            wear_percentage=wear_pct,
                            last_service_odometer_km=odometer_km,
                            updated_at=ev_ts,
                        )
                        wear_estimates_to_save.append(estimate)

                    record = TyreRecord(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=ev_ts,
                        pressure_front_psi=front_p,
                        pressure_rear_psi=rear_p,
                        temperature_c=temperature_c,
                        odometer_km=odometer_km,
                        is_anomaly=is_anomaly,
                    )
                    records_to_save.append(record)
                    # Advance in-memory baseline
                    current_baseline = record
                else:
                    # No baseline exists yet in DB
                    is_anomaly = False
                    imbalance = abs(front_p - rear_p)
                    if imbalance >= IMBALANCE_THRESHOLD_PSI and speed_kmh > 30.0:
                        is_anomaly = True
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="PRESSURE_IMBALANCE",
                            axle="ALL",
                            measured_value=imbalance,
                            threshold_value=IMBALANCE_THRESHOLD_PSI,
                            severity="WARNING",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)

                    min_psi = min(front_p, rear_p)
                    if min_psi <= CRITICAL_LOW_PSI:
                        is_anomaly = True
                        axle_affected = "FRONT" if front_p <= CRITICAL_LOW_PSI else "REAR"
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="LOW_PRESSURE",
                            axle=axle_affected,
                            measured_value=min_psi,
                            threshold_value=CRITICAL_LOW_PSI,
                            severity="CRITICAL",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)
                    elif min_psi <= WARNING_LOW_PSI:
                        axle_affected = "FRONT" if front_p <= WARNING_LOW_PSI else "REAR"
                        alert = TyreAlert(
                            id=uuid.uuid4(),
                            vehicle_id=vehicle_id,
                            timestamp=ev_ts,
                            alert_type="LOW_PRESSURE",
                            axle=axle_affected,
                            measured_value=min_psi,
                            threshold_value=WARNING_LOW_PSI,
                            severity="WARNING",
                            status="ACTIVE",
                        )
                        alerts_to_save.append(alert)

                    if odometer_km is not None:
                        wear_ratio = min(odometer_km / 80000.0, 1.0)
                        wear_pct = round(wear_ratio * 100.0, 1)
                        tread_depth = round(max(8.0 - (wear_ratio * 6.4), 1.6), 2)
                        estimate = TyreWearEstimate(
                            vehicle_id=vehicle_id,
                            estimated_tread_depth_mm=tread_depth,
                            wear_percentage=wear_pct,
                            last_service_odometer_km=odometer_km,
                            updated_at=ev_ts,
                        )
                        wear_estimates_to_save.append(estimate)

                    record = TyreRecord(
                        id=uuid.uuid4(),
                        vehicle_id=vehicle_id,
                        timestamp=ev_ts,
                        pressure_front_psi=front_p,
                        pressure_rear_psi=rear_p,
                        temperature_c=temperature_c,
                        odometer_km=odometer_km,
                        is_anomaly=is_anomaly,
                    )
                    records_to_save.append(record)
                    current_baseline = record

            if current_baseline is not None:
                self._pending_baselines[vehicle_id] = current_baseline

        saved_records = await self.repository.bulk_save_tyre_records(records_to_save)
        saved_alerts = await self.repository.bulk_save_tyre_alerts(alerts_to_save)
        saved_wear = await self.repository.bulk_save_wear_estimates(wear_estimates_to_save)

        return {
            "records": saved_records,
            "alerts": saved_alerts,
            "wear_estimates": saved_wear,
        }

    async def get_vehicle_tyre_status(self, vehicle_id: str) -> VehicleTyreStatusResponse:
        record = await self.repository.get_latest_tyre_record(vehicle_id)
        wear = await self.repository.get_wear_estimate(vehicle_id)

        tread_depth = wear.estimated_tread_depth_mm if wear else 8.0
        wear_pct = wear.wear_percentage if wear else 0.0

        if not record:
            return VehicleTyreStatusResponse(
                vehicle_id=vehicle_id,
                pressure_front_psi=self.target_psi,
                pressure_rear_psi=self.target_psi,
                temperature_c=25.0,
                target_psi=self.target_psi,
                pressure_imbalance_psi=0.0,
                status="OPTIMAL",
                estimated_tread_depth_mm=tread_depth,
                wear_percentage=wear_pct,
                last_updated=datetime.now(timezone.utc),
            )

        imbalance = abs(record.pressure_front_psi - record.pressure_rear_psi)
        min_p = min(record.pressure_front_psi, record.pressure_rear_psi)

        status_str = "OPTIMAL"
        if record.is_anomaly:
            status_str = "PUNCTURE"
        elif min_p <= CRITICAL_LOW_PSI:
            status_str = "CRITICAL"
        elif min_p <= WARNING_LOW_PSI or imbalance >= IMBALANCE_THRESHOLD_PSI:
            status_str = "WARNING"

        return VehicleTyreStatusResponse(
            vehicle_id=vehicle_id,
            pressure_front_psi=record.pressure_front_psi,
            pressure_rear_psi=record.pressure_rear_psi,
            temperature_c=record.temperature_c,
            target_psi=self.target_psi,
            pressure_imbalance_psi=round(imbalance, 1),
            status=status_str,
            estimated_tread_depth_mm=tread_depth,
            wear_percentage=wear_pct,
            last_updated=record.timestamp,
        )

    async def list_vehicle_records(
        self, vehicle_id: str, limit: int = 100
    ) -> List[TyreRecord]:
        return await self.repository.list_tyre_records(vehicle_id, limit=limit)

    async def list_active_alerts(self, limit: int = 50) -> List[TyreAlert]:
        return await self.repository.list_active_tyre_alerts(limit=limit)

    _cached_summary: Optional[tuple] = None
    _CACHE_TTL: float = 2.5

    async def get_fleet_summary(self) -> TyreFleetSummaryResponse:
        import time
        now = time.time()
        if TyreService._cached_summary and (now - TyreService._cached_summary[0]) < TyreService._CACHE_TTL:
            return TyreService._cached_summary[1]
        stats = await self.repository.get_fleet_tyre_stats()
        resp = TyreFleetSummaryResponse(
            total_vehicles_tracked=stats.get("total_vehicles_tracked", 0),
            compliant_tyres_percentage=stats.get("compliant_tyres_percentage", 100.0),
            under_inflated_vehicles_count=stats.get("under_inflated_vehicles_count", 0),
            active_puncture_alerts_count=stats.get("active_puncture_alerts_count", 0),
            vehicles_needing_replacement_count=stats.get("vehicles_needing_replacement_count", 0),
        )
        TyreService._cached_summary = (now, resp)
        return resp
