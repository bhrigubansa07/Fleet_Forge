import logging
from typing import Any, Callable, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker as default_session_maker
from app.modules.telemetry.schemas import (
    TelemetryBatchIngestRequest,
    TelemetryEventInput,
    TelemetryIngestResponse,
)
from app.modules.telemetry.repository import (
    TelemetryRepositoryInterface,
    SQLAlchemyTelemetryRepository,
)
from app.modules.telemetry.service import (
    TelemetryService,
    VehicleRegistryCache,
    default_registry_cache,
)
from app.modules.telemetry.normalizer import DeadLetterQueue, default_dlq
from app.modules.fuel.repository import (
    FuelRepositoryInterface,
    SQLAlchemyFuelRepository,
)
from app.modules.fuel.service import (
    FuelService,
    FuelBaselineCache,
    default_fuel_baseline_cache,
)
from app.modules.tyres.repository import (
    TyreRepositoryInterface,
    SQLAlchemyTyreRepository,
)
from app.modules.tyres.service import (
    TyreService,
    TyreBaselineCache,
    default_tyre_baseline_cache,
)

logger = logging.getLogger("fleetforge.telemetry.kafka_handler")


class KafkaIngestionHandler:
    """
    Asynchronous scoped ingestion handler connecting Kafka telemetry streams
    to PostgreSQL persistence and downstream intelligence engines (Fuel & Tyres).

    Guarantees:
    - Atomically scopes database sessions per consumed Kafka batch.
    - Persists valid telemetry using TelemetryService with partial-batch tolerance.
    - Routes invalid or unregistered vehicles to the Dead-Letter Queue (DLQ).
    - Fans out events to FuelService and TyreService.
    - Explicitly commits transactions on success, rolls back on error.
    - Re-raises persistence exceptions to prevent premature offset commits.
    - Refuses to silently use in-memory storage when running in production mode.
    """

    def __init__(
        self,
        session_maker: Optional[Any] = None,
        dlq: Optional[DeadLetterQueue] = None,
        telemetry_repo_factory: Optional[Callable[[AsyncSession], TelemetryRepositoryInterface]] = None,
        fuel_repo_factory: Optional[Callable[[AsyncSession], FuelRepositoryInterface]] = None,
        tyre_repo_factory: Optional[Callable[[AsyncSession], TyreRepositoryInterface]] = None,
        registry_cache: Optional[VehicleRegistryCache] = None,
        fuel_baseline_cache: Optional[FuelBaselineCache] = None,
        tyre_baseline_cache: Optional[TyreBaselineCache] = None,
    ):
        self._session_maker = session_maker
        self.dlq = dlq or default_dlq
        self._telemetry_repo_factory = telemetry_repo_factory or SQLAlchemyTelemetryRepository
        self._fuel_repo_factory = fuel_repo_factory or SQLAlchemyFuelRepository
        self._tyre_repo_factory = tyre_repo_factory or SQLAlchemyTyreRepository
        self.registry_cache = (
            registry_cache if registry_cache is not None else default_registry_cache
        )
        self.fuel_baseline_cache = (
            fuel_baseline_cache if fuel_baseline_cache is not None else default_fuel_baseline_cache
        )
        self.tyre_baseline_cache = (
            tyre_baseline_cache if tyre_baseline_cache is not None else default_tyre_baseline_cache
        )

    @property
    def session_maker(self):
        return self._session_maker or default_session_maker

    async def __call__(
        self,
        events: List[TelemetryEventInput],
    ) -> TelemetryIngestResponse:
        return await self.handle_batch_optimized(events)

    async def handle_batch(
        self,
        events: List[TelemetryEventInput],
    ) -> TelemetryIngestResponse:
        """
        Process a batch of normalized telemetry events within a scoped database session.
        """
        if not events:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
            )

        sm = self.session_maker
        if sm is None:
            raise RuntimeError(
                "Cannot ingest Kafka telemetry: database is unconfigured. "
                "DATABASE_URL must be configured with a PostgreSQL connection string. "
                "Production Kafka ingestion does not permit falling back to in-memory storage."
            )

        async with sm() as session:
            try:
                # Instantiate repository adapters for this session
                telemetry_repo = self._telemetry_repo_factory(session)
                fuel_repo = self._fuel_repo_factory(session)
                tyre_repo = self._tyre_repo_factory(session)

                # Initialize downstream intelligence services
                fuel_service = FuelService(fuel_repo)
                tyre_service = TyreService(tyre_repo)

                # Initialize telemetry domain service with intelligence fan-out
                telemetry_service = TelemetryService(
                    repository=telemetry_repo,
                    fuel_service=fuel_service,
                    tyre_service=tyre_service,
                    registry_cache=self.registry_cache,
                )

                batch_request = TelemetryBatchIngestRequest(
                    schema_version="2.0",
                    source="condense-kafka",
                    events=events,
                )

                # Ingest with partial tolerance (unregistered vehicles go to DLQ)
                response = await telemetry_service.ingest_batch(
                    request=batch_request,
                    allow_partial=True,
                    dlq=self.dlq,
                )

                # Explicitly commit database transaction
                await session.commit()
                logger.info(
                    "Successfully ingested Kafka batch: %d events ingested, %d duplicates, %d event_ids",
                    response.ingested_count,
                    response.duplicate_count,
                    len(response.event_ids),
                )
                return response

            except Exception as exc:
                await session.rollback()
                logger.error("Kafka batch ingestion failed, transaction rolled back: %s", exc)
                raise

    async def handle_batch_optimized(
        self,
        events: List[TelemetryEventInput],
    ) -> TelemetryIngestResponse:
        """
        Process a batch of normalized telemetry events using the optimized bulk pipeline.
        - Pre-fetches fuel and tyre baselines before batch mutation.
        - Bulk persists telemetry events.
        - Fans out to FuelService and TyreService bulk engines.
        - Ensures durable DLQ fsync before PostgreSQL commit.
        - Explicitly commits transaction on success, rolls back on error.
        """
        if not events:
            return TelemetryIngestResponse(
                status="accepted",
                ingested_count=0,
                duplicate_count=0,
                event_ids=[],
            )

        sm = self.session_maker
        if sm is None:
            raise RuntimeError(
                "Cannot ingest Kafka telemetry: database is unconfigured. "
                "DATABASE_URL must be configured with a PostgreSQL connection string. "
                "Production Kafka ingestion does not permit falling back to in-memory storage."
            )

        async with sm() as session:
            try:
                telemetry_repo = self._telemetry_repo_factory(session)
                fuel_repo = self._fuel_repo_factory(session)
                tyre_repo = self._tyre_repo_factory(session)

                fuel_service = FuelService(fuel_repo, baseline_cache=self.fuel_baseline_cache)
                tyre_service = TyreService(tyre_repo, baseline_cache=self.tyre_baseline_cache)

                telemetry_service = TelemetryService(
                    repository=telemetry_repo,
                    fuel_service=fuel_service,
                    tyre_service=tyre_service,
                    registry_cache=self.registry_cache,
                )

                batch_request = TelemetryBatchIngestRequest(
                    schema_version="2.0",
                    source="condense-kafka",
                    events=events,
                )

                response = await telemetry_service.ingest_batch_optimized(
                    request=batch_request,
                    allow_partial=True,
                    dlq=self.dlq,
                )

                if hasattr(self.dlq, "flush_and_sync"):
                    self.dlq.flush_and_sync()

                await session.commit()
                # Post-commit: update in-memory baseline caches with newly committed state
                telemetry_service.commit_downstream_baselines()
                logger.info(
                    "Successfully ingested Kafka batch (optimized): %d events ingested, %d duplicates, %d event_ids",
                    response.ingested_count,
                    response.duplicate_count,
                    len(response.event_ids),
                )
                return response

            except Exception as exc:
                if 'telemetry_service' in locals():
                    telemetry_service.discard_downstream_baselines()
                await session.rollback()
                logger.error("Optimized Kafka batch ingestion failed, transaction rolled back: %s", exc)
                raise


def create_kafka_ingestion_handler(
    session_maker: Optional[Any] = None,
    dlq: Optional[DeadLetterQueue] = None,
) -> KafkaIngestionHandler:
    """Factory creating an asynchronous Kafka ingestion handler."""
    return KafkaIngestionHandler(session_maker=session_maker, dlq=dlq)
