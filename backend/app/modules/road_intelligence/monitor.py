import asyncio
import logging
import os
import tempfile
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Set
from uuid import UUID

from app.core.config import settings
from app.modules.road_intelligence.events import (
    RoadIncidentEvent,
    RoadIncidentEventType,
)
from app.modules.road_intelligence.providers.base import TrafficProvider
from app.modules.road_intelligence.schemas import (
    BoundingBox,
    ProviderAPIError,
    ProviderConfigurationError,
    ProviderRateLimitError,
    ProviderTimeoutError,
    RawTrafficIncident,
    RoadIntelligenceStatus,
)
from app.modules.road_intelligence.service import RoadIntelligenceService

logger = logging.getLogger("fleetforge.road_intelligence.monitor")


class MonitorLeaderElection:
    """
    Cross-process single-leader election mechanism using non-blocking file locks.
    Ensures only ONE worker runs the background monitoring loop when FastAPI
    is deployed with multiple uvicorn workers or across reloads.
    """

    def __init__(self, lock_path: Optional[str] = None):
        self.lock_path = lock_path or os.path.join(tempfile.gettempdir(), "fleetforge_road_monitor.lock")
        self._lock_file = None
        self._is_leader = False

    def acquire_leadership(self) -> bool:
        """Attempts to acquire exclusive leader lock without blocking."""
        try:
            import fcntl
            self._lock_file = open(self.lock_path, "w")
            fcntl.flock(self._lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            self._is_leader = True
            logger.info("Acquired road monitor leadership lock at %s", self.lock_path)
            return True
        except (BlockingIOError, IOError):
            logger.info("Another process holds the road monitor lock at %s. Running in passive standby.", self.lock_path)
            self._is_leader = False
            return False
        except Exception as exc:
            logger.warning("Could not set up file lock for leader election (%s). Assuming single process.", exc)
            self._is_leader = True
            return True

    def release_leadership(self) -> None:
        """Releases the leader lock file cleanly."""
        if self._lock_file and self._is_leader:
            try:
                import fcntl
                fcntl.flock(self._lock_file.fileno(), fcntl.LOCK_UN)
                self._lock_file.close()
                self._lock_file = None
            except Exception as exc:
                logger.debug("Error releasing leader lock: %s", exc)
            self._is_leader = False
            logger.info("Released road monitor leadership lock.")

    @property
    def is_leader(self) -> bool:
        return self._is_leader


class RoadMonitorService:
    """
    Automatic Road Incident Monitoring Engine.

    Responsibilities:
    1. Retrieves active fleet vehicles and planned corridor geometries.
    2. Builds spatial bounding boxes around active routes.
    3. Splits large bounding boxes into valid queries.
    4. Calls TomTom Orbis API with exponential backoff retries.
    5. Normalizes and deduplicates incidents.
    6. Triggers fleet impact analysis upon new/changed disruptions.
    7. Prevents duplicate monitor tasks across application reload / multi-worker setups.
    8. Never treats provider timeout or failure as proof that there are no incidents.
    """

    DEFAULT_CORRIDOR_BBOX = BoundingBox(
        min_lon=-122.55,
        min_lat=37.60,
        max_lon=-122.20,
        max_lat=37.85,
    )
    MAX_BBOX_DIMENSION_DEG = 0.8  # ~88 km max width/height per query

    def __init__(
        self,
        provider: TrafficProvider,
        service: RoadIntelligenceService,
        fleet_vehicles_getter: Optional[Callable[[], Any]] = None,
        interval_seconds: Optional[int] = None,
        leader_lock: Optional[MonitorLeaderElection] = None,
    ):
        self.provider = provider
        self.service = service
        self.fleet_vehicles_getter = fleet_vehicles_getter
        self.interval_seconds = interval_seconds or settings.ROAD_MONITOR_INTERVAL_SECONDS
        self.leader_election = leader_lock or MonitorLeaderElection()

        self._task: Optional[asyncio.Task] = None
        self._running: bool = False
        self._stop_event: asyncio.Event = asyncio.Event()
        self._last_poll_time: Optional[datetime] = None
        self._last_poll_status: Optional[str] = None
        self._consecutive_failures: int = 0

    @property
    def is_running(self) -> bool:
        return self._running and (self._task is not None and not self._task.done())

    @classmethod
    def split_bounding_box(
        cls, bbox: BoundingBox, max_dimension: float = MAX_BBOX_DIMENSION_DEG
    ) -> List[BoundingBox]:
        """
        Recursively subdivides large geographical bounding boxes into valid sub-boxes
        that conform to TomTom query constraints.
        """
        width = bbox.max_lon - bbox.min_lon
        height = bbox.max_lat - bbox.min_lat

        if width <= max_dimension and height <= max_dimension:
            return [bbox]

        sub_boxes: List[BoundingBox] = []
        if width > max_dimension and height > max_dimension:
            # 4-quadrant split
            mid_lon = bbox.min_lon + (width / 2.0)
            mid_lat = bbox.min_lat + (height / 2.0)
            q1 = BoundingBox(min_lon=bbox.min_lon, min_lat=bbox.min_lat, max_lon=mid_lon, max_lat=mid_lat)
            q2 = BoundingBox(min_lon=mid_lon, min_lat=bbox.min_lat, max_lon=bbox.max_lon, max_lat=mid_lat)
            q3 = BoundingBox(min_lon=bbox.min_lon, min_lat=mid_lat, max_lon=mid_lon, max_lat=bbox.max_lat)
            q4 = BoundingBox(min_lon=mid_lon, min_lat=mid_lat, max_lon=bbox.max_lon, max_lat=bbox.max_lat)
            for q in (q1, q2, q3, q4):
                sub_boxes.extend(cls.split_bounding_box(q, max_dimension))
        elif width > max_dimension:
            # Horizontal split
            mid_lon = bbox.min_lon + (width / 2.0)
            b1 = BoundingBox(min_lon=bbox.min_lon, min_lat=bbox.min_lat, max_lon=mid_lon, max_lat=bbox.max_lat)
            b2 = BoundingBox(min_lon=mid_lon, min_lat=bbox.min_lat, max_lon=bbox.max_lon, max_lat=bbox.max_lat)
            sub_boxes.extend(cls.split_bounding_box(b1, max_dimension))
            sub_boxes.extend(cls.split_bounding_box(b2, max_dimension))
        else:
            # Vertical split
            mid_lat = bbox.min_lat + (height / 2.0)
            b1 = BoundingBox(min_lon=bbox.min_lon, min_lat=bbox.min_lat, max_lon=bbox.max_lon, max_lat=mid_lat)
            b2 = BoundingBox(min_lon=bbox.min_lon, min_lat=mid_lat, max_lon=bbox.max_lon, max_lat=bbox.max_lat)
            sub_boxes.extend(cls.split_bounding_box(b1, max_dimension))
            sub_boxes.extend(cls.split_bounding_box(b2, max_dimension))

        return sub_boxes

    async def calculate_corridor_bbox(self) -> BoundingBox:
        """
        Retrieves active vehicles, extracts current coordinates and planned route
        corridors, and constructs a padded enclosing bounding box.
        """
        if self.fleet_vehicles_getter:
            try:
                vehicles = await self.fleet_vehicles_getter()
                coords: List[tuple[float, float]] = []
                for v in vehicles:
                    lat = getattr(v, "latitude", None)
                    lon = getattr(v, "longitude", None)
                    if lat is not None and lon is not None:
                        coords.append((float(lon), float(lat)))

                if coords:
                    lons = [c[0] for c in coords]
                    lats = [c[1] for c in coords]
                    padding = 0.08  # ~8 km buffer
                    min_lon = max(-180.0, min(lons) - padding)
                    min_lat = max(-90.0, min(lats) - padding)
                    max_lon = min(180.0, max(lons) + padding)
                    max_lat = min(90.0, max(lats) + padding)

                    return BoundingBox(
                        min_lon=min_lon,
                        min_lat=min_lat,
                        max_lon=max_lon,
                        max_lat=max_lat,
                    )
            except Exception as exc:
                logger.warning("Could not calculate dynamic fleet corridor bbox: %s. Using default.", exc)

        return self.DEFAULT_CORRIDOR_BBOX

    async def _fetch_with_backoff_retry(
        self, bbox: BoundingBox, max_retries: int = 3, base_delay: float = 0.5
    ) -> List[RawTrafficIncident]:
        """
        Queries provider with exponential backoff retry for transient network
        timeouts and HTTP 429 / 5xx rate limits.
        """
        last_exception = None
        for attempt in range(max_retries):
            try:
                return await self.provider.fetch_incidents(bbox)
            except (ProviderTimeoutError, ProviderRateLimitError) as exc:
                last_exception = exc
                if attempt < max_retries - 1:
                    sleep_time = base_delay * (2 ** attempt)
                    logger.warning(
                        "Provider transient failure on attempt %d/%d (%s). Retrying in %.2fs...",
                        attempt + 1,
                        max_retries,
                        exc,
                        sleep_time,
                    )
                    await asyncio.sleep(sleep_time)
                else:
                    logger.error("Provider retry limit reached (%d attempts): %s", max_retries, exc)
                    raise exc
            except ProviderConfigurationError:
                raise
            except ProviderAPIError as exc:
                # 4xx client errors (except 429) shouldn't be retried
                if exc.status_code and 400 <= exc.status_code < 500 and exc.status_code != 429:
                    raise exc
                last_exception = exc
                if attempt < max_retries - 1:
                    sleep_time = base_delay * (2 ** attempt)
                    await asyncio.sleep(sleep_time)
                else:
                    raise exc

        if last_exception:
            raise last_exception
        return []

    async def poll_once(self, custom_bbox: Optional[BoundingBox] = None) -> Dict[str, Any]:
        """
        Executes a single monitoring cycle.
        If provider fails, captures error and DOES NOT flush or resolve active incidents!
        """
        now = datetime.now(timezone.utc)

        if not self.provider.is_configured:
            msg = "Traffic provider is unconfigured (TOMTOM_API_KEY missing)"
            self._last_poll_time = now
            self._last_poll_status = "unconfigured"
            logger.info("Skipping road incident poll: %s", msg)
            return {
                "status": "unconfigured",
                "message": msg,
                "detected": 0,
                "updated": 0,
                "unchanged": 0,
                "cleared": 0,
                "total_active": await self.service.repository.count_active(),
            }

        enclosing_bbox = custom_bbox or await self.calculate_corridor_bbox()
        query_boxes = self.split_bounding_box(enclosing_bbox)

        logger.debug(
            "Executing incident poll: corridor split into %d query box(es)", len(query_boxes)
        )

        all_raw_incidents: List[RawTrafficIncident] = []
        seen_incident_ids: Set[str] = set()

        try:
            # Fetch for each sub-bounding box with retry
            for q_box in query_boxes:
                box_incidents = await self._fetch_with_backoff_retry(q_box)
                for inc in box_incidents:
                    if inc.provider_incident_id not in seen_incident_ids:
                        seen_incident_ids.add(inc.provider_incident_id)
                        all_raw_incidents.append(inc)

            # Process & normalize through service
            summary = await self.service.process_provider_incidents(self.provider, all_raw_incidents)

            self._consecutive_failures = 0
            self._last_poll_time = now
            self._last_poll_status = (
                f"success (boxes={len(query_boxes)}, detected={summary['detected']}, "
                f"updated={summary['updated']}, cleared={summary['cleared']}, "
                f"active={summary['total_active']})"
            )

            # Trigger fleet impact analysis if disruptions were detected or updated
            if summary["detected"] > 0 or summary["updated"] > 0:
                await self._trigger_fleet_impact_analysis(summary)

            return {
                "status": "success",
                "corridor_bbox": enclosing_bbox.model_dump(),
                "query_boxes_count": len(query_boxes),
                **summary,
            }

        except (ProviderRateLimitError, ProviderTimeoutError, ProviderAPIError) as exc:
            # CRITICAL: Never interpret a provider failure as proof of zero incidents!
            # We do NOT pass an empty list to process_provider_incidents on failure.
            self._consecutive_failures += 1
            self._last_poll_time = now
            self._last_poll_status = f"provider_failure: {exc}"
            logger.error(
                "Road monitor provider query failed (%s). Retaining current active incident state.",
                exc,
            )
            return {
                "status": "error",
                "error": str(exc),
                "retained_active_incidents": await self.service.repository.count_active(),
            }

        except Exception as exc:
            self._consecutive_failures += 1
            self._last_poll_time = now
            self._last_poll_status = f"unexpected_error: {exc}"
            logger.exception("Unexpected error during road incident poll: %s", exc)
            return {"status": "error", "error": str(exc)}

    async def _trigger_fleet_impact_analysis(self, summary: Dict[str, Any]) -> None:
        """
        Initiates downstream Fleet Impact Intelligence when road conditions change.
        Publishes FLEET_IMPACT_ANALYSIS_READY event.
        """
        logger.info(
            "Triggering Fleet Impact Analysis: %d detected, %d updated",
            summary["detected"],
            summary["updated"],
        )
        impact_views = await self.service.get_active_incidents_for_impact()

        event = RoadIncidentEvent(
            event_type=RoadIncidentEventType.FLEET_IMPACT_ANALYSIS_READY,
            incident_id=impact_views[0].incident_id if impact_views else UUID(int=0),
            provider=self.provider.provider_name,
            provider_incident_id="impact-batch-trigger",
            incident_type=impact_views[0].incident_type if impact_views else None,
            severity=impact_views[0].severity if impact_views else None,
            status=impact_views[0].status if impact_views else None,
            description=f"Impact assessment ready for {len(impact_views)} active road incident(s)",
            geometry={"type": "FeatureCollection", "total_incidents": len(impact_views)},
            affected_road_numbers=[r for v in impact_views for r in v.affected_road_segment],
            timestamp=datetime.now(timezone.utc),
        )
        await self.service.publisher.publish(event)

    async def _run_loop(self) -> None:
        """Background asynchronous polling loop."""
        logger.info(
            "Road monitor background task active. Interval: %d seconds.",
            self.interval_seconds,
        )
        while self._running:
            try:
                await self.poll_once()
            except Exception as exc:
                logger.exception("Uncaught exception in road monitor loop: %s", exc)

            try:
                await asyncio.wait_for(
                    self._stop_event.wait(), timeout=float(self.interval_seconds)
                )
                break
            except asyncio.TimeoutError:
                pass

        logger.info("Road monitor background loop terminated cleanly.")

    def start(self) -> bool:
        """
        Starts the background road monitor.
        Enforces both internal task deduplication and cross-process leader locking.
        """
        if self._running or (self._task is not None and not self._task.done()):
            logger.warning("Road monitor is already running in this process.")
            return False

        # Attempt to acquire leader lock
        if not self.leader_election.acquire_leadership():
            logger.info("Standing down: Another worker holds the road monitor leader lock.")
            return False

        self._running = True
        self._stop_event.clear()
        self._task = asyncio.create_task(self._run_loop())
        logger.info("Road monitor background worker successfully started as leader.")
        return True

    def stop(self) -> bool:
        """Stops the background road monitor and releases leader election lock."""
        if not self._running and (self._task is None or self._task.done()):
            self.leader_election.release_leadership()
            return False

        logger.info("Stopping road monitor background worker...")
        self._running = False
        self._stop_event.set()
        if self._task and not self._task.done():
            self._task.cancel()

        self.leader_election.release_leadership()
        return True

    async def get_status(self) -> RoadIntelligenceStatus:
        """Compiles overall operational status."""
        active_cnt = await self.service.repository.count_active()
        total_cnt = await self.service.repository.count_total()

        return RoadIntelligenceStatus(
            traffic_provider=self.provider.provider_name,
            is_configured=self.provider.is_configured,
            monitor_enabled=settings.ROAD_MONITOR_ENABLED,
            monitor_running=self.is_running,
            interval_seconds=self.interval_seconds,
            last_poll_time=self._last_poll_time,
            last_poll_status=self._last_poll_status,
            active_incidents_count=active_cnt,
            total_incidents_recorded=total_cnt,
        )

